import { Router, Request, Response, NextFunction } from 'express';
import { param, query, validationResult } from 'express-validator';
import { QRCodeService } from '../services';
import { ErrorResponse } from '../types';

const router = Router();

// 中间件：验证请求参数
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

// 中间件：错误处理
const handleError = (error: any, res: Response): void => {
  console.error('二维码API错误:', error);
  
  const errorResponse: ErrorResponse = {
    success: false,
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.message || '服务器内部错误'
    },
    timestamp: new Date()
  };
  
  const statusCode = error.statusCode || 500;
  res.status(statusCode).json(errorResponse);
};

// 生成投票二维码
router.get('/voting/:sessionId',
  [
    param('sessionId').isMongoId().withMessage('无效的会话ID'),
    query('width').optional().isInt({ min: 100, max: 1000 }).withMessage('宽度必须在100-1000之间'),
    query('format').optional().isIn(['png', 'svg']).withMessage('格式只支持png或svg')
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { sessionId } = req.params;
      const { width, format } = req.query;
      
      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_SESSION_ID',
            message: '缺少会话ID'
          },
          timestamp: new Date()
        });
        return;
      }
      
      const qrCodeService = req.app.get('qrCodeService') as QRCodeService;
      if (!qrCodeService) {
        throw new Error('二维码服务未初始化');
      }

      const options = width ? {
        width: parseInt(width as string)
      } : undefined;

      const result = await qrCodeService.generateVotingQRCode(sessionId, options);
      
      if (!result.success) {
        res.status(500).json({
          success: false,
          error: {
            code: 'QRCODE_GENERATION_FAILED',
            message: result.error || '二维码生成失败'
          },
          timestamp: new Date()
        });
        return;
      }

      // 如果请求格式是图片，直接返回图片
      if (format === 'png') {
        const imageBuffer = Buffer.from(result.data!, 'base64');
        res.set({
          'Content-Type': 'image/png',
          'Content-Length': imageBuffer.length.toString(),
          'Cache-Control': 'public, max-age=86400' // 缓存24小时
        });
        res.send(imageBuffer);
        return;
      }

      // 默认返回JSON格式
      res.json({
        success: true,
        data: {
          qrCode: result.data,
          url: result.url,
          format: 'base64'
        },
        timestamp: new Date()
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

// 生成结果查看二维码
router.get('/results/:sessionId',
  [
    param('sessionId').isMongoId().withMessage('无效的会话ID'),
    query('width').optional().isInt({ min: 100, max: 1000 }).withMessage('宽度必须在100-1000之间'),
    query('format').optional().isIn(['png', 'svg']).withMessage('格式只支持png或svg')
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { sessionId } = req.params;
      const { width, format } = req.query;
      
      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_SESSION_ID',
            message: '缺少会话ID'
          },
          timestamp: new Date()
        });
        return;
      }
      
      const qrCodeService = req.app.get('qrCodeService') as QRCodeService;
      if (!qrCodeService) {
        throw new Error('二维码服务未初始化');
      }

      const options = width ? {
        width: parseInt(width as string)
      } : undefined;

      const result = await qrCodeService.generateResultsQRCode(sessionId, options);
      
      if (!result.success) {
        res.status(500).json({
          success: false,
          error: {
            code: 'QRCODE_GENERATION_FAILED',
            message: result.error || '二维码生成失败'
          },
          timestamp: new Date()
        });
        return;
      }

      // 如果请求格式是图片，直接返回图片
      if (format === 'png') {
        const imageBuffer = Buffer.from(result.data!, 'base64');
        res.set({
          'Content-Type': 'image/png',
          'Content-Length': imageBuffer.length.toString(),
          'Cache-Control': 'public, max-age=86400'
        });
        res.send(imageBuffer);
        return;
      }

      res.json({
        success: true,
        data: {
          qrCode: result.data,
          url: result.url,
          format: 'base64'
        },
        timestamp: new Date()
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

// 生成管理后台二维码
router.get('/admin/:sessionId',
  [
    param('sessionId').isMongoId().withMessage('无效的会话ID'),
    query('width').optional().isInt({ min: 100, max: 1000 }).withMessage('宽度必须在100-1000之间'),
    query('format').optional().isIn(['png', 'svg']).withMessage('格式只支持png或svg')
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { sessionId } = req.params;
      const { width, format } = req.query;
      
      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_SESSION_ID',
            message: '缺少会话ID'
          },
          timestamp: new Date()
        });
        return;
      }
      
      const qrCodeService = req.app.get('qrCodeService') as QRCodeService;
      if (!qrCodeService) {
        throw new Error('二维码服务未初始化');
      }

      const options = width ? {
        width: parseInt(width as string)
      } : undefined;

      const result = await qrCodeService.generateAdminQRCode(sessionId, options);
      
      if (!result.success) {
        res.status(500).json({
          success: false,
          error: {
            code: 'QRCODE_GENERATION_FAILED',
            message: result.error || '二维码生成失败'
          },
          timestamp: new Date()
        });
        return;
      }

      // 如果请求格式是图片，直接返回图片
      if (format === 'png') {
        const imageBuffer = Buffer.from(result.data!, 'base64');
        res.set({
          'Content-Type': 'image/png',
          'Content-Length': imageBuffer.length.toString(),
          'Cache-Control': 'public, max-age=86400'
        });
        res.send(imageBuffer);
        return;
      }

      res.json({
        success: true,
        data: {
          qrCode: result.data,
          url: result.url,
          format: 'base64'
        },
        timestamp: new Date()
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

// 批量生成会话相关二维码
router.get('/session/:sessionId/all',
  [
    param('sessionId').isMongoId().withMessage('无效的会话ID'),
    query('width').optional().isInt({ min: 100, max: 1000 }).withMessage('宽度必须在100-1000之间')
  ],
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { sessionId } = req.params;
      const { width } = req.query;
      
      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_SESSION_ID',
            message: '缺少会话ID'
          },
          timestamp: new Date()
        });
        return;
      }
      
      const qrCodeService = req.app.get('qrCodeService') as QRCodeService;
      if (!qrCodeService) {
        throw new Error('二维码服务未初始化');
      }

      const options = width ? {
        width: parseInt(width as string)
      } : undefined;

      const results = await qrCodeService.generateSessionQRCodes(sessionId, options);
      
      res.json({
        success: true,
        data: {
          voting: {
            qrCode: results.voting.data,
            url: results.voting.url,
            success: results.voting.success
          },
          results: {
            qrCode: results.results.data,
            url: results.results.url,
            success: results.results.success
          },
          admin: {
            qrCode: results.admin.data,
            url: results.admin.url,
            success: results.admin.success
          }
        },
        timestamp: new Date()
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

// 清除会话二维码缓存
router.delete('/session/:sessionId/cache',
  param('sessionId').isMongoId().withMessage('无效的会话ID'),
  validateRequest,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { sessionId } = req.params;
      
      if (!sessionId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_SESSION_ID',
            message: '缺少会话ID'
          },
          timestamp: new Date()
        });
        return;
      }
      
      const qrCodeService = req.app.get('qrCodeService') as QRCodeService;
      if (!qrCodeService) {
        throw new Error('二维码服务未初始化');
      }

      await qrCodeService.clearSessionQRCodeCache(sessionId);
      
      res.json({
        success: true,
        message: '二维码缓存已清除',
        timestamp: new Date()
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

// 获取二维码统计信息
router.get('/stats',
  async (req: Request, res: Response): Promise<void> => {
    try {
      const qrCodeService = req.app.get('qrCodeService') as QRCodeService;
      if (!qrCodeService) {
        throw new Error('二维码服务未初始化');
      }

      const stats = await qrCodeService.getQRCodeStats();
      
      res.json({
        success: true,
        data: stats,
        timestamp: new Date()
      });
    } catch (error) {
      handleError(error, res);
    }
  }
);

export default router;