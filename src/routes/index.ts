import { Router } from 'express';

const router = Router();

// 基础健康检查路由
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API服务正常运行',
    timestamp: new Date()
  });
});

export default router;