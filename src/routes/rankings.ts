import { Router, Request, Response, NextFunction } from 'express';
import { param, validationResult } from 'express-validator';
import mongoose from 'mongoose';
import { RankingService } from '../services';
import { ErrorResponse } from '../types';

const router = Router();

const validateRequest = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorResponse: ErrorResponse = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: '请求参数验证失败',
        details: errors.array()
      },
      timestamp: new Date()
    };
    res.status(400).json(errorResponse);
    return;
  }
  next();
};

/**
 * 获取会话当前排名（JSON）
 */
router.get(
  '/:sessionId',
  [param('sessionId').isMongoId().withMessage('无效的会话ID')],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { sessionId } = req.params;
      const rankingService = req.app.get('rankingService') as RankingService | undefined;
      if (!rankingService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '排名服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const rankings = await rankingService.getCurrentRankings(new mongoose.Types.ObjectId(sessionId));
      res.json({ success: true, data: { sessionId, rankings }, timestamp: new Date() });
    } catch (error: any) {
      const errorResponse: ErrorResponse = {
        success: false,
        error: { code: 'INTERNAL_ERROR', message: error?.message || '服务器内部错误' },
        timestamp: new Date()
      };
      res.status(500).json(errorResponse);
    }
  }
);

export default router;


