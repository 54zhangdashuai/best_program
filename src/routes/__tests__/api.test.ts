import request from 'supertest';
import { app } from '../../server';
import mongoose from 'mongoose';
import { VoteRecord } from '../../models/VoteRecord';

describe('API Routes', () => {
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

    it('should reject votes that do not select exactly two programs', async () => {
      const response = await request(app)
        .post('/api/v1/voting/submit')
        .send({
          sessionId: '507f1f77bcf86cd799439011',
          programIds: ['507f1f77bcf86cd799439012']
        })
        .expect(400);

      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toHaveProperty('code', 'VALIDATION_ERROR');
    });
  });

  describe('Admin API', () => {
    it('should reject unauthorized access', async () => {
      const response = await request(app).get('/api/v1/admin/sessions').expect(401);
      expect(response.body).toHaveProperty('success', false);
      expect(response.body.error).toHaveProperty('code', 'UNAUTHORIZED');
    });

    it('should create a new session', async () => {
      const admin = request.agent(app);
      await admin.post('/api/v1/admin/auth/login').send({ password: '54zds' }).expect(200);

      const sessionData = {
        name: '测试投票会话',
        description: '这是一个测试会话',
        config: {
          maxSelectionsPerUser: 2,
          allowRevoting: true,
          isActive: false
        }
      };

      const response = await admin
        .post('/api/v1/admin/sessions')
        .send(sessionData)
        .expect(201);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data).toHaveProperty('name', sessionData.name);
    });

    it('should get all sessions', async () => {
      const admin = request.agent(app);
      await admin.post('/api/v1/admin/auth/login').send({ password: '54zds' }).expect(200);

      const response = await admin
        .get('/api/v1/admin/sessions')
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      expect(response.body.data).toBeInstanceOf(Array);
    });

    it('should support program CRUD', async () => {
      const admin = request.agent(app);
      await admin.post('/api/v1/admin/auth/login').send({ password: '54zds' }).expect(200);

      const sessionRes = await admin
        .post('/api/v1/admin/sessions')
        .send({
          name: '节目CRUD会话',
          config: { maxSelectionsPerUser: 2, allowRevoting: true, isActive: true }
        })
        .expect(201);

      const sessionId = sessionRes.body.data.id as string;

      const programRes = await admin
        .post(`/api/v1/admin/sessions/${sessionId}/programs`)
        .send({ name: '节目A', description: '描述A', performer: '表演者A' })
        .expect(201);

      expect(programRes.body).toHaveProperty('success', true);
      expect(programRes.body.data).toHaveProperty('id');
      expect(programRes.body.data).toHaveProperty('name', '节目A');

      const programId = programRes.body.data.id as string;

      const patchRes = await admin
        .patch(`/api/v1/admin/programs/${programId}`)
        .send({ name: '节目A-改名' })
        .expect(200);

      expect(patchRes.body).toHaveProperty('success', true);
      expect(patchRes.body.data).toHaveProperty('name', '节目A-改名');

      const deleteRes = await admin
        .delete(`/api/v1/admin/programs/${programId}`)
        .expect(200);

      expect(deleteRes.body).toHaveProperty('success', true);
      expect(deleteRes.body.data).toHaveProperty('programId', programId);
    });

    it('should reset session votes by clearing vote records', async () => {
      const admin = request.agent(app);
      await admin.post('/api/v1/admin/auth/login').send({ password: '54zds' }).expect(200);

      const sessionRes = await admin
        .post('/api/v1/admin/sessions')
        .send({
          name: '重置会话',
          config: { maxSelectionsPerUser: 2, allowRevoting: true, isActive: true }
        })
        .expect(201);

      const sessionId = sessionRes.body.data.id as string;

      const p1 = await admin
        .post(`/api/v1/admin/sessions/${sessionId}/programs`)
        .send({ name: '节目1' })
        .expect(201);

      const p2 = await admin
        .post(`/api/v1/admin/sessions/${sessionId}/programs`)
        .send({ name: '节目2' })
        .expect(201);

      const programId1 = p1.body.data.id as string;
      const programId2 = p2.body.data.id as string;

      await VoteRecord.create({
        sessionId: new mongoose.Types.ObjectId(sessionId),
        userId: 'user-1',
        programIds: [new mongoose.Types.ObjectId(programId1), new mongoose.Types.ObjectId(programId2)],
        timestamp: new Date()
      });

      expect(await VoteRecord.countDocuments({ sessionId })).toBe(1);

      const resetRes = await admin
        .post(`/api/v1/admin/sessions/${sessionId}/reset`)
        .expect(200);

      expect(resetRes.body).toHaveProperty('success', true);
      expect(resetRes.body.data).toHaveProperty('sessionId', sessionId);

      expect(await VoteRecord.countDocuments({ sessionId })).toBe(0);
    });
  });
});
