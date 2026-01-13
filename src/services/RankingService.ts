import { RedisService } from './RedisService';
import { ProgramService } from './ProgramService';
import { VoteRecord } from '../models/VoteRecord';
import { ProgramRanking } from '../types';
import mongoose from 'mongoose';

export class RankingService {
  private redisService: RedisService;
  private programService: ProgramService;

  constructor(redisService: RedisService, programService: ProgramService) {
    this.redisService = redisService;
    this.programService = programService;
  }

  /**
   * 计算并更新会话的完整排名
   */
  async calculateAndUpdateRankings(sessionId: string): Promise<ProgramRanking[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    try {
      // 获取会话中的所有节目
      const programs = await this.programService.getProgramsBySession(sessionId);
      if (programs.length === 0) {
        return [];
      }

      // 从数据库获取实际投票统计
      const voteStats = await VoteRecord.aggregate([
        { $match: { sessionId: new mongoose.Types.ObjectId(sessionId) } },
        { $unwind: '$programIds' },
        { 
          $group: {
            _id: '$programIds',
            voteCount: { $sum: 1 },
            firstVoteTime: { $min: '$timestamp' }
          }
        }
      ]);

      // 创建投票统计映射
      const voteStatsMap = new Map();
      voteStats.forEach(stat => {
        voteStatsMap.set(stat._id.toString(), {
          voteCount: stat.voteCount,
          firstVoteTime: stat.firstVoteTime
        });
      });

      // 构建排名数据
      const rankings: ProgramRanking[] = programs.map(program => {
        const stats = voteStatsMap.get(program._id.toString());
        return {
          programId: program._id as any,
          name: program.name,
          voteCount: stats?.voteCount || 0,
          rank: 0, // 将在排序后设置
          ...(program.performer && { performer: program.performer }),
          firstVoteTime: stats?.firstVoteTime
        };
      });

      // 排序逻辑：按投票数降序，投票数相同时按首次投票时间升序
      rankings.sort((a, b) => {
        if (b.voteCount !== a.voteCount) {
          return b.voteCount - a.voteCount; // 投票数降序
        }
        
        // 投票数相同时，按首次投票时间排序
        if (a.firstVoteTime && b.firstVoteTime) {
          return a.firstVoteTime.getTime() - b.firstVoteTime.getTime(); // 时间升序（早投票的排前面）
        }
        
        // 如果没有投票时间，按节目创建顺序
        const programA = programs.find(p => p._id.toString() === a.programId.toString());
        const programB = programs.find(p => p._id.toString() === b.programId.toString());
        return (programA?.order || 0) - (programB?.order || 0);
      });

      // 设置排名
      let currentRank = 1;
      for (let i = 0; i < rankings.length; i++) {
        const currentRanking = rankings[i];
        const previousRanking = rankings[i - 1];
        
        if (i > 0 && currentRanking && previousRanking && 
            currentRanking.voteCount < previousRanking.voteCount) {
          currentRank = i + 1;
        }
        if (currentRanking) {
          currentRanking.rank = currentRank;
        }
      }

      // 更新Redis中的排名数据
      await this.updateRedisRankings(sessionId, rankings);

      return rankings;
    } catch (error) {
      console.error('计算排名失败:', error);
      return [];
    }
  }

  /**
   * 更新Redis中的排名数据
   */
  private async updateRedisRankings(sessionId: string, rankings: ProgramRanking[]): Promise<void> {
    try {
      // 更新每个节目的投票数
      for (const ranking of rankings) {
        await this.redisService.setVoteCount(
          sessionId, 
          ranking.programId.toString(), 
          ranking.voteCount
        );

        // 更新排名（使用负数分数让高票数排在前面）
        const timestamp = ranking.firstVoteTime ? ranking.firstVoteTime.getTime() : Date.now();
        await this.redisService.updateRanking(
          sessionId, 
          ranking.programId.toString(), 
          ranking.voteCount, 
          timestamp
        );
      }

      // 更新会话统计
      const totalVotes = rankings.reduce((sum, r) => sum + r.voteCount, 0);
      await this.redisService.setSessionStats(sessionId, {
        totalVotes,
        lastUpdateTime: new Date()
      });
    } catch (error) {
      console.error('更新Redis排名失败:', error);
    }
  }

  /**
   * 获取实时排名（从Redis）
   */
  async getRealTimeRankings(sessionId: string, limit?: number): Promise<ProgramRanking[]> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return [];
    }

    try {
      // 从Redis获取排名顺序
      const rankedProgramIds = await this.redisService.getRankings(sessionId, limit);
      
      if (rankedProgramIds.length === 0) {
        // 如果Redis中没有数据，从数据库计算
        return await this.calculateAndUpdateRankings(sessionId);
      }

      // 获取节目信息
      const programs = await this.programService.getProgramsBySession(sessionId);
      const programMap = new Map(programs.map(p => [p._id.toString(), p]));

      // 获取投票数
      const voteCounts = await this.redisService.getBatchVoteCounts(sessionId, rankedProgramIds);

      // 构建排名结果
      const rankings: ProgramRanking[] = [];
      let currentRank = 1;
      let previousVoteCount = -1;

      for (let i = 0; i < rankedProgramIds.length; i++) {
        const programId = rankedProgramIds[i];
        if (!programId) continue; // 跳过undefined值
        
        const program = programMap.get(programId);
        const voteCount = voteCounts[programId] || 0;

        if (program) {
          // 如果投票数不同，更新排名
          if (voteCount < previousVoteCount) {
            currentRank = i + 1;
          }

          rankings.push({
            programId: program._id as any,
            name: program.name,
            voteCount,
            rank: currentRank,
            ...(program.performer && { performer: program.performer })
          });

          previousVoteCount = voteCount;
        }
      }

      return rankings;
    } catch (error) {
      console.error('获取实时排名失败:', error);
      return [];
    }
  }

  /**
   * 增量更新排名（当有新投票时调用）
   */
  async incrementalUpdateRanking(
    sessionId: string, 
    programIds: string[], 
    increment: number = 1
  ): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return;
    }

    try {
      const timestamp = Date.now();
      
      // 更新每个节目的投票数和排名
      for (const programId of programIds) {
        if (mongoose.Types.ObjectId.isValid(programId)) {
          const newCount = await this.redisService.incrementVoteCount(
            sessionId, 
            programId, 
            increment
          );
          
          await this.redisService.updateRanking(
            sessionId, 
            programId, 
            newCount, 
            timestamp
          );
        }
      }

      // 更新会话统计
      const stats = await this.redisService.getSessionStats(sessionId);
      await this.redisService.setSessionStats(sessionId, {
        totalVotes: (stats.totalVotes || 0) + (increment * programIds.length),
        lastUpdateTime: new Date()
      });
    } catch (error) {
      console.error('增量更新排名失败:', error);
    }
  }

  /**
   * 获取节目的排名位置
   */
  async getProgramRankPosition(sessionId: string, programId: string): Promise<{
    rank: number;
    voteCount: number;
    totalPrograms: number;
  } | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId) || !mongoose.Types.ObjectId.isValid(programId)) {
      return null;
    }

    try {
      const [rank, voteCount, totalPrograms] = await Promise.all([
        this.redisService.getProgramRank(sessionId, programId),
        this.redisService.getVoteCount(sessionId, programId),
        this.programService.getProgramsBySession(sessionId).then(programs => programs.length)
      ]);

      return {
        rank: rank > 0 ? rank : totalPrograms, // 如果没有排名，放在最后
        voteCount,
        totalPrograms
      };
    } catch (error) {
      console.error('获取节目排名位置失败:', error);
      return null;
    }
  }

  /**
   * 获取排名变化历史
   */
  async getRankingHistory(
    sessionId: string, 
    programId: string, 
    timeRange: { start: Date; end: Date }
  ): Promise<Array<{ timestamp: Date; rank: number; voteCount: number }>> {
    if (!mongoose.Types.ObjectId.isValid(sessionId) || !mongoose.Types.ObjectId.isValid(programId)) {
      return [];
    }

    try {
      // 从投票记录中分析排名变化
      const voteHistory = await VoteRecord.find({
        sessionId,
        timestamp: { $gte: timeRange.start, $lte: timeRange.end }
      }).sort({ timestamp: 1 });

      const rankingHistory: Array<{ timestamp: Date; rank: number; voteCount: number }> = [];
      const voteCountMap = new Map<string, number>();
      
      // 初始化所有节目的投票数为0
      const programs = await this.programService.getProgramsBySession(sessionId);
      programs.forEach(program => {
        voteCountMap.set(program._id.toString(), 0);
      });

      // 按时间顺序处理每个投票
      for (const vote of voteHistory) {
        // 更新投票数
        vote.programIds.forEach(id => {
          const programId = id.toString();
          voteCountMap.set(programId, (voteCountMap.get(programId) || 0) + 1);
        });

        // 如果这个投票包含目标节目，记录当时的排名
        if (vote.programIds.some(id => id.toString() === programId)) {
          const currentVoteCount = voteCountMap.get(programId) || 0;
          
          // 计算当时的排名
          let rank = 1;
          for (const [, count] of voteCountMap) {
            if (count > currentVoteCount) {
              rank++;
            }
          }

          rankingHistory.push({
            timestamp: vote.timestamp,
            rank,
            voteCount: currentVoteCount
          });
        }
      }

      return rankingHistory;
    } catch (error) {
      console.error('获取排名历史失败:', error);
      return [];
    }
  }

  /**
   * 重新计算所有排名（数据修复用）
   */
  async recalculateAllRankings(sessionId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return false;
    }

    try {
      // 清除Redis中的旧数据
      await this.redisService.clearSessionData(sessionId);
      
      // 重新计算排名
      const rankings = await this.calculateAndUpdateRankings(sessionId);
      
      return rankings.length > 0;
    } catch (error) {
      console.error('重新计算排名失败:', error);
      return false;
    }
  }

  /**
   * 获取排名统计信息
   */
  async getRankingStatistics(sessionId: string): Promise<{
    totalVotes: number;
    totalPrograms: number;
    averageVotesPerProgram: number;
    topProgram: ProgramRanking | null;
    rankingDistribution: Array<{ rank: number; count: number }>;
  } | null> {
    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return null;
    }

    try {
      const rankings = await this.getRealTimeRankings(sessionId);
      
      if (rankings.length === 0) {
        return {
          totalVotes: 0,
          totalPrograms: 0,
          averageVotesPerProgram: 0,
          topProgram: null,
          rankingDistribution: []
        };
      }

      const totalVotes = rankings.reduce((sum, r) => sum + r.voteCount, 0);
      const totalPrograms = rankings.length;
      const averageVotesPerProgram = totalPrograms > 0 ? totalVotes / totalPrograms : 0;
      const topProgram = rankings[0] || null;

      // 计算排名分布
      const rankingDistribution = new Map<number, number>();
      rankings.forEach(r => {
        rankingDistribution.set(r.rank, (rankingDistribution.get(r.rank) || 0) + 1);
      });

      return {
        totalVotes,
        totalPrograms,
        averageVotesPerProgram: Math.round(averageVotesPerProgram * 100) / 100,
        topProgram,
        rankingDistribution: Array.from(rankingDistribution.entries()).map(([rank, count]) => ({
          rank,
          count
        }))
      };
    } catch (error) {
      console.error('获取排名统计失败:', error);
      return null;
    }
  }
}