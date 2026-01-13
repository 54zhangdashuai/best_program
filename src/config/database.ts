import mongoose from 'mongoose';
import { createClient } from 'redis';
import dotenv from 'dotenv';

dotenv.config();

// MongoDB连接配置
export const connectMongoDB = async (): Promise<void> => {
  try {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/annual-meeting-voting';
    await mongoose.connect(mongoUri);
    console.log('MongoDB连接成功');
  } catch (error) {
    console.error('MongoDB连接失败:', error);
    process.exit(1);
  }
};

// Redis连接配置
export const createRedisClient = () => {
  const redisConfig: any = {
    socket: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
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