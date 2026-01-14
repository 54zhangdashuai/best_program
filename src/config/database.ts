import mongoose from 'mongoose';
import { createClient } from 'redis';
import dotenv from 'dotenv';

dotenv.config();

// MongoDB连接配置（带重连机制）
export const connectMongoDB = async (): Promise<void> => {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/annual-meeting-voting';
  const maxRetries = 5;
  const baseDelay = 1000; // 1秒

  // 配置MongoDB连接选项
  const options = {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    heartbeatFrequencyMS: 10000,
  };

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      await mongoose.connect(mongoUri, options);
      console.log('MongoDB连接成功');
      
      // 监听连接事件
      mongoose.connection.on('error', (err) => {
        console.error('MongoDB连接错误:', err);
      });

      mongoose.connection.on('disconnected', () => {
        console.warn('MongoDB连接断开，尝试重连...');
        reconnectMongoDB();
      });

      return; // 连接成功，退出循环
    } catch (error) {
      console.error(`MongoDB连接失败 (尝试 ${attempt + 1}/${maxRetries}):`, error);
      
      if (attempt < maxRetries - 1) {
        // 指数退避: 1s, 2s, 4s, 8s, 16s
        const delay = baseDelay * Math.pow(2, attempt);
        console.log(`${delay}ms后重试...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        // 最后一次尝试失败，记录错误但不退出（允许应用继续运行，依赖健康检查）
        console.error('MongoDB连接失败，已达到最大重试次数。应用将继续运行，但数据库功能将不可用。');
        throw error;
      }
    }
  }
};

// MongoDB自动重连函数
const reconnectMongoDB = async (): Promise<void> => {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/annual-meeting-voting';
  const maxRetries = 3;
  const baseDelay = 2000;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      if (mongoose.connection.readyState === 0) {
        await mongoose.connect(mongoUri);
        console.log('MongoDB重连成功');
        return;
      }
    } catch (error) {
      console.error(`MongoDB重连失败 (尝试 ${attempt + 1}/${maxRetries}):`, error);
      if (attempt < maxRetries - 1) {
        const delay = baseDelay * Math.pow(2, attempt);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
};

// Redis连接配置（带重连机制）
export const createRedisClient = () => {
  const redisConfig: any = {
    socket: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      reconnectStrategy: (retries: number): number | Error => {
        if (retries > 10) {
          console.error('Redis重连失败，已达到最大重试次数');
          return new Error('Redis重连失败');
        }
        // 指数退避: 50ms, 100ms, 200ms, 400ms...
        return Math.min(retries * 50, 3000);
      }
    }
  };

  // 只有在密码存在时才添加密码配置
  if (process.env.REDIS_PASSWORD) {
    redisConfig.password = process.env.REDIS_PASSWORD;
  }

  const client = createClient(redisConfig);

  client.on('error', (err) => {
    console.error('Redis连接错误:', err);
  });

  client.on('connect', () => {
    console.log('Redis连接成功');
  });

  client.on('reconnecting', () => {
    console.log('Redis正在重连...');
  });

  client.on('ready', () => {
    console.log('Redis已就绪');
  });

  return client;
};

// 数据库健康检查
export const checkDatabaseHealth = async (redisClient: any): Promise<boolean> => {
  try {
    // 检查MongoDB连接
    const mongoState = mongoose.connection.readyState;
    if (mongoState !== 1) {
      console.error('MongoDB连接状态异常:', mongoState);
      return false;
    }

    // 检查Redis连接
    await redisClient.ping();
    
    return true;
  } catch (error) {
    console.error('数据库健康检查失败:', error);
    return false;
  }
};