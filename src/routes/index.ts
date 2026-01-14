import { Router } from 'express';
import linksRoutes from './links';
import votingRoutes from './voting';
import pagesRoutes from './pages';
import rankingsRoutes from './rankings';
import adminRoutes from './admin';

const router = Router();

// ===== API（仅提供链接、投票与排名；二维码由外部工具生成）=====
router.use('/api/v1/links', linksRoutes);
router.use('/api/v1/voting', votingRoutes);
router.use('/api/v1/rankings', rankingsRoutes);
router.use('/api/v1/admin', adminRoutes);

// ===== 页面（简易投票页 & 大屏页；后续可替换为独立前端）=====
router.use(pagesRoutes);

// 基础健康检查路由
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API服务正常运行',
    timestamp: new Date()
  });
});

export default router;
