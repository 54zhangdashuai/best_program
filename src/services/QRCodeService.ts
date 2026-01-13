import QRCode from 'qrcode';
import { RedisService } from './RedisService';

export interface QRCodeOptions {
  width?: number;
  margin?: number;
  color?: {
    dark?: string;
    light?: string;
  };
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
}

export interface QRCodeResult {
  success: boolean;
  data?: string; // Base64 encoded image data
  url?: string;
  error?: string;
}

export class QRCodeService {
  private redisService: RedisService;
  private baseUrl: string;
  private cacheExpiry: number = 24 * 60 * 60; // 24小时缓存

  constructor(redisService: RedisService, baseUrl?: string) {
    this.redisService = redisService;
    this.baseUrl = baseUrl || process.env.BASE_URL || 'http://localhost:3000';
  }

  /**
   * 生成投票链接二维码
   */
  async generateVotingQRCode(
    sessionId: string, 
    options?: QRCodeOptions
  ): Promise<QRCodeResult> {
    try {
      // 构建投票链接
      const votingUrl = `${this.baseUrl}/vote/${sessionId}`;
      
      // 检查缓存
      const cacheKey = `qrcode:voting:${sessionId}`;
      const cachedQRCode = await this.getCachedQRCode(cacheKey);
      
      if (cachedQRCode) {
        return {
          success: true,
          data: cachedQRCode,
          url: votingUrl
        };
      }

      // 生成二维码
      const qrCodeData = await this.generateQRCode(votingUrl, options);
      
      // 尝试缓存二维码（失败不影响主要功能）
      await this.cacheQRCode(cacheKey, qrCodeData);
      
      return {
        success: true,
        data: qrCodeData,
        url: votingUrl
      };
    } catch (error) {
      console.error('生成投票二维码失败:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : '生成二维码失败'
      };
    }
  }

  /**
   * 生成会话结果查看二维码
   */
  async generateResultsQRCode(
    sessionId: string,
    options?: QRCodeOptions
  ): Promise<QRCodeResult> {
    try {
      // 构建结果查看链接
      const resultsUrl = `${this.baseUrl}/results/${sessionId}`;
      
      // 检查缓存
      const cacheKey = `qrcode:results:${sessionId}`;
      const cachedQRCode = await this.getCachedQRCode(cacheKey);
      
      if (cachedQRCode) {
        return {
          success: true,
          data: cachedQRCode,
          url: resultsUrl
        };
      }

      // 生成二维码
      const qrCodeData = await this.generateQRCode(resultsUrl, options);
      
      // 缓存二维码
      await this.cacheQRCode(cacheKey, qrCodeData);
      
      return {
        success: true,
        data: qrCodeData,
        url: resultsUrl
      };
    } catch (error) {
      console.error('生成结果二维码失败:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : '生成二维码失败'
      };
    }
  }

  /**
   * 生成管理后台二维码
   */
  async generateAdminQRCode(
    sessionId: string,
    options?: QRCodeOptions
  ): Promise<QRCodeResult> {
    try {
      // 构建管理后台链接
      const adminUrl = `${this.baseUrl}/admin/${sessionId}`;
      
      // 检查缓存
      const cacheKey = `qrcode:admin:${sessionId}`;
      const cachedQRCode = await this.getCachedQRCode(cacheKey);
      
      if (cachedQRCode) {
        return {
          success: true,
          data: cachedQRCode,
          url: adminUrl
        };
      }

      // 生成二维码
      const qrCodeData = await this.generateQRCode(adminUrl, options);
      
      // 缓存二维码
      await this.cacheQRCode(cacheKey, qrCodeData);
      
      return {
        success: true,
        data: qrCodeData,
        url: adminUrl
      };
    } catch (error) {
      console.error('生成管理二维码失败:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : '生成二维码失败'
      };
    }
  }

  /**
   * 生成自定义URL二维码
   */
  async generateCustomQRCode(
    url: string,
    cacheKey?: string,
    options?: QRCodeOptions
  ): Promise<QRCodeResult> {
    try {
      // 检查缓存
      if (cacheKey) {
        const cachedQRCode = await this.getCachedQRCode(cacheKey);
        if (cachedQRCode) {
          return {
            success: true,
            data: cachedQRCode,
            url
          };
        }
      }

      // 生成二维码
      const qrCodeData = await this.generateQRCode(url, options);
      
      // 缓存二维码
      if (cacheKey) {
        await this.cacheQRCode(cacheKey, qrCodeData);
      }
      
      return {
        success: true,
        data: qrCodeData,
        url
      };
    } catch (error) {
      console.error('生成自定义二维码失败:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : '生成二维码失败'
      };
    }
  }

  /**
   * 核心二维码生成方法
   */
  private async generateQRCode(url: string, options?: QRCodeOptions): Promise<string> {
    const defaultOptions: QRCode.QRCodeToDataURLOptions = {
      width: options?.width || 300,
      margin: options?.margin || 2,
      color: {
        dark: options?.color?.dark || '#000000',
        light: options?.color?.light || '#FFFFFF'
      },
      errorCorrectionLevel: options?.errorCorrectionLevel || 'M'
    };

    // 生成Base64格式的二维码
    const qrCodeDataURL = await QRCode.toDataURL(url, defaultOptions);
    
    // 返回Base64数据部分（去掉data:image/png;base64,前缀）
    return qrCodeDataURL.split(',')[1] || qrCodeDataURL;
  }

  /**
   * 从缓存获取二维码
   */
  private async getCachedQRCode(cacheKey: string): Promise<string | null> {
    try {
      await this.redisService.ensureConnected();
      return await this.redisService.client.get(cacheKey);
    } catch (error) {
      console.error('获取缓存二维码失败:', error);
      return null;
    }
  }

  /**
   * 缓存二维码
   */
  private async cacheQRCode(cacheKey: string, qrCodeData: string): Promise<void> {
    try {
      await this.redisService.ensureConnected();
      await this.redisService.client.setEx(cacheKey, this.cacheExpiry, qrCodeData);
    } catch (error) {
      console.error('缓存二维码失败:', error);
      // 缓存失败不影响主要功能，只记录错误
    }
  }

  /**
   * 清除会话相关的二维码缓存
   */
  async clearSessionQRCodeCache(sessionId: string): Promise<void> {
    try {
      await this.redisService.ensureConnected();
      const keys = [
        `qrcode:voting:${sessionId}`,
        `qrcode:results:${sessionId}`,
        `qrcode:admin:${sessionId}`
      ];
      
      for (const key of keys) {
        await this.redisService.client.del(key);
      }
      
      console.log(`已清除会话 ${sessionId} 的二维码缓存`);
    } catch (error) {
      console.error('清除二维码缓存失败:', error);
    }
  }

  /**
   * 批量生成会话相关二维码
   */
  async generateSessionQRCodes(
    sessionId: string,
    options?: QRCodeOptions
  ): Promise<{
    voting: QRCodeResult;
    results: QRCodeResult;
    admin: QRCodeResult;
  }> {
    const [voting, results, admin] = await Promise.all([
      this.generateVotingQRCode(sessionId, options),
      this.generateResultsQRCode(sessionId, options),
      this.generateAdminQRCode(sessionId, options)
    ]);

    return { voting, results, admin };
  }

  /**
   * 获取二维码统计信息
   */
  async getQRCodeStats(): Promise<{
    totalCached: number;
    cacheHitRate?: number;
  }> {
    try {
      await this.redisService.ensureConnected();
      const keys = await this.redisService.client.keys('qrcode:*');
      
      return {
        totalCached: keys.length
      };
    } catch (error) {
      console.error('获取二维码统计失败:', error);
      return {
        totalCached: 0
      };
    }
  }

  /**
   * 设置基础URL
   */
  setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl;
  }

  /**
   * 设置缓存过期时间
   */
  setCacheExpiry(seconds: number): void {
    this.cacheExpiry = seconds;
  }
}