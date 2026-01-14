import { Router, Request, Response, NextFunction } from 'express';
import { body, param, validationResult } from 'express-validator';
import crypto from 'crypto';
import mongoose from 'mongoose';

import { VotingService, ProgramService } from '../services';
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

const inferIp = (req: Request): string => {
  const xff = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
  return xff || req.ip || (req.connection as any)?.remoteAddress || 'unknown';
};

const generateUserId = (ipAddress: string, userAgent: string): string => {
  const data = `${ipAddress}-${userAgent}`;
  return crypto.createHash('sha256').update(data).digest('hex').substring(0, 16);
};

/**
 * 获取会话节目列表（投票页用）
 */
router.get(
  '/sessions/:sessionId/programs',
  [param('sessionId').isMongoId().withMessage('无效的会话ID')],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const { sessionId } = req.params;
      const programService = req.app.get('programService') as ProgramService | undefined;
      if (!programService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '节目服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const programs = await programService.ensureRandomPrograms(new mongoose.Types.ObjectId(sessionId), 10);
      res.json({
        success: true,
        data: {
          sessionId,
          programs: programs.map(p => ({
            id: p._id.toString(),
            name: p.name,
            performer: p.performer,
            description: p.description,
            order: p.order
          }))
        },
        timestamp: new Date()
      });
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

/**
 * 提交投票（给简易投票页与未来前端使用）
 * POST /api/v1/voting/submit
 */
router.post(
  '/submit',
  [
    body('sessionId').isMongoId().withMessage('无效的会话ID'),
    body('programIds').isArray({ min: 2, max: 2 }).withMessage('本次必须选择两个节目'),
    body('programIds.*').isMongoId().withMessage('无效的节目ID'),
    body('userId').optional().isString().isLength({ min: 1, max: 100 }).withMessage('无效的userId')
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const votingService = req.app.get('votingService') as VotingService | undefined;
      if (!votingService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '投票服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const { sessionId, programIds, userId } = req.body as {
        sessionId: string;
        programIds: string[];
        userId?: string;
      };

      const ipAddress = inferIp(req);
      const userAgent = (req.headers['user-agent'] as string | undefined) || 'unknown';
      const finalUserId = userId || generateUserId(ipAddress, userAgent);

      const result = await votingService.submitVote(
        new mongoose.Types.ObjectId(sessionId),
        finalUserId,
        programIds.map(id => new mongoose.Types.ObjectId(id)),
        { ipAddress, userAgent }
      );

      // 业务失败也返回200，前端按success判断
      res.status(result.success ? 200 : 400).json({
        ...result,
        timestamp: new Date()
      });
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


