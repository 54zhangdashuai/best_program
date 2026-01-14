import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let mongoServer: MongoMemoryReplSet;

// 测试前设置
beforeAll(async () => {
  // 如果已经连接，先断开
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  mongoServer = await MongoMemoryReplSet.create({
    replSet: { count: 1 }
  });
  const mongoUri = mongoServer.getUri();
  
  // 连接到测试数据库
  await mongoose.connect(mongoUri);
});

// 每个测试后清理
afterEach(async () => {
  // 清理所有集合
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    const collection = collections[key];
    if (collection) {
      await collection.deleteMany({});
    }
  }
});

// 测试后清理
afterAll(async () => {
  // 关闭数据库连接
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  }
  
  // 停止内存MongoDB实例
  if (mongoServer) {
    await mongoServer.stop();
  }
});

// 设置测试超时
jest.setTimeout(30000);
