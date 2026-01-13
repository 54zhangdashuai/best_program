import request from 'supertest';
import { app, startServer } from '../../server';
import { connectMongoDB } from '../../config/database';
import mongoose from 'mongoose';

describe('API Routes', () => {
  beforeAll(async () => {
    // 连接测试数据库
    if (mongoose.connection.readyState === 0) {
      await connectMongoDB();
    }
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  describe('Health Check', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect('Content-Type', /json/);

      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('services');
    });
  });

  describe('Basic API Structure', () => {
    it('should return 404 for non-existent routes', async () => {
      await request(app)
        .get('/api/v1/nonexistent')
        .expect(404);
    });

    it('should handle validation errors properly', async () => {
      const response = await request(app)
        .post('/api/v1/voting/submit')
        .send({
          sessionId: 'invalid-id',
          programIds: [],
          userId: ''
        })
        .expect(400);

      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toHaveProperty('code', 'VALIDATION_ERROR');
    });
  });

  describe('Admin API', () => {
    it('should create a new session', async () => {
      const sessionData = {
        name: '测试投票会话',
        description: '这是一个测试会话',
        config: {
          maxSelectionsPerUser: 2,
          allowRevoting: true,
          isActive: false
        }
      };

      const response = await request(app)
        .post('/api/v1/admin/sessions')
        .send(sessionData)
        .expect(201);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data).toHaveProperty('name', sessionData.name);
    });

    it('should get all sessions', async () => {
      const response = await request(app)
        .get('/api/v1/admin/sessions')
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body.data).toBeInstanceOf(Array);
    });
  });
});