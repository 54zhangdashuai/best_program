import { Router, Request, Response, NextFunction } from 'express';
import { param, validationResult } from 'express-validator';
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
 * 获取“投票入口链接”和“结果大屏链接”
 * 由外部工具根据链接生成二维码即可。
 */
router.get(
  '/:sessionId',
  [param('sessionId').isMongoId().withMessage('无效的会话ID')],
  validateRequest,
  (req: Request, res: Response) => {
    const { sessionId } = req.params;
    const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

    res.json({
      success: true,
      data: {
        sessionId,
        votingUrl: `${baseUrl}/vote/${sessionId}`,
        resultsUrl: `${baseUrl}/results/${sessionId}`
      },
      timestamp: new Date()
    });
  }
);

export default router;


