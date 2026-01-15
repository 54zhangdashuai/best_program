import { Router, Request, Response, NextFunction } from 'express';
import { body, param, validationResult } from 'express-validator';
import mongoose from 'mongoose';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { ProgramService, RankingService, SessionService } from '../services';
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

const isTestEnv = (process.env.NODE_ENV || '').toLowerCase() === 'test';

const adminPassword = process.env.ADMIN_PASSWORD || '54zds';
const adminAuthSecret = process.env.ADMIN_AUTH_SECRET || crypto.createHash('sha256').update(adminPassword).digest('hex');
const adminCookieName = 'am_admin';
const tokenTtlSeconds = 12 * 60 * 60;

const base64UrlEncode = (input: Buffer | string) => {
  const b = Buffer.isBuffer(input) ? input : Buffer.from(input);
  return b
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
};

const base64UrlDecodeToString = (input: string) => {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
};

const signToken = (payload: string) => {
  return base64UrlEncode(crypto.createHmac('sha256', adminAuthSecret).update(payload).digest());
};

const createAuthToken = () => {
  const now = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ v: 1, iat: now, exp: now + tokenTtlSeconds });
  const p = base64UrlEncode(payload);
  const s = signToken(p);
  return `${p}.${s}`;
};

const safeEqual = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
};

const verifyAuthToken = (token: string | undefined) => {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [p, s] = parts;
  if (!p || !s) return false;
  const expected = signToken(p);
  if (!safeEqual(expected, s)) return false;
  try {
    const payloadStr = base64UrlDecodeToString(p);
    const payload = JSON.parse(payloadStr) as { exp?: number };
    if (typeof payload.exp !== 'number') return false;
    if (payload.exp * 1000 <= Date.now()) return false;
    return true;
  } catch {
    return false;
  }
};

const parseCookies = (cookieHeader: string | undefined) => {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) return;
    out[k] = decodeURIComponent(v);
  });
  return out;
};

const requireAdminAuth = (req: Request, res: Response, next: NextFunction) => {
  const cookies = parseCookies(req.headers.cookie as string | undefined);
  const token = cookies[adminCookieName];
  if (verifyAuthToken(token)) {
    next();
    return;
  }
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: '未登录或登录已失效' },
    timestamp: new Date()
  } satisfies ErrorResponse);
};

const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false
});

const loginFailures = new Map<string, { count: number; firstAt: number; lockedUntil?: number }>();

const getClientIp = (req: Request) => {
  const xff = (req.headers['x-forwarded-for'] as string | undefined) || '';
  const ip = xff.split(',')[0]?.trim() || req.ip || (req.connection as any)?.remoteAddress || 'unknown';
  return ip;
};

const createTestRedisService = () => {
  return {
    setSessionStats: async () => {},
    getSessionStats: async () => ({}),
    clearSessionData: async () => {},
    setVoteCount: async () => {},
    getBatchVoteCounts: async (_sessionId: string, programIds: string[]) =>
      Object.fromEntries(programIds.map(id => [id, 0])),
    getVoteCount: async () => 0,
    clearProgramVoteData: async () => {},
    updateRanking: async () => {}
  } as any;
};

const getSessionService = (req: Request): SessionService | null => {
  const sessionService = req.app.get('sessionService') as SessionService | undefined;
  if (sessionService) return sessionService;
  if (!isTestEnv) return null;

  return new SessionService(createTestRedisService());
};

const getProgramService = (req: Request): ProgramService | null => {
  const programService = req.app.get('programService') as ProgramService | undefined;
  if (programService) return programService;
  if (!isTestEnv) return null;
  return new ProgramService(createTestRedisService());
};

const getRankingService = (req: Request): RankingService | null => {
  const rankingService = req.app.get('rankingService') as RankingService | undefined;
  if (rankingService) return rankingService;
  if (!isTestEnv) return null;

  const redisService = createTestRedisService();
  const programService = new ProgramService(redisService);
  return new RankingService(redisService, programService);
};

router.post(
  '/auth/login',
  loginLimiter,
  [body('password').isString().isLength({ min: 1, max: 100 }).withMessage('无效的密码')],
  validateRequest,
  async (req: Request, res: Response) => {
    const { password } = req.body as { password: string };
    const ip = getClientIp(req);
    const now = Date.now();
    const entry = loginFailures.get(ip);
    if (entry?.lockedUntil && entry.lockedUntil > now) {
      res.status(429).json({
        success: false,
        error: { code: 'TOO_MANY_ATTEMPTS', message: '尝试次数过多，请稍后再试' },
        timestamp: new Date()
      } satisfies ErrorResponse);
      return;
    }

    if (!safeEqual(password, adminPassword)) {
      if (!entry || now - entry.firstAt > 10 * 60 * 1000) {
        loginFailures.set(ip, { count: 1, firstAt: now });
      } else {
        const nextCount = entry.count + 1;
        const lockedUntil = nextCount >= 10 ? now + 10 * 60 * 1000 : undefined;
        loginFailures.set(ip, { count: nextCount, firstAt: entry.firstAt, ...(lockedUntil ? { lockedUntil } : {}) });
      }
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_PASSWORD', message: '密码错误' },
        timestamp: new Date()
      } satisfies ErrorResponse);
      return;
    }

    loginFailures.delete(ip);

    const token = createAuthToken();
    const maxAge = tokenTtlSeconds;
    // Fix: Only use Secure cookie if BASE_URL implies HTTPS, or if explicitly configured
    // This allows production deployment on HTTP (e.g. direct IP access) to work
    const baseUrl = (process.env.BASE_URL || '').trim();
    const isHttps = baseUrl.startsWith('https');
    const secure = isHttps ? '; Secure' : '';
    
    res.setHeader(
      'Set-Cookie',
      `${adminCookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
    );
    res.json({ success: true, data: { expiresIn: maxAge }, timestamp: new Date() });
  }
);

router.post('/auth/logout', (req: Request, res: Response) => {
  const baseUrl = (process.env.BASE_URL || '').trim();
  const isHttps = baseUrl.startsWith('https');
  const secure = isHttps ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${adminCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
  res.json({ success: true, timestamp: new Date() });
});

router.get('/auth/me', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie as string | undefined);
  const token = cookies[adminCookieName];
  res.json({ success: true, data: { authenticated: verifyAuthToken(token) }, timestamp: new Date() });
});

router.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/auth/')) {
    next();
    return;
  }
  requireAdminAuth(req, res, next);
});

router.post(
  '/sessions',
  [
    body('name').isString().isLength({ min: 1, max: 100 }).withMessage('无效的会话名称'),
    body('description').optional().isString().isLength({ max: 500 }).withMessage('无效的会话描述'),
    body('config.maxSelectionsPerUser')
      .optional()
      .isInt({ min: 1, max: 10 })
      .withMessage('无效的最大可选数量'),
    body('config.allowRevoting').optional().isBoolean().withMessage('无效的是否允许重新投票'),
    body('config.isActive').optional().isBoolean().withMessage('无效的是否启用'),
    body('config.startTime').optional().isISO8601().withMessage('无效的开始时间'),
    body('config.endTime').optional().isISO8601().withMessage('无效的结束时间')
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const sessionService = getSessionService(req);
      if (!sessionService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '会话服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const { name, description, config } = req.body as {
        name: string;
        description?: string;
        config?: {
          maxSelectionsPerUser?: number;
          allowRevoting?: boolean;
          isActive?: boolean;
          startTime?: string;
          endTime?: string;
        };
      };

      const session = await sessionService.createSession({
        name,
        ...(description !== undefined ? { description } : {}),
        ...(config?.maxSelectionsPerUser !== undefined
          ? { maxSelectionsPerUser: config.maxSelectionsPerUser }
          : {}),
        ...(config?.allowRevoting !== undefined ? { allowRevoting: config.allowRevoting } : {}),
        ...(config?.isActive !== undefined ? { isActive: config.isActive } : {}),
        ...(config?.startTime ? { startTime: new Date(config.startTime) } : {}),
        ...(config?.endTime ? { endTime: new Date(config.endTime) } : {})
      });

      res.status(201).json({
        success: true,
        data: {
          id: session._id.toString(),
          name: session.name,
          description: session.description,
          config: session.config,
          createdAt: session.createdAt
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

router.get('/sessions', async (req: Request, res: Response) => {
  try {
    const sessionService = getSessionService(req);
    if (!sessionService) {
      res.status(503).json({
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: '会话服务未初始化' },
        timestamp: new Date()
      } satisfies ErrorResponse);
      return;
    }

    const sessions = await sessionService.getAllSessions();
    res.json({
      success: true,
      data: sessions.map(s => ({
        id: s._id.toString(),
        name: s.name,
        description: s.description,
        config: s.config,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt
      })),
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
});

router.post(
  '/sessions/:sessionId/programs',
  [
    param('sessionId').isMongoId().withMessage('无效的会话ID'),
    body('name').isString().isLength({ min: 1, max: 100 }).withMessage('无效的节目名称'),
    body('description').optional().isString().isLength({ max: 500 }).withMessage('无效的节目描述'),
    body('performer').optional().isString().isLength({ max: 100 }).withMessage('无效的表演者'),
    body('imageUrl').optional().isURL().withMessage('无效的图片URL'),
    body('order').optional().isInt({ min: 0 }).withMessage('无效的排序值')
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const programService = getProgramService(req);
      if (!programService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '节目服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const { sessionId } = req.params;
      const { name, description, performer, imageUrl, order } = req.body as {
        name: string;
        description?: string;
        performer?: string;
        imageUrl?: string;
        order?: number;
      };

      const program = await programService.createProgram({
        sessionId: new mongoose.Types.ObjectId(sessionId),
        name,
        ...(description !== undefined ? { description } : {}),
        ...(performer !== undefined ? { performer } : {}),
        ...(imageUrl !== undefined ? { imageUrl } : {}),
        ...(order !== undefined ? { order } : {})
      });

      res.status(201).json({
        success: true,
        data: {
          id: program._id.toString(),
          sessionId: program.sessionId.toString(),
          name: program.name,
          description: program.description,
          performer: program.performer,
          imageUrl: program.imageUrl,
          order: program.order,
          createdAt: program.createdAt
        },
        timestamp: new Date()
      });
    } catch (error: any) {
      const message = error?.message || '服务器内部错误';
      const isDuplicate =
        typeof error?.code === 'number' &&
        error.code === 11000 &&
        (error?.keyPattern?.name || error?.keyValue?.name);

      if (isDuplicate) {
        res.status(400).json({
          success: false,
          error: { code: 'DUPLICATE_PROGRAM_NAME', message: '同一会话中不能有重复的节目名称' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const errorResponse: ErrorResponse = {
        success: false,
        error: { code: 'INTERNAL_ERROR', message },
        timestamp: new Date()
      };
      res.status(500).json(errorResponse);
    }
  }
);

router.patch(
  '/programs/:programId',
  [
    param('programId').isMongoId().withMessage('无效的节目ID'),
    body('name').optional().isString().isLength({ min: 1, max: 100 }).withMessage('无效的节目名称'),
    body('description').optional().isString().isLength({ max: 500 }).withMessage('无效的节目描述'),
    body('performer').optional().isString().isLength({ max: 100 }).withMessage('无效的表演者'),
    body('imageUrl').optional().isURL().withMessage('无效的图片URL'),
    body('order').optional().isInt({ min: 0 }).withMessage('无效的排序值')
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const programService = getProgramService(req);
      if (!programService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '节目服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const { programId } = req.params;
      const { name, description, performer, imageUrl, order } = req.body as {
        name?: string;
        description?: string;
        performer?: string;
        imageUrl?: string;
        order?: number;
      };

      if (
        name === undefined &&
        description === undefined &&
        performer === undefined &&
        imageUrl === undefined &&
        order === undefined
      ) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: '至少提供一个需要更新的字段' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const updated = await programService.updateProgram(new mongoose.Types.ObjectId(programId), {
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(performer !== undefined ? { performer } : {}),
        ...(imageUrl !== undefined ? { imageUrl } : {}),
        ...(order !== undefined ? { order } : {})
      });

      if (!updated) {
        res.status(404).json({
          success: false,
          error: { code: 'PROGRAM_NOT_FOUND', message: '节目不存在' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      res.json({
        success: true,
        data: {
          id: updated._id.toString(),
          sessionId: updated.sessionId.toString(),
          name: updated.name,
          description: updated.description,
          performer: updated.performer,
          imageUrl: updated.imageUrl,
          order: updated.order
        },
        timestamp: new Date()
      });
    } catch (error: any) {
      const message = error?.message || '服务器内部错误';
      const isDuplicate =
        typeof error?.code === 'number' &&
        error.code === 11000 &&
        (error?.keyPattern?.name || error?.keyValue?.name);

      if (isDuplicate) {
        res.status(400).json({
          success: false,
          error: { code: 'DUPLICATE_PROGRAM_NAME', message: '同一会话中不能有重复的节目名称' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const errorResponse: ErrorResponse = {
        success: false,
        error: { code: 'INTERNAL_ERROR', message },
        timestamp: new Date()
      };
      res.status(500).json(errorResponse);
    }
  }
);

router.delete(
  '/programs/:programId',
  [param('programId').isMongoId().withMessage('无效的节目ID')],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const programService = getProgramService(req);
      if (!programService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '节目服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const { programId } = req.params;
      const ok = await programService.deleteProgram(new mongoose.Types.ObjectId(programId));
      if (!ok) {
        res.status(404).json({
          success: false,
          error: { code: 'PROGRAM_NOT_FOUND', message: '节目不存在' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      res.json({ success: true, data: { programId }, timestamp: new Date() });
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

router.get(
  '/sessions/:sessionId/stats',
  [param('sessionId').isMongoId().withMessage('无效的会话ID')],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const sessionService = getSessionService(req);
      const rankingService = getRankingService(req);
      const programService = getProgramService(req);

      if (!sessionService || !rankingService || !programService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '统计服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const sessionId = req.params.sessionId as string;
      const [sessionStats, rankings, programs] = await Promise.all([
        sessionService.getSessionStatistics(sessionId),
        rankingService.getCurrentRankings(new mongoose.Types.ObjectId(sessionId)),
        programService.getSessionPrograms(new mongoose.Types.ObjectId(sessionId))
      ]);

      if (!sessionStats) {
        res.status(404).json({
          success: false,
          error: { code: 'SESSION_NOT_FOUND', message: '投票会话不存在' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      res.json({
        success: true,
        data: {
          sessionId,
          stats: sessionStats,
          rankings: rankings.map(r => ({
            programId: r.programId.toString(),
            name: r.name,
            voteCount: r.voteCount,
            rank: r.rank,
            ...(r.performer ? { performer: r.performer } : {}),
            ...(programs.find(p => p._id.toString() === r.programId.toString())?.description
              ? { description: programs.find(p => p._id.toString() === r.programId.toString())?.description }
              : {})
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

router.post(
  '/sessions/:sessionId/reset',
  [param('sessionId').isMongoId().withMessage('无效的会话ID')],
  validateRequest,
  async (req: Request, res: Response) => {
    try {
      const sessionService = getSessionService(req);
      if (!sessionService) {
        res.status(503).json({
          success: false,
          error: { code: 'SERVICE_UNAVAILABLE', message: '会话服务未初始化' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      const sessionId = req.params.sessionId as string;
      const ok = await sessionService.resetSessionData(sessionId);
      if (!ok) {
        res.status(404).json({
          success: false,
          error: { code: 'SESSION_NOT_FOUND', message: '投票会话不存在或重置失败' },
          timestamp: new Date()
        } satisfies ErrorResponse);
        return;
      }

      res.json({ success: true, data: { sessionId }, timestamp: new Date() });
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
