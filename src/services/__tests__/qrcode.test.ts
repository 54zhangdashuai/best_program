import { QRCodeService } from '../QRCodeService';
import { RedisService } from '../RedisService';

// Mock QRCode library
jest.mock('qrcode', () => ({
  toDataURL: jest.fn()
}));

import QRCode from 'qrcode';

// Mock Redis client
const mockRedisClient = {
  connect: jest.fn(),
  get: jest.fn(),
  setEx: jest.fn(),
  del: jest.fn(),
  keys: jest.fn(),
  quit: jest.fn()
};

// Mock RedisService
const mockRedisService = {
  client: mockRedisClient,
  ensureConnected: jest.fn().mockResolvedValue(undefined)
} as unknown as RedisService;

describe('QRCodeService', () => {
  let qrCodeService: QRCodeService;

  beforeEach(() => {
    jest.clearAllMocks();
    qrCodeService = new QRCodeService(mockRedisService, 'http://localhost:3000');
    
    // 默认Mock QRCode.toDataURL返回成功
    (QRCode.toDataURL as jest.Mock).mockResolvedValue('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');
  });

  describe('generateVotingQRCode', () => {
    it('应该成功生成投票二维码', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      
      // Mock缓存未命中
      mockRedisClient.get.mockResolvedValue(null);
      
      const result = await qrCodeService.generateVotingQRCode(sessionId);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.url).toBe(`http://localhost:3000/vote/${sessionId}`);
      expect(mockRedisService.ensureConnected).toHaveBeenCalled();
    });

    it('应该从缓存返回二维码', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      const cachedData = 'cached-qr-code-data';
      
      // Mock缓存命中
      mockRedisClient.get.mockResolvedValue(cachedData);
      
      const result = await qrCodeService.generateVotingQRCode(sessionId);
      
      expect(result.success).toBe(true);
      expect(result.data).toBe(cachedData);
      expect(result.url).toBe(`http://localhost:3000/vote/${sessionId}`);
    });

    it('应该处理生成错误', async () => {
      const sessionId = 'invalid-session-id';
      
      // Mock QRCode生成失败
      (QRCode.toDataURL as jest.Mock).mockRejectedValueOnce(new Error('二维码生成失败'));
      // 确保缓存未命中
      mockRedisClient.get.mockResolvedValueOnce(null);
      
      const result = await qrCodeService.generateVotingQRCode(sessionId);
      
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('generateResultsQRCode', () => {
    it('应该成功生成结果查看二维码', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      
      mockRedisClient.get.mockResolvedValue(null);
      
      const result = await qrCodeService.generateResultsQRCode(sessionId);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.url).toBe(`http://localhost:3000/results/${sessionId}`);
    });
  });

  describe('generateAdminQRCode', () => {
    it('应该成功生成管理后台二维码', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      
      mockRedisClient.get.mockResolvedValue(null);
      
      const result = await qrCodeService.generateAdminQRCode(sessionId);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.url).toBe(`http://localhost:3000/admin/${sessionId}`);
    });
  });

  describe('generateSessionQRCodes', () => {
    it('应该批量生成会话相关二维码', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      
      mockRedisClient.get.mockResolvedValue(null);
      
      const results = await qrCodeService.generateSessionQRCodes(sessionId);
      
      expect(results.voting.success).toBe(true);
      expect(results.results.success).toBe(true);
      expect(results.admin.success).toBe(true);
      
      expect(results.voting.url).toBe(`http://localhost:3000/vote/${sessionId}`);
      expect(results.results.url).toBe(`http://localhost:3000/results/${sessionId}`);
      expect(results.admin.url).toBe(`http://localhost:3000/admin/${sessionId}`);
    });
  });

  describe('clearSessionQRCodeCache', () => {
    it('应该清除会话相关的二维码缓存', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      
      await qrCodeService.clearSessionQRCodeCache(sessionId);
      
      expect(mockRedisService.ensureConnected).toHaveBeenCalled();
      expect(mockRedisClient.del).toHaveBeenCalledTimes(3);
      expect(mockRedisClient.del).toHaveBeenCalledWith(`qrcode:voting:${sessionId}`);
      expect(mockRedisClient.del).toHaveBeenCalledWith(`qrcode:results:${sessionId}`);
      expect(mockRedisClient.del).toHaveBeenCalledWith(`qrcode:admin:${sessionId}`);
    });
  });

  describe('getQRCodeStats', () => {
    it('应该返回二维码统计信息', async () => {
      const mockKeys = ['qrcode:voting:123', 'qrcode:results:123', 'qrcode:admin:123'];
      mockRedisClient.keys.mockResolvedValue(mockKeys);
      
      const stats = await qrCodeService.getQRCodeStats();
      
      expect(stats.totalCached).toBe(3);
      expect(mockRedisClient.keys).toHaveBeenCalledWith('qrcode:*');
    });

    it('应该处理统计错误', async () => {
      (mockRedisService.ensureConnected as jest.Mock).mockRejectedValueOnce(new Error('Redis错误'));
      
      const stats = await qrCodeService.getQRCodeStats();
      
      expect(stats.totalCached).toBe(0);
    });
  });

  describe('配置方法', () => {
    it('应该能设置基础URL', () => {
      const newBaseUrl = 'https://example.com';
      qrCodeService.setBaseUrl(newBaseUrl);
      
      // 通过生成二维码来验证URL是否更新
      expect(qrCodeService['baseUrl']).toBe(newBaseUrl);
    });

    it('应该能设置缓存过期时间', () => {
      const newExpiry = 3600; // 1小时
      qrCodeService.setCacheExpiry(newExpiry);
      
      expect(qrCodeService['cacheExpiry']).toBe(newExpiry);
    });
  });

  describe('自定义二维码生成', () => {
    it('应该生成自定义URL二维码', async () => {
      const customUrl = 'https://example.com/custom';
      const cacheKey = 'custom:qrcode';
      
      mockRedisClient.get.mockResolvedValue(null);
      
      const result = await qrCodeService.generateCustomQRCode(customUrl, cacheKey);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.url).toBe(customUrl);
    });

    it('应该支持不缓存的自定义二维码', async () => {
      const customUrl = 'https://example.com/no-cache';
      
      const result = await qrCodeService.generateCustomQRCode(customUrl);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.url).toBe(customUrl);
      expect(mockRedisClient.setEx).not.toHaveBeenCalled();
    });
  });

  describe('二维码选项', () => {
    it('应该支持自定义二维码选项', async () => {
      const sessionId = '507f1f77bcf86cd799439011';
      const options = {
        width: 500,
        margin: 4,
        color: {
          dark: '#FF0000',
          light: '#FFFFFF'
        },
        errorCorrectionLevel: 'H' as const
      };
      
      mockRedisClient.get.mockResolvedValue(null);
      
      const result = await qrCodeService.generateVotingQRCode(sessionId, options);
      
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });
});