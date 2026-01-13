import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

import { connectMongoDB, createRedisClient, checkDatabaseHealth } from './config/database';
import { ClientToServerEvents, ServerToClientEvents } from './types';
import { 
  createRedisService, 
  SessionService, 
  ProgramService, 
  VotingService, 
  RankingService, 
  SocketService,
  QRCodeService 
} from './services';
import apiRoutes from './routes';

// 加载环境变量
dotenv.config();

const app = express();
const server = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

// 中间件配置
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:3000"
}));
app.use(express.json());

// 限流配置
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 100, // 每个IP最多100个请求
  message: '请求过于频繁，请稍后再试'
});
app.use(limiter);

// 投票API专用限流（更严格）
const votingLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1分钟
  max: 10, // 每个IP每分钟最多10次投票请求
  message: '投票请求过于频繁，请稍后再试'
});

// 创建服务实例
let redisClient: any = null;
let redisService: any = null;
let sessionService: SessionService | null = null;
let programService: ProgramService | null = null;
let votingService: VotingService | null = null;
let rankingService: RankingService | null = null;
let socketService: SocketService | null = null;
let qrCodeService: QRCodeService | null = null;

// 中间件：注入服务实例到请求对象
const injectServices = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  req.app.set('redisService', redisService);
  req.app.set('sessionService', sessionService);
  req.app.set('programService', programService);
  req.app.set('votingService', votingService);
  req.app.set('rankingService', rankingService);
  req.app.set('socketService', socketService);
  req.app.set('qrCodeService', qrCodeService);
  next();
};

// 基础路由
app.get('/', (req, res) => {
  res.json({ 
    message: '年会投票系统API',
    version: '1.0.0',
    status: 'running'
  });
});

// 健康检查端点
app.get('/health', async (req, res) => {
  if (!redisClient) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      services: {
        mongodb: false,
        redis: false,
        websocket: false
      }
    });
    return;
  }

  const isHealthy = await checkDatabaseHealth(redisClient);
  const connectionStats = socketService?.getConnectionStats() || { totalConnections: 0, sessionConnections: [] };
  
  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'unhealthy',
    timestamp: new Date().toISOString(),
    services: {
      mongodb: isHealthy,
      redis: isHealthy,
      websocket: true
    },
    connections: connectionStats
  });
});

// 注入服务实例中间件
app.use(injectServices);

// API路由
app.use('/api/v1/voting/submit', votingLimiter); // 对投票提交应用更严格的限流
app.use(apiRoutes);

// 启动服务器函数
const startServer = async () => {
  try {
    // 连接数据库
    await connectMongoDB();
    redisClient = createRedisClient();
    await redisClient.connect();

    // 创建服务实例
    redisService = createRedisService();
    sessionService = new SessionService(redisService);
    programService = new ProgramService(redisService);
    votingService = new VotingService(redisService);
    rankingService = new RankingService(redisService, programService);
    socketService = new SocketService(io, redisService, rankingService, sessionService);
    qrCodeService = new QRCodeService(redisService);

    console.log('所有服务已初始化');

    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
      console.log(`服务器运行在端口 ${PORT}`);
      console.log(`环境: ${process.env.NODE_ENV || 'development'}`);
      console.log('WebSocket服务已启动');
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
};

// 优雅关闭
process.on('SIGTERM', async () => {
  console.log('收到SIGTERM信号，正在关闭服务器...');
  
  // 断开所有WebSocket连接
  if (socketService) {
    console.log('正在断开WebSocket连接...');
    // 这里可以添加更优雅的断开逻辑
  }
  
  if (redisClient) {
    await redisClient.quit();
  }
  await mongoose.connection.close();
  server.close(() => {
    console.log('服务器已关闭');
    process.exit(0);
  });
});

// 只有在直接运行此文件时才启动服务器
if (require.main === module) {
  startServer();
}

export { 
  app, 
  io, 
  redisClient, 
  startServer,
  sessionService,
  programService,
  votingService,
  rankingService,
  socketService,
  qrCodeService
};