import { SessionStats } from '../types';

export class RedisService {
  private _client: any; // 使用any来避免复杂的Redis类型问题
  private isConnected: boolean = false;

  constructor(client: any) {
    this._client = client;
  }

  // 公共访问器
  get client() {
    return this._client;
  }

  // 连接状态检查
  async ensureConnected(): Promise<void> {
    // 使用 node-redis v4 的 isOpen 属性检查连接状态
    if (this.client.isOpen) {
      this.isConnected = true;
      return;
    }
    
    // 如果没有连接，尝试连接
    if (!this.isConnected) {
      try {
        await this.client.connect();
        this.isConnected = true;
      } catch (error: any) {
        // 如果错误是"Socket already opened"，说明已经连接或正在连接，可以忽略
        if (error.message === 'Socket already opened' || (error.message && error.message.includes('Socket already opened'))) {
          this.isConnected = true;
          return;
        }
        throw error;
      }
    }
  }

  // 投票计数相关方法

  /**
   * 增加节目投票数
   */
  async incrementVoteCount(sessionId: string, programId: string, count: number = 1): Promise<number> {
    await this.ensureConnected();
    const key = `session:${sessionId}:votes:${programId}`;
    return await this.client.incrBy(key, count);
  }

  /**
   * 获取节目投票数
   */
  async getVoteCount(sessionId: string, programId: string): Promise<number> {
    await this.ensureConnected();
    const key = `session:${sessionId}:votes:${programId}`;
    const count = await this.client.get(key);
    return count ? parseInt(count, 10) : 0;
  }

  /**
   * 批量获取节目投票数
   */
  async getBatchVoteCounts(sessionId: string, programIds: string[]): Promise<Record<string, number>> {
    await this.ensureConnected();
    const keys = programIds.map(id => `session:${sessionId}:votes:${id}`);
    const counts = await this.client.mGet(keys);
    
    const result: Record<string, number> = {};
    programIds.forEach((programId, index) => {
      result[programId] = counts[index] ? parseInt(counts[index]!, 10) : 0;
    });
    
    return result;
  }

  /**
   * 设置节目投票数（用于初始化或重置）
   */
  async setVoteCount(sessionId: string, programId: string, count: number): Promise<void> {
    await this.ensureConnected();
    const key = `session:${sessionId}:votes:${programId}`;
    await this.client.set(key, count.toString());
  }

  // 排名相关方法

  /**
   * 更新节目排名（使用有序集合）
   */
  async updateRanking(sessionId: string, programId: string, voteCount: number, timestamp?: number): Promise<void> {
    await this.ensureConnected();
    const rankingKey = `session:${sessionId}:rankings`;
    
    // 使用负数作为分数，这样分数高的排在前面
    // 如果票数相同，使用时间戳作为次要排序（早投票的排前面）
    const score = timestamp ? -voteCount * 1000000 + timestamp : -voteCount * 1000000;
    
    await this.client.zAdd(rankingKey, {
      score,
      value: programId
    });
  }

  /**
   * 获取排名列表
   */
  async getRankings(sessionId: string, limit?: number): Promise<string[]> {
    await this.ensureConnected();
    const rankingKey = `session:${sessionId}:rankings`;
    
    if (limit) {
      return await this.client.zRange(rankingKey, 0, limit - 1);
    } else {
      return await this.client.zRange(rankingKey, 0, -1);
    }
  }

  /**
   * 获取详细排名信息（包含分数）
   */
  async getDetailedRankings(sessionId: string, limit?: number): Promise<Array<{programId: string, score: number}>> {
    await this.ensureConnected();
    const rankingKey = `session:${sessionId}:rankings`;
    
    const results = limit 
      ? await this.client.zRangeWithScores(rankingKey, 0, limit - 1)
      : await this.client.zRangeWithScores(rankingKey, 0, -1);
    
    return results.map((item: any) => ({
      programId: item.value,
      score: item.score
    }));
  }

  /**
   * 获取节目排名位置
   */
  async getProgramRank(sessionId: string, programId: string): Promise<number> {
    await this.ensureConnected();
    const rankingKey = `session:${sessionId}:rankings`;
    const rank = await this.client.zRank(rankingKey, programId);
    return rank !== null ? rank + 1 : -1; // Redis排名从0开始，转换为从1开始
  }

  // 用户投票状态管理

  /**
   * 记录用户投票状态
   */
  async setUserVoteStatus(sessionId: string, userId: string, programIds: string[]): Promise<void> {
    await this.ensureConnected();
    const key = `user:${userId}:session:${sessionId}`;
    const voteData = {
      programIds: JSON.stringify(programIds),
      timestamp: Date.now().toString(),
      voted: 'true'
    };
    
    await this.client.hSet(key, voteData);
    // 设置过期时间（7天）
    await this.client.expire(key, 7 * 24 * 60 * 60);
  }

  /**
   * 检查用户是否已投票
   */
  async hasUserVoted(sessionId: string, userId: string): Promise<boolean> {
    await this.ensureConnected();
    const key = `user:${userId}:session:${sessionId}`;
    const voted = await this.client.hGet(key, 'voted');
    return voted === 'true';
  }

  /**
   * 获取用户投票详情
   */
  async getUserVoteDetails(sessionId: string, userId: string): Promise<{programIds: string[], timestamp: number} | null> {
    await this.ensureConnected();
    const key = `user:${userId}:session:${sessionId}`;
    const data = await this.client.hGetAll(key);
    
    if (!data.voted) return null;
    
    return {
      programIds: JSON.parse(data.programIds || '[]'),
      timestamp: parseInt(data.timestamp || '0', 10)
    };
  }

  // 会话统计

  /**
   * 增加活跃用户数
   */
  async incrementActiveUsers(sessionId: string): Promise<number> {
    await this.ensureConnected();
    const key = `session:${sessionId}:active_users`;
    return await this.client.incr(key);
  }

  /**
   * 减少活跃用户数
   */
  async decrementActiveUsers(sessionId: string): Promise<number> {
    await this.ensureConnected();
    const key = `session:${sessionId}:active_users`;
    const count = await this.client.decr(key);
    // 确保不会变成负数
    if (count < 0) {
      await this.client.set(key, '0');
      return 0;
    }
    return count;
  }

  /**
   * 获取活跃用户数
   */
  async getActiveUsers(sessionId: string): Promise<number> {
    await this.ensureConnected();
    const key = `session:${sessionId}:active_users`;
    const count = await this.client.get(key);
    return count ? parseInt(count, 10) : 0;
  }

  /**
   * 设置会话统计信息
   */
  async setSessionStats(sessionId: string, stats: Partial<SessionStats>): Promise<void> {
    await this.ensureConnected();
    const key = `session:${sessionId}:stats`;
    const data: Record<string, string> = {};
    
    if (stats.totalVotes !== undefined) data.totalVotes = stats.totalVotes.toString();
    if (stats.activeUsers !== undefined) data.activeUsers = stats.activeUsers.toString();
    if (stats.lastUpdateTime !== undefined) data.lastUpdateTime = stats.lastUpdateTime.toISOString();
    
    await this.client.hSet(key, data);
  }

  /**
   * 获取会话统计信息
   */
  async getSessionStats(sessionId: string): Promise<Partial<SessionStats>> {
    await this.ensureConnected();
    const key = `session:${sessionId}:stats`;
    const data = await this.client.hGetAll(key);
    
    const stats: Partial<SessionStats> = {};
    if (data.totalVotes) stats.totalVotes = parseInt(data.totalVotes, 10);
    if (data.activeUsers) stats.activeUsers = parseInt(data.activeUsers, 10);
    if (data.lastUpdateTime) stats.lastUpdateTime = new Date(data.lastUpdateTime);
    
    return stats;
  }

  // 数据清理

  /**
   * 清除会话所有数据
   */
  async clearSessionData(sessionId: string): Promise<void> {
    await this.ensureConnected();
    const pattern = `session:${sessionId}:*`;
    const keys = await this.client.keys(pattern);
    
    if (keys.length > 0) {
      await this.client.del(keys);
    }

    const userVotePattern = `user:*:session:${sessionId}`;
    const userVoteKeys = await this.client.keys(userVotePattern);
    if (userVoteKeys.length > 0) {
      await this.client.del(userVoteKeys);
    }
  }

  /**
   * 清除会话缓存（别名方法，用于API兼容）
   */
  async clearSessionCache(sessionId: string): Promise<void> {
    return this.clearSessionData(sessionId);
  }

  /**
   * 清除用户投票数据
   */
  async clearUserVoteData(sessionId: string, userId: string): Promise<void> {
    await this.ensureConnected();
    const key = `user:${userId}:session:${sessionId}`;
    await this.client.del(key);
  }

  // 连接管理

  /**
   * 断开连接
   */
  async disconnect(): Promise<void> {
    if (this.isConnected) {
      await this.client.quit();
      this.isConnected = false;
    }
  }

  /**
   * 检查连接状态
   */
  async ping(): Promise<string> {
    await this.ensureConnected();
    return await this.client.ping();
  }

  /**
   * 清除节目投票数据
   */
  async clearProgramVoteData(sessionId: string, programId: string): Promise<void> {
    await this.ensureConnected();
    
    // 清除投票计数
    const voteKey = `session:${sessionId}:votes:${programId}`;
    await this.client.del(voteKey);
    
    // 从排名中移除
    const rankingKey = `session:${sessionId}:rankings`;
    await this.client.zRem(rankingKey, programId);
  }

  // ==========================================
  // 分布式锁相关方法（用于防止并发竞争）
  // ==========================================

  /**
   * 获取分布式锁
   * @param lockKey 锁的键名
   * @param lockValue 锁的值（用于释放锁时验证）
   * @param ttl 锁的过期时间（毫秒），默认10秒
   * @returns 是否成功获取锁
   */
  async acquireLock(lockKey: string, lockValue: string, ttl: number = 10000): Promise<boolean> {
    await this.ensureConnected();
    try {
      // 使用SET命令的NX和EX选项实现分布式锁
      // NX: 只在键不存在时设置
      // EX: 设置过期时间（秒）
      const result = await this.client.set(lockKey, lockValue, {
        NX: true,
        EX: Math.ceil(ttl / 1000)
      });
      return result === 'OK';
    } catch (error) {
      console.error('获取分布式锁失败:', error);
      return false;
    }
  }

  /**
   * 释放分布式锁
   * @param lockKey 锁的键名
   * @param lockValue 锁的值（用于验证是否是自己持有的锁）
   * @returns 是否成功释放锁
   */
  async releaseLock(lockKey: string, lockValue: string): Promise<boolean> {
    await this.ensureConnected();
    try {
      // 使用Lua脚本确保原子性：只有锁的值匹配时才删除
      const luaScript = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;
      const result = await this.client.eval(luaScript, {
        keys: [lockKey],
        arguments: [lockValue]
      }) as number;
      return result === 1;
    } catch (error) {
      console.error('释放分布式锁失败:', error);
      return false;
    }
  }

  /**
   * 尝试获取锁（带超时）
   * @param lockKey 锁的键名
   * @param lockValue 锁的值
   * @param ttl 锁的过期时间（毫秒）
   * @param timeout 获取锁的超时时间（毫秒），默认5秒
   * @param retryInterval 重试间隔（毫秒），默认100ms
   * @returns 是否成功获取锁
   */
  async tryLock(
    lockKey: string,
    lockValue: string,
    ttl: number = 10000,
    timeout: number = 5000,
    retryInterval: number = 100
  ): Promise<boolean> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      if (await this.acquireLock(lockKey, lockValue, ttl)) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, retryInterval));
    }
    
    return false;
  }
}
