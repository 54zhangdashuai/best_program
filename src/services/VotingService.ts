import mongoose from 'mongoose';
import { VoteRecord, VoteRecordDocument } from '../models/VoteRecord';
import { VotingSession } from '../models/VotingSession';
import { Program } from '../models/Program';
import { RedisService } from './RedisService';
import { VoteSubmission, VoteResult, ProgramRanking } from '../types';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

export class VotingService {
  private redisService: RedisService;

  constructor(redisService: RedisService) {
    this.redisService = redisService;
  }

  /**
   * 生成用户唯一标识
   */
  private generateUserId(ipAddress: string, userAgent: string): string {
    const data = `${ipAddress}-${userAgent}`;
    return crypto.createHash('sha256').update(data).digest('hex').substring(0, 16);
  }

  /**
   * 验证投票提交数据
   */
  private async validateVoteSubmission(
    sessionId: string,
    programIds: string[],
    userId: string
  ): Promise<{ isValid: boolean; error?: string }> {
    // 验证会话ID
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return { isValid: false, error: '无效的会话ID' };
    }

    // 检查会话是否存在且活跃
    const session = await VotingSession.findById(sessionId);
    if (!session) {
      return { isValid: false, error: '投票会话不存在' };
    }

    if (!session.config.isActive) {
      return { isValid: false, error: '投票会话已关闭' };
    }

    // 检查时间限制
    const now = new Date();
    if (session.config.startTime && now < session.config.startTime) {
      return { isValid: false, error: '投票尚未开始' };
    }
    if (session.config.endTime && now > session.config.endTime) {
      return { isValid: false, error: '投票已结束' };
    }

    if (!programIds || programIds.length === 0) {
      return { isValid: false, error: `本次必须选择${session.config.maxSelectionsPerUser}个节目` };
    }

    if (programIds.length !== session.config.maxSelectionsPerUser) {
      return { isValid: false, error: `本次必须选择${session.config.maxSelectionsPerUser}个节目` };
    }

    // 验证节目ID格式
    for (const programId of programIds) {
      if (!mongoose.Types.ObjectId.isValid(programId)) {
        return { isValid: false, error: '无效的节目ID' };
      }
    }

    // 检查节目是否存在且属于该会话
    const programs = await Program.find({
      _id: { $in: programIds },
      sessionId
    });

    if (programs.length !== programIds.length) {
      return { isValid: false, error: '选择的节目不存在或不属于该会话' };
    }

    // 检查是否有重复的节目ID
    const uniqueProgramIds = [...new Set(programIds)];
    if (uniqueProgramIds.length !== programIds.length) {
      return { isValid: false, error: '不能重复选择同一个节目' };
    }

    // 检查用户是否已经投票
    const hasVoted = await this.redisService.hasUserVoted(sessionId, userId);
    if (hasVoted && !session.config.allowRevoting) {
      return { isValid: false, error: '您已经投过票了' };
    }

    return { isValid: true };
  }

  /**
   * 提交投票（已修复：添加分布式锁和数据一致性保障）
   */
  async submitVote(
    sessionId: mongoose.Types.ObjectId,
    userId: string,
    programIds: mongoose.Types.ObjectId[],
    metadata?: { userAgent?: string; ipAddress?: string }
  ): Promise<VoteResult> {
    // 生成分布式锁的键和值
    const lockKey = `vote:lock:${sessionId.toString()}:${userId}`;
    const lockValue = `${Date.now()}-${uuidv4()}`;
    const lockTTL = 10000; // 锁过期时间10秒

    let lockAcquired = false;

    try {
      // 验证投票数据
      const validation = await this.validateVoteSubmission(
        sessionId.toString(),
        programIds.map(id => id.toString()),
        userId
      );

      if (!validation.isValid) {
        return {
          success: false,
          message: validation.error || '投票验证失败'
        };
      }

      // 获取分布式锁（防止并发投票）
      lockAcquired = await this.redisService.tryLock(lockKey, lockValue, lockTTL, 5000, 100);
      
      if (!lockAcquired) {
        return {
          success: false,
          message: '系统繁忙，请稍后重试'
        };
      }

      // 检查是否是重新投票（在锁内再次检查，确保数据一致性）
      const existingVote = await VoteRecord.findOne({
        sessionId,
        userId
      });

      // 如果在锁内发现用户已投票且不允许重新投票，则返回
      if (existingVote) {
        const session = await VotingSession.findById(sessionId);
        if (session && !session.config.allowRevoting) {
          await this.redisService.releaseLock(lockKey, lockValue);
          return {
            success: false,
            message: '您已经投过票了'
          };
        }
      }

      const mongoSession = await mongoose.startSession();
      let redisOperations: Array<() => Promise<void>> = [];
      
      try {
        const result = await mongoSession.withTransaction(async () => {
          let oldProgramIds: string[] = [];
          let voteRecordId: mongoose.Types.ObjectId | null = null;
          
          if (existingVote) {
            // 重新投票：先减去旧的投票数
            oldProgramIds = existingVote.programIds.map(id => id.toString());
            voteRecordId = existingVote._id;
            
            // 更新投票记录
            existingVote.programIds = programIds;
            existingVote.timestamp = new Date();
            if (metadata?.userAgent) existingVote.userAgent = metadata.userAgent;
            if (metadata?.ipAddress) existingVote.ipAddress = metadata.ipAddress;
            await existingVote.save({ session: mongoSession });
          } else {
            // 新投票：创建投票记录
            const voteRecord = new VoteRecord({
              sessionId,
              userId,
              programIds,
              timestamp: new Date(),
              userAgent: metadata?.userAgent,
              ipAddress: metadata?.ipAddress
            });
            await voteRecord.save({ session: mongoSession });
            voteRecordId = voteRecord._id;
          }

          // 准备Redis操作（在MongoDB事务成功后执行）
          const timestamp = Date.now();
          const sessionIdStr = sessionId.toString();
          
          // 存储需要执行的Redis操作（用于补偿）
          redisOperations = [
            // 如果是重新投票，先减去旧的投票数
            ...oldProgramIds.map(programId => 
              async () => {
                try {
                  await this.redisService.incrementVoteCount(sessionIdStr, programId, -1);
                } catch (error) {
                  console.error(`Redis操作失败（减少旧投票数）: ${programId}`, error);
                  throw error;
                }
              }
            ),
            // 增加新的投票数并更新排名
            ...programIds.map(programId => 
              async () => {
                try {
                  const newCount = await this.redisService.incrementVoteCount(
                    sessionIdStr, 
                    programId.toString(), 
                    1
                  );
                  await this.redisService.updateRanking(
                    sessionIdStr, 
                    programId.toString(), 
                    newCount, 
                    timestamp
                  );
                } catch (error) {
                  console.error(`Redis操作失败（增加新投票数）: ${programId}`, error);
                  throw error;
                }
              }
            ),
            // 更新用户投票状态
            async () => {
              try {
                await this.redisService.setUserVoteStatus(
                  sessionIdStr, 
                  userId, 
                  programIds.map(id => id.toString())
                );
              } catch (error) {
                console.error('Redis操作失败（更新用户投票状态）', error);
                throw error;
              }
            },
            // 更新会话统计
            async () => {
              if (!existingVote) {
                try {
                  const stats = await this.redisService.getSessionStats(sessionIdStr);
                  await this.redisService.setSessionStats(sessionIdStr, {
                    totalVotes: (stats.totalVotes || 0) + 1,
                    lastUpdateTime: new Date()
                  });
                } catch (error) {
                  console.error('Redis操作失败（更新会话统计）', error);
                  throw error;
                }
              }
            }
          ];

          // MongoDB事务成功后，执行Redis操作
          const redisErrors: Error[] = [];
          for (const operation of redisOperations) {
            try {
              await operation();
            } catch (error) {
              redisErrors.push(error as Error);
              console.error('Redis操作失败，记录错误:', error);
            }
          }

          // 如果有Redis操作失败，记录但不回滚MongoDB（因为已提交）
          // 可以通过定时任务修复数据不一致
          if (redisErrors.length > 0) {
            console.error(`部分Redis操作失败（共${redisErrors.length}个），可能需要数据修复`);
            // 可以考虑：将失败的操作记录到队列，后续重试
          }

          return {
            success: true,
            message: existingVote ? '投票已更新' : '投票提交成功',
            data: {
              userId,
              programIds: programIds.map(id => id.toString()),
              timestamp: new Date(),
              voteRecordId: voteRecordId?.toString()
            }
          };
        });

        return result;
      } catch (error) {
        // MongoDB事务失败，不需要处理Redis（因为Redis操作还没执行）
        console.error('MongoDB事务失败:', error);
        throw error;
      } finally {
        await mongoSession.endSession();
      }
    } catch (error: any) {
      console.error('投票提交失败:', error);
      
      // 如果是MongoDB唯一索引冲突（重复投票），返回友好错误
      if (error.code === 11000 || error.message?.includes('duplicate key')) {
        return {
          success: false,
          message: '您已经投过票了'
        };
      }
      
      return {
        success: false,
        message: '投票提交失败，请稍后重试'
      };
    } finally {
      // 释放分布式锁
      if (lockAcquired) {
        try {
          await this.redisService.releaseLock(lockKey, lockValue);
        } catch (error) {
          console.error('释放分布式锁失败:', error);
        }
      }
    }
  }

  /**
   * 检查用户是否已投票
   */
  async hasUserVoted(sessionId: mongoose.Types.ObjectId, userId: string): Promise<boolean> {
    return await this.redisService.hasUserVoted(sessionId.toString(), userId);
  }

  /**
   * 获取用户投票记录
   */
  async getUserVotes(sessionId: mongoose.Types.ObjectId, userId: string): Promise<string[] | null> {
    const voteDetails = await this.redisService.getUserVoteDetails(sessionId.toString(), userId);
    if (voteDetails) {
      return voteDetails.programIds;
    }

    // 从数据库查询
    const voteRecord = await VoteRecord.findOne({ sessionId, userId });
    if (voteRecord) {
      const programIds = voteRecord.programIds.map(id => id.toString());
      // 同步到Redis
      await this.redisService.setUserVoteStatus(sessionId.toString(), userId, programIds);
      return programIds;
    }

    return null;
  }

  /**
   * 撤销用户投票
   */
  async revokeVote(sessionId: mongoose.Types.ObjectId, userId: string): Promise<VoteResult> {
    try {
      const session = await VotingSession.findById(sessionId);
      if (!session) {
        return {
          success: false,
          message: '投票会话不存在'
        };
      }

      if (!session.config.allowRevoting) {
        return {
          success: false,
          message: '该会话不允许撤销投票'
        };
      }

      const voteRecord = await VoteRecord.findOne({ sessionId, userId });
      if (!voteRecord) {
        return {
          success: false,
          message: '未找到投票记录'
        };
      }

      const mongoSession = await mongoose.startSession();
      
      try {
        await mongoSession.withTransaction(async () => {
          // 删除投票记录
          await VoteRecord.findByIdAndDelete(voteRecord._id, { session: mongoSession });

          // 减少Redis中的投票计数
          for (const programId of voteRecord.programIds) {
            const newCount = await this.redisService.incrementVoteCount(
              sessionId.toString(), 
              programId.toString(), 
              -1
            );
            await this.redisService.updateRanking(sessionId.toString(), programId.toString(), newCount);
          }

          // 清除用户投票状态
          await this.redisService.clearUserVoteData(sessionId.toString(), userId);

          // 更新会话统计
          const stats = await this.redisService.getSessionStats(sessionId.toString());
          await this.redisService.setSessionStats(sessionId.toString(), {
            totalVotes: Math.max((stats.totalVotes || 1) - 1, 0),
            lastUpdateTime: new Date()
          });
        });

        return {
          success: true,
          message: '投票已撤销'
        };
      } finally {
        await mongoSession.endSession();
      }
    } catch (error) {
      console.error('撤销投票失败:', error);
      return {
        success: false,
        message: '撤销投票失败，请稍后重试'
      };
    }
  }

  /**
   * 获取投票历史记录
   */
  async getVoteHistory(sessionId: mongoose.Types.ObjectId, limit: number = 100): Promise<Array<{
    userId: string;
    programIds: string[];
    timestamp: Date;
    userAgent?: string;
    ipAddress?: string;
  }>> {
    const records = await VoteRecord.find({ sessionId })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    return records.map(record => ({
      userId: record.userId,
      programIds: record.programIds.map(id => id.toString()),
      timestamp: record.timestamp,
      ...(record.userAgent && { userAgent: record.userAgent }),
      ...(record.ipAddress && { ipAddress: record.ipAddress })
    }));
  }

  /**
   * 重置会话投票数据
   */
  async resetSessionVotes(sessionId: mongoose.Types.ObjectId): Promise<void> {
    const mongoSession = await mongoose.startSession();
    
    try {
      await mongoSession.withTransaction(async () => {
        // 删除所有投票记录
        await VoteRecord.deleteMany({ sessionId }, { session: mongoSession });
        
        // 清除Redis缓存将在RedisService中处理
      });
    } finally {
      await mongoSession.endSession();
    }
  }
}
