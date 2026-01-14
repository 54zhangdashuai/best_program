import mongoose from 'mongoose';
import { VotingSession, VotingSessionDocument } from '../models/VotingSession';
import { Program, ProgramDocument } from '../models/Program';
import { VoteRecord } from '../models/VoteRecord';
import { RedisService } from './RedisService';
import { VotingSession as IVotingSession, Program as IProgram } from '../types';

export class SessionService {
  private redisService: RedisService;

  constructor(redisService: RedisService) {
    this.redisService = redisService;
  }

  /**
   * 创建新的投票会话
   */
  async createSession(sessionData: {
    name: string;
    description?: string;
    maxSelectionsPerUser?: number;
    allowRevoting?: boolean;
    isActive?: boolean;
    startTime?: Date;
    endTime?: Date;
  }): Promise<VotingSessionDocument> {
    const session = new VotingSession({
      name: sessionData.name,
      description: sessionData.description,
      config: {
        maxSelectionsPerUser: sessionData.maxSelectionsPerUser ?? 2,
        allowRevoting: sessionData.allowRevoting ?? false,
        isActive: sessionData.isActive ?? true,
        startTime: sessionData.startTime,
        endTime: sessionData.endTime
      },
      programs: []
    });

    const savedSession = await session.save();
    
    // 初始化Redis中的会话统计
    await this.redisService.setSessionStats(savedSession._id.toString(), {
      totalVotes: 0,
      activeUsers: 0,
      lastUpdateTime: new Date()
    });

    return savedSession;
  }

  /**
   * 获取投票会话详情
   */
  async getSession(sessionId: string): Promise<VotingSessionDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    return await VotingSession.findById(sessionId).populate('programs');
  }

  /**
   * 更新投票会话配置
   */
  async updateSession(
    sessionId: string, 
    updateData: Partial<{
      name: string;
      description: string;
      maxSelectionsPerUser: number;
      allowRevoting: boolean;
      isActive: boolean;
      startTime: Date;
      endTime: Date;
    }>
  ): Promise<VotingSessionDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    const updateFields: any = {};
    
    if (updateData.name !== undefined) updateFields.name = updateData.name;
    if (updateData.description !== undefined) updateFields.description = updateData.description;
    
    // 更新配置字段
    if (updateData.maxSelectionsPerUser !== undefined) {
      updateFields['config.maxSelectionsPerUser'] = updateData.maxSelectionsPerUser;
    }
    if (updateData.allowRevoting !== undefined) {
      updateFields['config.allowRevoting'] = updateData.allowRevoting;
    }
    if (updateData.isActive !== undefined) {
      updateFields['config.isActive'] = updateData.isActive;
    }
    if (updateData.startTime !== undefined) {
      updateFields['config.startTime'] = updateData.startTime;
    }
    if (updateData.endTime !== undefined) {
      updateFields['config.endTime'] = updateData.endTime;
    }

    return await VotingSession.findByIdAndUpdate(
      sessionId,
      { $set: updateFields },
      { new: true, runValidators: true }
    ).populate('programs');
  }

  /**
   * 删除投票会话
   */
  async deleteSession(sessionId: mongoose.Types.ObjectId): Promise<boolean> {
    const session = await mongoose.startSession();
    
    try {
      await session.withTransaction(async () => {
        // 删除相关的投票记录
        await VoteRecord.deleteMany({ sessionId });
        
        // 删除相关的节目
        await Program.deleteMany({ sessionId });
        
        // 删除会话
        await VotingSession.findByIdAndDelete(sessionId);
        
        // 清理Redis中的数据
        await this.redisService.clearSessionData(sessionId.toString());
      });
      
      return true;
    } catch (error) {
      console.error('删除会话失败:', error);
      return false;
    } finally {
      await session.endSession();
    }
  }

  /**
   * 获取所有活跃的投票会话
   */
  async getActiveSessions(): Promise<VotingSessionDocument[]> {
    return await VotingSession.find({ 'config.isActive': true })
      .populate('programs')
      .sort({ createdAt: -1 });
  }

  /**
   * 获取所有投票会话
   */
  async getAllSessions(): Promise<VotingSessionDocument[]> {
    return await VotingSession.find()
      .populate('programs')
      .sort({ createdAt: -1 });
  }

  /**
   * 获取所有投票会话（分页）
   */
  async getAllSessionsPaginated(page: number = 1, limit: number = 10): Promise<{
    sessions: VotingSessionDocument[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const skip = (page - 1) * limit;
    
    const [sessions, total] = await Promise.all([
      VotingSession.find()
        .populate('programs')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      VotingSession.countDocuments()
    ]);

    return {
      sessions,
      total,
      page,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * 激活投票会话
   */
  async activateSession(sessionId: string): Promise<VotingSessionDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    return await VotingSession.findByIdAndUpdate(
      sessionId,
      { $set: { 'config.isActive': true } },
      { new: true }
    ).populate('programs');
  }

  /**
   * 停用投票会话
   */
  async deactivateSession(sessionId: string): Promise<VotingSessionDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    return await VotingSession.findByIdAndUpdate(
      sessionId,
      { $set: { 'config.isActive': false } },
      { new: true }
    ).populate('programs');
  }

  /**
   * 检查会话是否当前活跃
   */
  async isSessionActive(sessionId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return false;
    }

    const session = await VotingSession.findById(sessionId);
    if (!session) return false;

    const now = new Date();
    const config = session.config;

    if (!config.isActive) return false;
    if (config.startTime && now < config.startTime) return false;
    if (config.endTime && now > config.endTime) return false;

    return true;
  }

  /**
   * 重置投票会话数据
   */
  async resetSessionData(sessionId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return false;
    }

    const session = await mongoose.startSession();
    
    try {
      await session.withTransaction(async () => {
        // 删除所有投票记录
        await VoteRecord.deleteMany({ sessionId });
        
        // 清理Redis中的投票数据
        await this.redisService.clearSessionData(sessionId);
        
        // 重新初始化Redis统计
        await this.redisService.setSessionStats(sessionId, {
          totalVotes: 0,
          activeUsers: 0,
          lastUpdateTime: new Date()
        });
      });
      
      return true;
    } catch (error) {
      console.error('重置会话数据失败:', error);
      return false;
    } finally {
      await session.endSession();
    }
  }

  /**
   * 获取会话统计信息
   */
  async getSessionStatistics(sessionId: string): Promise<{
    totalVotes: number;
    totalPrograms: number;
    activeUsers: number;
    lastUpdateTime: Date;
    isActive: boolean;
  } | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    const session = await VotingSession.findById(sessionId);
    if (!session) return null;

    const [voteCount, programCount, redisStats] = await Promise.all([
      VoteRecord.countDocuments({ sessionId }),
      Program.countDocuments({ sessionId }),
      this.redisService.getSessionStats(sessionId)
    ]);

    return {
      totalVotes: voteCount,
      totalPrograms: programCount,
      activeUsers: redisStats.activeUsers || 0,
      lastUpdateTime: redisStats.lastUpdateTime || new Date(),
      isActive: await this.isSessionActive(sessionId)
    };
  }
}
