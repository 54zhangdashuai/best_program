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

    // 验证节目ID
    if (!programIds || programIds.length === 0) {
      return { isValid: false, error: '请至少选择一个节目' };
    }

    // 检查选择数量限制
    if (programIds.length > session.config.maxSelectionsPerUser) {
      return { isValid: false, error: `最多只能选择${session.config.maxSelectionsPerUser}个节目` };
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
   * 提交投票
   */
  async submitVote(
    voteData: VoteSubmission,
    ipAddress: string,
    userAgent: string
  ): Promise<VoteResult> {
    const userId = voteData.userId || this.generateUserId(ipAddress, userAgent);
    
    try {
      // 验证投票数据
      const validation = await this.validateVoteSubmission(
        voteData.sessionId,
        voteData.programIds,
        userId
      );

      if (!validation.isValid) {
        return {
          success: false,
          message: validation.error || '投票验证失败'
        };
      }

      // 检查是否是重新投票
      const existingVote = await VoteRecord.findOne({
        sessionId: voteData.sessionId,
        userId
      });

      const session = await mongoose.startSession();
      
      try {
        const result = await session.withTransaction(async () => {
          let oldProgramIds: string[] = [];
          
          if (existingVote) {
            // 重新投票：先减去旧的投票数
            oldProgramIds = existingVote.programIds.map(id => id.toString());
            
            // 更新投票记录
            existingVote.programIds = voteData.programIds.map(id => new mongoose.Types.ObjectId(id));
            existingVote.timestamp = new Date();
            existingVote.userAgent = userAgent;
            existingVote.ipAddress = ipAddress;
            await existingVote.save({ session });
          } else {
            // 新投票：创建投票记录
            const voteRecord = new VoteRecord({
              sessionId: voteData.sessionId,
              userId,
              programIds: voteData.programIds.map(id => new mongoose.Types.ObjectId(id)),
              timestamp: new Date(),
              userAgent,
              ipAddress
            });
            await voteRecord.save({ session });
          }

          // 更新Redis中的投票计数
          const timestamp = Date.now();
          
          // 如果是重新投票，先减去旧的投票数
          for (const programId of oldProgramIds) {
            await this.redisService.incrementVoteCount(voteData.sessionId, programId, -1);
          }
          
          // 增加新的投票数并更新排名
          for (const programId of voteData.programIds) {
            const newCount = await this.redisService.incrementVoteCount(voteData.sessionId, programId, 1);
            await this.redisService.updateRanking(voteData.sessionId, programId, newCount, timestamp);
          }

          // 更新用户投票状态
          await this.redisService.setUserVoteStatus(voteData.sessionId, userId, voteData.programIds);

          // 更新会话统计
          if (!existingVote) {
            const stats = await this.redisService.getSessionStats(voteData.sessionId);
            await this.redisService.setSessionStats(voteData.sessionId, {
              totalVotes: (stats.totalVotes || 0) + 1,
              lastUpdateTime: new Date()
            });
          }

          return {
            success: true,
            message: existingVote ? '投票已更新' : '投票提交成功',
            data: {
              userId,
              programIds: voteData.programIds,
              timestamp: new Date()
            }
          };
        });

        return result;
      } finally {
        await session.endSession();
      }
    } catch (error) {
      console.error('投票提交失败:', error);
      return {
        success: false,
        message: '投票提交失败，请稍后重试'
      };
    }
  }

  /**
   * 获取用户投票详情
   */
  async getUserVote(sessionId: string, userId: string): Promise<{
    hasVoted: boolean;
    voteDetails?: {
      programIds: string[];
      timestamp: Date;
    };
  }> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return { hasVoted: false };
    }

    // 先从Redis检查
    const redisDetails = await this.redisService.getUserVoteDetails(sessionId, userId);
    if (redisDetails) {
      return {
        hasVoted: true,
        voteDetails: {
          programIds: redisDetails.programIds,
          timestamp: new Date(redisDetails.timestamp)
        }
      };
    }

    // 如果Redis中没有，从数据库查询
    const voteRecord = await VoteRecord.findOne({ sessionId, userId });
    if (voteRecord) {
      const programIds = voteRecord.programIds.map(id => id.toString());
      
      // 同步到Redis
      await this.redisService.setUserVoteStatus(sessionId, userId, programIds);
      
      return {
        hasVoted: true,
        voteDetails: {
          programIds,
          timestamp: voteRecord.timestamp
        }
      };
    }

    return { hasVoted: false };
  }

  /**
   * 获取投票结果和排名
   */
  async getVotingResults(sessionId: string): Promise<ProgramRanking[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    const programs = await Program.find({ sessionId }).sort({ order: 1 });
    const programIds = programs.map(p => p._id.toString());
    
    // 从Redis获取投票数
    const voteCounts = await this.redisService.getBatchVoteCounts(sessionId, programIds);
    
    // 构建排名数据
    const rankings: ProgramRanking[] = programs.map(program => ({
      programId: program._id as any,
      name: program.name,
      voteCount: voteCounts[program._id.toString()] || 0,
      rank: 0,
      ...(program.performer && { performer: program.performer })
    }));

    // 按投票数排序
    rankings.sort((a, b) => {
      if (b.voteCount !== a.voteCount) {
        return b.voteCount - a.voteCount; // 按投票数降序
      }
      // 如果投票数相同，按节目顺序排序
      const programA = programs.find(p => p._id.toString() === a.programId.toString());
      const programB = programs.find(p => p._id.toString() === b.programId.toString());
      return (programA?.order || 0) - (programB?.order || 0);
    });

    // 设置排名
    let currentRank = 1;
    for (let i = 0; i < rankings.length; i++) {
      const currentRanking = rankings[i];
      const previousRanking = rankings[i - 1];
      
      if (i > 0 && currentRanking && previousRanking && currentRanking.voteCount < previousRanking.voteCount) {
        currentRank = i + 1;
      }
      if (currentRanking) {
        currentRanking.rank = currentRank;
      }
    }

    return rankings;
  }

  /**
   * 获取投票统计信息
   */
  async getVotingStatistics(sessionId: string): Promise<{
    totalVotes: number;
    totalPrograms: number;
    averageVotesPerProgram: number;
    topPrograms: ProgramRanking[];
    votingTrend?: Array<{ time: string; count: number }>;
  } | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    const [totalVotes, totalPrograms, rankings] = await Promise.all([
      VoteRecord.countDocuments({ sessionId }),
      Program.countDocuments({ sessionId }),
      this.getVotingResults(sessionId)
    ]);

    const averageVotesPerProgram = totalPrograms > 0 ? totalVotes / totalPrograms : 0;
    const topPrograms = rankings.slice(0, 5); // 前5名

    return {
      totalVotes,
      totalPrograms,
      averageVotesPerProgram: Math.round(averageVotesPerProgram * 100) / 100,
      topPrograms
    };
  }

  /**
   * 获取投票趋势数据
   */
  async getVotingTrend(
    sessionId: string,
    startTime: Date,
    endTime: Date
  ): Promise<Array<{ time: string; count: number }>> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    const trendData = await VoteRecord.aggregate([
      {
        $match: {
          sessionId: new mongoose.Types.ObjectId(sessionId),
          timestamp: { $gte: startTime, $lte: endTime }
        }
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d %H:%M',
              date: '$timestamp'
            }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    return trendData.map(item => ({
      time: item._id,
      count: item.count
    }));
  }

  /**
   * 撤销投票（如果允许）
   */
  async revokeVote(sessionId: string, userId: string): Promise<VoteResult> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return {
        success: false,
        message: '无效的会话ID'
      };
    }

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
              sessionId, 
              programId.toString(), 
              -1
            );
            await this.redisService.updateRanking(sessionId, programId.toString(), newCount);
          }

          // 清除用户投票状态
          await this.redisService.clearUserVoteData(sessionId, userId);

          // 更新会话统计
          const stats = await this.redisService.getSessionStats(sessionId);
          await this.redisService.setSessionStats(sessionId, {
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
}