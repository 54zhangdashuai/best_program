import { Server, Socket } from 'socket.io';
import mongoose from 'mongoose';
import { RedisService } from './RedisService';
import { RankingService } from './RankingService';
import { SessionService } from './SessionService';
import { 
  ClientToServerEvents, 
  ServerToClientEvents, 
  VoteSubmission, 
  VoteResult,
  ErrorResponse 
} from '../types';

export class SocketService {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private redisService: RedisService;
  private rankingService: RankingService;
  private sessionService: SessionService;
  private connectedUsers: Map<string, { socketId: string; sessionId?: string; userId?: string }> = new Map();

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
      
      // 记录连接
      this.connectedUsers.set(socket.id, { socketId: socket.id });

      // 加入会话房间
      socket.on('joinSession', async (sessionId: string) => {
        try {
          if (!mongoose.Types.ObjectId.isValid(sessionId)) {
            socket.emit('error', {
              success: false,
              error: {
                code: 'INVALID_SESSION_ID',
                message: '无效的会话ID'
              },
              timestamp: new Date()
            });
            return;
          }

          // 验证会话是否存在
          const session = await this.sessionService.getSession(sessionId);
          if (!session) {
            socket.emit('error', {
              success: false,
              error: {
                code: 'SESSION_NOT_FOUND',
                message: '投票会话不存在'
              },
              timestamp: new Date()
            });
            return;
          }

          // 加入房间
          socket.join(`session:${sessionId}`);
          
          // 更新用户信息
          const userInfo = this.connectedUsers.get(socket.id);
          if (userInfo) {
            userInfo.sessionId = sessionId;
            this.connectedUsers.set(socket.id, userInfo);
          }

          console.log(`用户 ${socket.id} 加入会话 ${sessionId}`);

          // 发送当前排名
          const rankings = await this.rankingService.getCurrentRankings(new mongoose.Types.ObjectId(sessionId));
          socket.emit('rankingsUpdate', rankings);

          // 发送会话统计
          const stats = await this.rankingService.getSessionStats(new mongoose.Types.ObjectId(sessionId));
          socket.emit('sessionStats', stats);

        } catch (error) {
          console.error('加入会话失败:', error);
          socket.emit('error', {
            success: false,
            error: {
              code: 'JOIN_SESSION_ERROR',
              message: '加入会话失败'
            },
            timestamp: new Date()
          });
        }
      });

      // 请求排名更新
      socket.on('requestRankings', async (sessionId: string) => {
        try {
          if (!mongoose.Types.ObjectId.isValid(sessionId)) {
            return;
          }

          const rankings = await this.rankingService.getCurrentRankings(new mongoose.Types.ObjectId(sessionId));
          socket.emit('rankingsUpdate', rankings);
        } catch (error) {
          console.error('获取排名失败:', error);
        }
      });

      // 处理断开连接
      socket.on('disconnect', () => {
        console.log(`用户断开连接: ${socket.id}`);
        this.connectedUsers.delete(socket.id);
      });
    });
  }

  /**
   * 广播排名更新到指定会话
   */
  async broadcastRankingsUpdate(sessionId: string): Promise<void> {
    try {
      if (!mongoose.Types.ObjectId.isValid(sessionId)) {
        return;
      }

      const rankings = await this.rankingService.getCurrentRankings(new mongoose.Types.ObjectId(sessionId));
      const stats = await this.rankingService.getSessionStats(new mongoose.Types.ObjectId(sessionId));
      
      // 广播到会话房间
      this.io.to(`session:${sessionId}`).emit('rankingsUpdate', rankings);
      this.io.to(`session:${sessionId}`).emit('sessionStats', stats);
      
      console.log(`广播排名更新到会话 ${sessionId}, 共 ${rankings.length} 个节目`);
    } catch (error) {
      console.error('广播排名更新失败:', error);
    }
  }

  /**
   * 发送投票确认
   */
  async sendVoteConfirmation(sessionId: string, userId: string, result: VoteResult): Promise<void> {
    try {
      // 找到用户的socket连接
      const userSocket = Array.from(this.connectedUsers.entries())
        .find(([_, userInfo]) => userInfo.sessionId === sessionId && userInfo.userId === userId);

      if (userSocket) {
        const [socketId] = userSocket;
        const socket = this.io.sockets.sockets.get(socketId);
        if (socket) {
          socket.emit('voteConfirmation', result);
        }
      }

      // 如果投票成功，广播排名更新
      if (result.success) {
        await this.broadcastRankingsUpdate(sessionId);
      }
    } catch (error) {
      console.error('发送投票确认失败:', error);
    }
  }

  /**
   * 广播会话状态更新
   */
  async broadcastSessionUpdate(sessionId: string, message: string): Promise<void> {
    try {
      this.io.to(`session:${sessionId}`).emit('sessionStats', {
        totalVotes: 0,
        activeUsers: this.getSessionUserCount(sessionId),
        lastUpdateTime: new Date(),
        rankings: []
      });
      
      console.log(`广播会话更新到 ${sessionId}: ${message}`);
    } catch (error) {
      console.error('广播会话更新失败:', error);
    }
  }

  /**
   * 获取连接统计信息
   */
  getConnectionStats(): {
    totalConnections: number;
    sessionConnections: Array<{ sessionId: string; userCount: number }>;
  } {
    const sessionCounts = new Map<string, number>();
    
    for (const userInfo of this.connectedUsers.values()) {
      if (userInfo.sessionId) {
        const count = sessionCounts.get(userInfo.sessionId) || 0;
        sessionCounts.set(userInfo.sessionId, count + 1);
      }
    }

    const sessionConnections = Array.from(sessionCounts.entries()).map(([sessionId, userCount]) => ({
      sessionId,
      userCount
    }));

    return {
      totalConnections: this.connectedUsers.size,
      sessionConnections
    };
  }

  /**
   * 获取指定会话的用户数量
   */
  private getSessionUserCount(sessionId: string): number {
    return Array.from(this.connectedUsers.values())
      .filter(userInfo => userInfo.sessionId === sessionId).length;
  }

  /**
   * 断开所有连接
   */
  async disconnectAll(): Promise<void> {
    this.io.disconnectSockets();
    this.connectedUsers.clear();
    console.log('所有Socket连接已断开');
  }

  /**
   * 向特定会话发送错误消息
   */
  async sendErrorToSession(sessionId: string, error: ErrorResponse): Promise<void> {
    this.io.to(`session:${sessionId}`).emit('error', error);
  }

  /**
   * 定期清理断开的连接
   */
  startConnectionCleanup(): void {
    setInterval(() => {
      const activeSocketIds = new Set(this.io.sockets.sockets.keys());
      
      for (const [socketId] of this.connectedUsers) {
        if (!activeSocketIds.has(socketId)) {
          this.connectedUsers.delete(socketId);
        }
      }
    }, 30000); // 每30秒清理一次
  }
}