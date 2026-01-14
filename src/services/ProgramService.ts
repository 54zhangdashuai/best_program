import mongoose from 'mongoose';
import { Program, ProgramDocument } from '../models/Program';
import { VotingSession } from '../models/VotingSession';
import { VoteRecord } from '../models/VoteRecord';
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
    sessionId: mongoose.Types.ObjectId;
    name: string;
    description?: string;
    performer?: string;
    imageUrl?: string;
    order?: number;
  }): Promise<ProgramDocument> {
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

    const mongoSession = await mongoose.startSession();
    
    try {
      const savedProgram = await mongoSession.withTransaction(async () => {
        const saved = await program.save({ session: mongoSession });
        
        // 更新会话的programs数组
        await VotingSession.findByIdAndUpdate(
          programData.sessionId,
          { $push: { programs: saved._id } },
          { session: mongoSession }
        );

        // 在Redis中初始化投票计数
        await this.redisService.setVoteCount(programData.sessionId.toString(), saved._id.toString(), 0);

        return saved;
      });

      return savedProgram;
    } finally {
      await mongoSession.endSession();
    }
  }

  /**
   * 更新节目信息
   */
  async updateProgram(
    programId: mongoose.Types.ObjectId,
    updateData: {
      name?: string;
      description?: string;
      performer?: string;
      imageUrl?: string;
      order?: number;
    }
  ): Promise<ProgramDocument | null> {
    return await Program.findByIdAndUpdate(
      programId,
      { $set: updateData },
      { new: true, runValidators: true }
    );
  }

  /**
   * 获取会话的所有节目
   */
  async getSessionPrograms(sessionId: mongoose.Types.ObjectId): Promise<ProgramDocument[]> {
    return await Program.find({ sessionId }).sort({ order: 1 });
  }

  async ensureRandomPrograms(
    sessionId: mongoose.Types.ObjectId,
    count: number = 10
  ): Promise<ProgramDocument[]> {
    const existingPrograms = await this.getSessionPrograms(sessionId);
    if (existingPrograms.length > 0) {
      return existingPrograms;
    }

    const namePool = [
      '开场舞',
      '歌曲串烧',
      '相声表演',
      '小品时间',
      '乐队演奏',
      '舞蹈表演',
      '魔术秀',
      '创意视频',
      '年度颁奖',
      '互动游戏'
    ];

    const shuffledNames = [...namePool].sort(() => Math.random() - 0.5).slice(0, count);

    const programsData = shuffledNames.map((name, index) => ({
      sessionId,
      name,
      description: `${name}`,
      performer: `节目组${index + 1}`,
      order: index + 1
    }));

    return await this.createMultiplePrograms(programsData);
  }

  /**
   * 批量创建节目
   */
  async createMultiplePrograms(
    programsData: Array<{
      sessionId: mongoose.Types.ObjectId;
      name: string;
      description?: string;
      performer?: string;
      imageUrl?: string;
      order?: number;
    }>
  ): Promise<ProgramDocument[]> {
    if (programsData.length === 0) {
      return [];
    }

    const sessionId = programsData[0]!.sessionId;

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
      sessionId: data.sessionId,
      name: data.name,
      description: data.description,
      performer: data.performer,
      imageUrl: data.imageUrl,
      order: data.order !== undefined ? data.order : currentOrder++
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
          await this.redisService.setVoteCount(sessionId.toString(), program._id.toString(), 0);
        }

        return createdPrograms;
      });

      return savedPrograms;
    } finally {
      await mongoSession.endSession();
    }
  }

  /**
   * 删除节目
   */
  async deleteProgram(programId: mongoose.Types.ObjectId): Promise<boolean> {
    try {
      const program = await Program.findById(programId);
      if (!program) {
        return false;
      }

      const mongoSession = await mongoose.startSession();
      
      try {
        await mongoSession.withTransaction(async () => {
          // 删除节目
          await Program.findByIdAndDelete(programId, { session: mongoSession });
          
          // 从会话的programs数组中移除
          await VotingSession.findByIdAndUpdate(
            program.sessionId,
            { $pull: { programs: programId } },
            { session: mongoSession }
          );

          // 删除相关的投票记录
          await VoteRecord.deleteMany({ 
            programIds: programId 
          }, { session: mongoSession });

          // 清除Redis中的投票数据
          await this.redisService.clearProgramVoteData(program.sessionId.toString(), programId.toString());
        });

        return true;
      } finally {
        await mongoSession.endSession();
      }
    } catch (error) {
      console.error('删除节目失败:', error);
      return false;
    }
  }

  /**
   * 重新排序节目
   */
  async reorderPrograms(
    sessionId: mongoose.Types.ObjectId,
    programOrders: Array<{ programId: string; order: number }>
  ): Promise<boolean> {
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
  async getProgramRankings(sessionId: mongoose.Types.ObjectId): Promise<ProgramRanking[]> {
    const programs = await Program.find({ sessionId }).sort({ order: 1 });
    const programIds = programs.map(p => p._id.toString());
    
    // 从Redis获取投票数
    const voteCounts = await this.redisService.getBatchVoteCounts(sessionId.toString(), programIds);
    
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
    rank?: number;
  } | null> {
    if (!mongoose.Types.ObjectId.isValid(programId)) {
      return null;
    }

    const program = await Program.findById(programId);
    if (!program) {
      return null;
    }

    const voteCount = await this.redisService.getVoteCount(program.sessionId.toString(), programId);
    
    return {
      programId,
      voteCount
    };
  }
}
