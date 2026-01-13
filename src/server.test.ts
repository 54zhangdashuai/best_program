import request from 'supertest';
import { app } from './server';

describe('服务器基础功能', () => {
  test('应该返回API信息', async () => {
    const response = await request(app)
      .get('/')
      .expect(200);

    expect(response.body).toEqual({
      message: '年会投票系统API',
      version: '1.0.0',
      status: 'running'
    });
  });

  test('应该提供健康检查端点', async () => {
    const response = await request(app)
      .get('/health');

    expect(response.body).toHaveProperty('status');
    expect(response.body).toHaveProperty('timestamp');
    expect(response.body).toHaveProperty('services');
    
    // 在测试环境中，由于没有Redis连接，状态应该是unhealthy
    expect(response.status).toBe(503);
    expect(response.body.status).toBe('unhealthy');
  });
});