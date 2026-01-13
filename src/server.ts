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

// 创建Redis客户端（但不立即连接）
let redisClient: any = null;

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
        redis: false
      }
    });
    return;
  }

  const isHealthy = await checkDatabaseHealth(redisClient);
  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'unhealthy',
    timestamp: new Date().toISOString(),
    services: {
      mongodb: isHealthy,
      redis: isHealthy
    }
  });
});

// Socket.IO连接处理
io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);

  socket.on('joinSession', (sessionId: string) => {
    socket.join(sessionId);
    console.log(`用户 ${socket.id} 加入会话 ${sessionId}`);
  });

  socket.on('disconnect', () => {
    console.log('用户断开连接:', socket.id);
  });
});

// 启动服务器函数
const startServer = async () => {
  try {
    // 连接数据库
    await connectMongoDB();
    redisClient = createRedisClient();
    await redisClient.connect();

    const PORT = process.env.PORT || 3000;
    server.listen(PORT, () => {
      console.log(`服务器运行在端口 ${PORT}`);
      console.log(`环境: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (error) {
    console.error('服务器启动失败:', error);
    process.exit(1);
  }
};

// 优雅关闭
process.on('SIGTERM', async () => {
  console.log('收到SIGTERM信号，正在关闭服务器...');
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

export { app, io, redisClient, startServer };