import { Router } from 'express';
import qrcodeRoutes from './qrcode';

const router = Router();

// API版本前缀
router.use('/api/v1/qrcode', qrcodeRoutes);

// 基础健康检查路由
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API服务正常运行',
    timestamp: new Date()
  });
});

export default router;