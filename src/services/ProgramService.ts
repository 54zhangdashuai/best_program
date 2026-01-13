import mongoose from 'mongoose';
import { Program, ProgramDocument } from '../models/Program';
import { VotingSession } from '../models/VotingSession';
import { RedisService } from './RedisService';
import { ProgramRanking } from '../types';

export class ProgramService {
  private redisService: RedisService;

  constructor(redisService: RedisService) {
    this.redisService = redisService;
  }

  /**
   * 创建新节目
   */
  async createProgram(programData: {
    sessionId: string;
    name: string;
    description?: string;
    performer?: string;
    imageUrl?: string;
    order?: number;
  }): Promise<ProgramDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(programData.sessionId)) {
      return null;
    }

    // 检查会话是否存在
    const session = await VotingSession.findById(programData.sessionId);
    if (!session) {
      throw new Error('投票会话不存在');
    }

    // 如果没有指定order，使用下一个可用的order
    let order = programData.order;
    if (order === undefined) {
      const maxOrder = await Program.findOne({ sessionId: programData.sessionId })
        .sort({ order: -1 })
        .select('order');
      order = maxOrder ? maxOrder.order + 1 : 1;
    }

    const program = new Program({
      sessionId: programData.sessionId,
      name: programData.name,
      description: programData.description,
      performer: programData.performer,
      imageUrl: programData.imageUrl,
      order
    });

    const savedProgram = await program.save();

    // 更新会话的programs数组
    await VotingSession.findByIdAndUpdate(
      programData.sessionId,
      { $push: { programs: savedProgram._id } }
    );

    // 在Redis中初始化投票计数
    await this.redisService.setVoteCount(programData.sessionId, savedProgram._id.toString(), 0);

    return savedProgram;
  }

  /**
   * 获取节目详情
   */
  async getProgram(programId: string): Promise<ProgramDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(programId)) {
      return null;
    }

    return await Program.findById(programId);
  }

  /**
   * 更新节目信息
   */
  async updateProgram(
    programId: string,
    updateData: Partial<{
      name: string;
      description: string;
      performer: string;
      imageUrl: string;
      order: number;
    }>
  ): Promise<ProgramDocument | null> {
    if (!mongoose.Types.ObjectId.isValid(programId)) {
      return null;
    }

    return await Program.findByIdAndUpdate(
      programId,
      { $set: updateData },
      { new: true, runValidators: true }
    );
  }

  /**
   * 删除节目
   */
  async deleteProgram(programId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(programId)) {
      return false;
    }

    const program = await Program.findById(programId);
    if (!program) return false;

    const session = await mongoose.startSession();
    
    try {
      await session.withTransaction(async () => {
        // 从会话的programs数组中移除
        await VotingSession.findByIdAndUpdate(
          program.sessionId,
          { $pull: { programs: programId } }
        );

        // 删除节目
        await Program.findByIdAndDelete(programId);

        // 清理Redis中的投票数据
        await this.redisService.setVoteCount(
          program.sessionId.toString(), 
          programId, 
          0
        );
      });
      
      return true;
    } catch (error) {
      console.error('删除节目失败:', error);
      return false;
    } finally {
      await session.endSession();
    }
  }

  /**
   * 获取会话中的所有节目
   */
  async getProgramsBySession(sessionId: string): Promise<ProgramDocument[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    return await Program.find({ sessionId }).sort({ order: 1 });
  }

  /**
   * 批量创建节目
   */
  async createMultiplePrograms(
    sessionId: string,
    programsData: Array<{
      name: string;
      description?: string;
      performer?: string;
      imageUrl?: string;
    }>
  ): Promise<ProgramDocument[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      throw new Error('无效的会话ID');
    }

    // 检查会话是否存在
    const session = await VotingSession.findById(sessionId);
    if (!session) {
      throw new Error('投票会话不存在');
    }

    // 获取当前最大的order值
    const maxOrder = await Program.findOne({ sessionId })
      .sort({ order: -1 })
      .select('order');
    
    let currentOrder = maxOrder ? maxOrder.order + 1 : 1;

    const programs = programsData.map(data => ({
      sessionId,
      name: data.name,
      description: data.description,
      performer: data.performer,
      imageUrl: data.imageUrl,
      order: currentOrder++
    }));

    const mongoSession = await mongoose.startSession();
    
    try {
      const savedPrograms = await mongoSession.withTransaction(async () => {
        const createdPrograms = await Program.insertMany(programs, { session: mongoSession });
        
        // 更新会话的programs数组
        const programIds = createdPrograms.map(p => p._id);
        await VotingSession.findByIdAndUpdate(
          sessionId,
          { $push: { programs: { $each: programIds } } },
          { session: mongoSession }
        );

        // 在Redis中初始化投票计数
        for (const program of createdPrograms) {
          await this.redisService.setVoteCount(sessionId, program._id.toString(), 0);
        }

        return createdPrograms;
      });

      return savedPrograms;
    } finally {
      await mongoSession.endSession();
    }
  }

  /**
   * 重新排序节目
   */
  async reorderPrograms(
    sessionId: string,
    programOrders: Array<{ programId: string; order: number }>
  ): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return false;
    }

    const session = await mongoose.startSession();
    
    try {
      await session.withTransaction(async () => {
        for (const { programId, order } of programOrders) {
          if (mongoose.Types.ObjectId.isValid(programId)) {
            await Program.findOneAndUpdate(
              { _id: programId, sessionId },
              { $set: { order } },
              { session }
            );
          }
        }
      });
      
      return true;
    } catch (error) {
      console.error('重新排序节目失败:', error);
      return false;
    } finally {
      await session.endSession();
    }
  }

  /**
   * 获取节目排名（包含投票数）
   */
  async getProgramRankings(sessionId: string): Promise<ProgramRanking[]> {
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

    // 按投票数排序并设置排名
    rankings.sort((a, b) => {
      if (b.voteCount !== a.voteCount) {
        return b.voteCount - a.voteCount; // 按投票数降序
      }
      // 如果投票数相同，按创建时间排序（这里简化为按ID排序）
      return a.programId.toString().localeCompare(b.programId.toString());
    });

    // 设置排名
    rankings.forEach((ranking, index) => {
      ranking.rank = index + 1;
    });

    return rankings;
  }

  /**
   * 获取节目的投票统计
   */
  async getProgramVoteStats(programId: string): Promise<{
    programId: string;
    voteCount: number;
    rank: number;
  } | null> {
    if (!mongoose.Types.ObjectId.isValid(programId)) {
      return null;
    }

    const program = await Program.findById(programId);
    if (!program) return null;

    const voteCount = await this.redisService.getVoteCount(
      program.sessionId.toString(), 
      programId
    );
    
    const rank = await this.redisService.getProgramRank(
      program.sessionId.toString(), 
      programId
    );

    return {
      programId,
      voteCount,
      rank
    };
  }

  /**
   * 搜索节目
   */
  async searchPrograms(
    sessionId: string,
    query: string,
    limit: number = 10
  ): Promise<ProgramDocument[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    return await Program.find({
      sessionId,
      $or: [
        { name: { $regex: query, $options: 'i' } },
        { description: { $regex: query, $options: 'i' } },
        { performer: { $regex: query, $options: 'i' } }
      ]
    })
    .sort({ order: 1 })
    .limit(limit);
  }
}