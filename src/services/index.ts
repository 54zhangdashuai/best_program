import { createRedisClient } from '../config/database';
import { RedisService } from './RedisService';

// 创建Redis服务实例
export const createRedisService = (): RedisService => {
  const client = createRedisClient();
  return new RedisService(client as any); // 临时使用any来避免类型冲突
};

// 导出服务类
export { RedisService } from './RedisService';
export { SessionService } from './SessionService';
export { ProgramService } from './ProgramService';
export { VotingService } from './VotingService';
export { RankingService } from './RankingService';
export { SocketService } from './SocketService';
export { QRCodeService } from './QRCodeService';