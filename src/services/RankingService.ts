import mongoose from 'mongoose';
import { RedisService } from './RedisService';
import { ProgramService } from './ProgramService';
import { ProgramRanking, SessionStats } from '../types';

export class RankingService {
  private redisService: RedisService;
  private programService: ProgramService;

  constructor(redisService: RedisService, programService: ProgramService) {
    this.redisService = redisService;
    this.programService = programService;
  }

  /**
   * 获取当前排名
   */
  async getCurrentRankings(sessionId: mongoose.Types.ObjectId): Promise<ProgramRanking[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    try {
      // 获取会话中的所有节目
      const programs = await this.programService.getSessionPrograms(sessionId);
      if (programs.length === 0) {
        return [];
      }

      // 获取投票数据
      const programIds = programs.map(p => p._id.toString());
      const voteCounts = await this.redisService.getBatchVoteCounts(sessionId.toString(), programIds);
      
      // 构建排名数据
      const rankings: ProgramRanking[] = programs.map(program => {
        const voteCount = voteCounts[program._id.toString()] || 0;
        return {
          programId: program._id as any,
          name: program.name,
          voteCount,
          rank: 0, // 将在排序后设置
          ...(program.performer && { performer: program.performer })
        };
      });

      // 排序：按投票数降序，投票数相同时按节目顺序
      rankings.sort((a, b) => {
        if (b.voteCount !== a.voteCount) {
          return b.voteCount - a.voteCount;
        }
        // 投票数相同时，按节目的order字段排序
        const programA = programs.find(p => p._id.toString() === a.programId.toString());
        const programB = programs.find(p => p._id.toString() === b.programId.toString());
        return (programA?.order || 0) - (programB?.order || 0);
      });

      // 设置排名
      let currentRank = 1;
      for (let i = 0; i < rankings.length; i++) {
        const current = rankings[i];
        const previous = rankings[i - 1];
        
        if (i > 0 && current && previous && current.voteCount < previous.voteCount) {
          currentRank = i + 1;
        }
        if (current) {
          current.rank = currentRank;
        }
      }

      return rankings;
    } catch (error) {
      console.error('获取排名失败:', error);
      return [];
    }
  }

  /**
   * 更新排名（增量更新）
   */
  async updateRanking(
    sessionId: mongoose.Types.ObjectId,
    programId: string,
    newVoteCount: number,
    timestamp?: number
  ): Promise<void> {
    try {
      await this.redisService.updateRanking(
        sessionId.toString(),
        programId,
        newVoteCount,
        timestamp || Date.now()
      );
    } catch (error) {
      console.error('更新排名失败:', error);
    }
  }

  /**
   * 获取会话统计信息
   */
  async getSessionStats(sessionId: mongoose.Types.ObjectId): Promise<SessionStats> {
    try {
      const stats = await this.redisService.getSessionStats(sessionId.toString());
      const rankings = await this.getCurrentRankings(sessionId);
      
      return {
        totalVotes: stats.totalVotes || 0,
        activeUsers: stats.activeUsers || 0,
        lastUpdateTime: stats.lastUpdateTime || new Date(),
        rankings,
        isActive: true // 可以从会话配置中获取
      };
    } catch (error) {
      console.error('获取会话统计失败:', error);
      return {
        totalVotes: 0,
        activeUsers: 0,
        lastUpdateTime: new Date(),
        rankings: [],
        isActive: false
      };
    }
  }

  /**
   * 获取排名历史
   */
  async getRankingHistory(
    sessionId: mongoose.Types.ObjectId,
    startTime: Date,
    endTime: Date
  ): Promise<Array<{
    timestamp: Date;
    rankings: ProgramRanking[];
  }>> {
    // 这里可以实现排名历史记录功能
    // 目前返回当前排名作为示例
    const currentRankings = await this.getCurrentRankings(sessionId);
    return [{
      timestamp: new Date(),
      rankings: currentRankings
    }];
  }

  /**
   * 获取热门节目（前N名）
   */
  async getTopPrograms(sessionId: mongoose.Types.ObjectId, limit: number = 5): Promise<ProgramRanking[]> {
    const rankings = await this.getCurrentRankings(sessionId);
    return rankings.slice(0, limit);
  }

  /**
   * 计算排名变化
   */
  async calculateRankingChanges(
    sessionId: mongoose.Types.ObjectId,
    previousRankings: ProgramRanking[]
  ): Promise<Array<{
    programId: string;
    name: string;
    currentRank: number;
    previousRank: number;
    change: number; // 正数表示上升，负数表示下降
  }>> {
    const currentRankings = await this.getCurrentRankings(sessionId);
    const changes: Array<{
      programId: string;
      name: string;
      currentRank: number;
      previousRank: number;
      change: number;
    }> = [];

    for (const current of currentRankings) {
      const previous = previousRankings.find(p => 
        p.programId.toString() === current.programId.toString()
      );
      
      const previousRank = previous ? previous.rank : currentRankings.length + 1;
      const change = previousRank - current.rank; // 排名越小越好，所以是previous - current
      
      changes.push({
        programId: current.programId.toString(),
        name: current.name,
        currentRank: current.rank,
        previousRank,
        change
      });
    }

    return changes;
  }

  /**
   * 重置排名数据
   */
  async resetRankings(sessionId: mongoose.Types.ObjectId): Promise<void> {
    try {
      // 清除Redis中的排名数据
      await this.redisService.clearSessionData(sessionId.toString());
      
      // 重新初始化所有节目的投票计数为0
      const programs = await this.programService.getSessionPrograms(sessionId);
      for (const program of programs) {
        await this.redisService.setVoteCount(sessionId.toString(), program._id.toString(), 0);
      }
    } catch (error) {
      console.error('重置排名失败:', error);
      throw error;
    }
  }
}