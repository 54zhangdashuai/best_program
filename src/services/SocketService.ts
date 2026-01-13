import { Server, Socket } from 'socket.io';
import { RedisService } from './RedisService';
import { RankingService } from './RankingService';
import { SessionService } from './SessionService';
import { ClientToServerEvents, ServerToClientEvents, ProgramRanking, SessionStats } from '../types';

export class SocketService {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private redisService: RedisService;
  private rankingService: RankingService;
  private sessionService: SessionService;
  private connectedUsers: Map<string, Set<string>> = new Map(); // sessionId -> Set<socketId>

  constructor(
    io: Server<ClientToServerEvents, ServerToClientEvents>,
    redisService: RedisService,
    rankingService: RankingService,
    sessionService: SessionService
  ) {
    this.io = io;
    this.redisService = redisService;
    this.rankingService = rankingService;
    this.sessionService = sessionService;
    
    this.setupEventHandlers();
  }

  /**
   * 设置Socket.IO事件处理器
   */
  private setupEventHandlers(): void {
    this.io.on('connection', (socket: Socket) => {
      console.log(`用户连接: ${socket.id}`);

      // 加入会话房间
      socket.on('joinSession', async (sessionId: string) => {
        await this.handleJoinSession(socket, sessionId);
      });

      // 请求排名数据
      socket.on('requestRankings', async (sessionId: string) => {
        await this.handleRequestRankings(socket, sessionId);
      });

      // 处理投票提交（这里只是通知，实际投票逻辑在HTTP API中）
      socket.on('submitVote', async (voteData) => {
        await this.handleVoteSubmission(socket, voteData);
      });

      // 用户断开连接
      socket.on('disconnect', () => {
        this.handleDisconnect(socket);
      });

      // 错误处理
      socket.on('error', (error) => {
        console.error(`Socket错误 ${socket.id}:`, error);
        socket.emit('error', {
          success: false,
          error: {
            code: 'SOCKET_ERROR',
            message: '连接出现错误'
          },
          timestamp: new Date()
        });
      });
    });
  }

  /**
   * 处理用户加入会话
   */
  private async handleJoinSession(socket: Socket, sessionId: string): Promise<void> {
    try {
      // 验证会话是否存在且活跃
      const isActive = await this.sessionService.isSessionActive(sessionId);
      if (!isActive) {
        socket.emit('error', {
          success: false,
          error: {
            code: 'SESSION_INACTIVE',
            message: '投票会话不存在或已关闭'
          },
          timestamp: new Date()
        });
        return;
      }

      // 加入Socket.IO房间
      socket.join(sessionId);
      console.log(`用户 ${socket.id} 加入会话 ${sessionId}`);

      // 记录连接的用户
      if (!this.connectedUsers.has(sessionId)) {
        this.connectedUsers.set(sessionId, new Set());
      }
      this.connectedUsers.get(sessionId)!.add(socket.id);

      // 更新活跃用户数
      const activeUsers = this.connectedUsers.get(sessionId)!.size;
      await this.redisService.setSessionStats(sessionId, {
        activeUsers,
        lastUpdateTime: new Date()
      });

      // 发送当前排名数据
      const rankings = await this.rankingService.getRealTimeRankings(sessionId);
      socket.emit('rankingsUpdate', rankings);

      // 发送会话统计
      const stats = await this.getSessionStats(sessionId);
      socket.emit('sessionStats', stats);

      // 通知其他用户有新用户加入
      socket.to(sessionId).emit('sessionStats', stats);

    } catch (error) {
      console.error('处理加入会话失败:', error);
      socket.emit('error', {
        success: false,
        error: {
          code: 'JOIN_SESSION_ERROR',
          message: '加入会话失败'
        },
        timestamp: new Date()
      });
    }
  }

  /**
   * 处理排名数据请求
   */
  private async handleRequestRankings(socket: Socket, sessionId: string): Promise<void> {
    try {
      const rankings = await this.rankingService.getRealTimeRankings(sessionId);
      socket.emit('rankingsUpdate', rankings);
    } catch (error) {
      console.error('获取排名数据失败:', error);
      socket.emit('error', {
        success: false,
        error: {
          code: 'RANKINGS_ERROR',
          message: '获取排名数据失败'
        },
        timestamp: new Date()
      });
    }
  }

  /**
   * 处理投票提交通知
   */
  private async handleVoteSubmission(socket: Socket, voteData: any): Promise<void> {
    try {
      // 这里只是处理WebSocket通知，实际投票逻辑应该通过HTTP API
      // 发送确认消息
      socket.emit('voteConfirmation', {
        success: true,
        message: '投票已接收，正在处理...'
      });

      // 注意：实际的投票处理应该在HTTP API中完成
      // 这里只是WebSocket的事件处理示例
    } catch (error) {
      console.error('处理投票提交失败:', error);
      socket.emit('voteConfirmation', {
        success: false,
        message: '投票处理失败'
      });
    }
  }

  /**
   * 处理用户断开连接
   */
  private handleDisconnect(socket: Socket): void {
    console.log(`用户断开连接: ${socket.id}`);

    // 从所有会话中移除该用户
    for (const [sessionId, users] of this.connectedUsers.entries()) {
      if (users.has(socket.id)) {
        users.delete(socket.id);
        
        // 更新活跃用户数
        this.redisService.setSessionStats(sessionId, {
          activeUsers: users.size,
          lastUpdateTime: new Date()
        }).then(() => {
          // 通知其他用户
          this.getSessionStats(sessionId).then(stats => {
            socket.to(sessionId).emit('sessionStats', stats);
          });
        }).catch(error => {
          console.error('更新用户统计失败:', error);
        });

        // 如果会话没有用户了，清理记录
        if (users.size === 0) {
          this.connectedUsers.delete(sessionId);
        }
        break;
      }
    }
  }

  /**
   * 广播排名更新到会话中的所有用户
   */
  async broadcastRankingsUpdate(sessionId: string): Promise<void> {
    try {
      const rankings = await this.rankingService.getRealTimeRankings(sessionId);
      this.io.to(sessionId).emit('rankingsUpdate', rankings);
      
      // 同时更新会话统计
      const stats = await this.getSessionStats(sessionId);
      this.io.to(sessionId).emit('sessionStats', stats);
      
      console.log(`广播排名更新到会话 ${sessionId}, ${rankings.length} 个节目`);
    } catch (error) {
      console.error('广播排名更新失败:', error);
    }
  }

  /**
   * 广播投票确认消息
   */
  async broadcastVoteConfirmation(sessionId: string, userId: string, success: boolean, message: string): Promise<void> {
    try {
      // 这里可以根据需要决定是否广播给所有用户还是只给特定用户
      this.io.to(sessionId).emit('voteConfirmation', {
        success,
        message,
        data: { userId }
      });
    } catch (error) {
      console.error('广播投票确认失败:', error);
    }
  }

  /**
   * 广播会话状态变更
   */
  async broadcastSessionStatusChange(sessionId: string, isActive: boolean): Promise<void> {
    try {
      const message = isActive ? '投票已开始' : '投票已结束';
      
      this.io.to(sessionId).emit('sessionStats', {
        totalVotes: 0,
        activeUsers: this.connectedUsers.get(sessionId)?.size || 0,
        lastUpdateTime: new Date(),
        rankings: [],
        isActive
      });

      // 发送状态变更通知
      this.io.to(sessionId).emit('voteConfirmation', {
        success: true,
        message
      });
      
      console.log(`广播会话状态变更: ${sessionId} - ${message}`);
    } catch (error) {
      console.error('广播会话状态变更失败:', error);
    }
  }

  /**
   * 获取会话统计信息
   */
  private async getSessionStats(sessionId: string): Promise<SessionStats> {
    try {
      const [redisStats, rankings] = await Promise.all([
        this.redisService.getSessionStats(sessionId),
        this.rankingService.getRealTimeRankings(sessionId, 5) // 只获取前5名
      ]);

      return {
        totalVotes: redisStats.totalVotes || 0,
        activeUsers: this.connectedUsers.get(sessionId)?.size || 0,
        lastUpdateTime: redisStats.lastUpdateTime || new Date(),
        rankings
      };
    } catch (error) {
      console.error('获取会话统计失败:', error);
      return {
        totalVotes: 0,
        activeUsers: 0,
        lastUpdateTime: new Date(),
        rankings: []
      };
    }
  }

  /**
   * 获取连接统计
   */
  getConnectionStats(): {
    totalConnections: number;
    sessionConnections: Array<{ sessionId: string; userCount: number }>;
  } {
    const totalConnections = Array.from(this.connectedUsers.values())
      .reduce((sum, users) => sum + users.size, 0);

    const sessionConnections = Array.from(this.connectedUsers.entries())
      .map(([sessionId, users]) => ({
        sessionId,
        userCount: users.size
      }));

    return {
      totalConnections,
      sessionConnections
    };
  }

  /**
   * 强制断开会话中的所有连接
   */
  async disconnectSession(sessionId: string): Promise<void> {
    try {
      // 通知所有用户会话已关闭
      this.io.to(sessionId).emit('error', {
        success: false,
        error: {
          code: 'SESSION_CLOSED',
          message: '会话已关闭'
        },
        timestamp: new Date()
      });

      // 断开所有连接
      const sockets = await this.io.in(sessionId).fetchSockets();
      for (const socket of sockets) {
        socket.leave(sessionId);
        socket.disconnect(true);
      }

      // 清理连接记录
      this.connectedUsers.delete(sessionId);
      
      console.log(`已断开会话 ${sessionId} 中的所有连接`);
    } catch (error) {
      console.error('断开会话连接失败:', error);
    }
  }

  /**
   * 发送系统通知到指定会话
   */
  async sendSystemNotification(sessionId: string, message: string): Promise<void> {
    try {
      this.io.to(sessionId).emit('voteConfirmation', {
        success: true,
        message,
        data: { type: 'system_notification' }
      });
    } catch (error) {
      console.error('发送系统通知失败:', error);
    }
  }
}