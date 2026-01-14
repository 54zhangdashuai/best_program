import request from 'supertest';
import { app } from '../../server';

describe('Basic API Tests', () => {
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

  describe('Basic Routes', () => {
    it('should return app info for root route', async () => {
      const response = await request(app)
        .get('/')
        .expect(200)
        .expect('Content-Type', /json/);

      expect(response.body).toHaveProperty('message');
      expect(response.body).toHaveProperty('version');
      expect(response.body).toHaveProperty('status');
    });
  });

  describe('Pages', () => {
    it('should render vote page', async () => {
      const response = await request(app)
        .get('/vote/507f1f77bcf86cd799439011')
        .expect(200)
        .expect('Content-Type', /html/);

      expect(response.text).toContain('投票');
      expect(response.text).toContain('请勾选两个你支持的节目后提交');
    });

    it('should render results page', async () => {
      const response = await request(app)
        .get('/results/507f1f77bcf86cd799439011')
        .expect(200)
        .expect('Content-Type', /html/);

      expect(response.text).toContain('实时排名');
    });

    it('should render admin page', async () => {
      const agent = request.agent(app);
      await agent.post('/api/v1/admin/auth/login').send({ password: '54zds' }).expect(200);

      const response = await agent.get('/admin/507f1f77bcf86cd799439011').expect(200).expect('Content-Type', /html/);

      expect(response.text).toContain('管理后台');
      expect(response.text).toContain('一键清零');
    });

    it('should redirect to login page when not authenticated', async () => {
      const response = await request(app).get('/admin/507f1f77bcf86cd799439011').expect(302);
      expect(response.headers.location).toContain('/admin/login');
    });

    it('should render admin login page', async () => {
      const response = await request(app).get('/admin/login').expect(200).expect('Content-Type', /html/);
      expect(response.text).toContain('管理后台登录');
    });
  });
});
