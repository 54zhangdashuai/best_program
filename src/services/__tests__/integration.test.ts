import { VotingSession } from '../../models/VotingSession';
import { Program } from '../../models/Program';
import { VoteRecord } from '../../models/VoteRecord';

describe('核心逻辑验证测试', () => {
  describe('数据模型验证', () => {
    test('VotingSession模型应该有正确的默认值', () => {
      const sessionData = {
        name: '测试会话',
        config: {
          maxSelectionsPerUser: 2,
          allowRevoting: false,
          isActive: true
        },
        programs: []
      };

      const session = new VotingSession(sessionData);
      
      expect(session.name).toBe('测试会话');
      expect(session.config.maxSelectionsPerUser).toBe(2);
      expect(session.config.allowRevoting).toBe(false);
      expect(session.config.isActive).toBe(true);
    });

    test('Program模型应该有正确的字段', () => {
      const programData = {
        sessionId: '507f1f77bcf86cd799439011',
        name: '测试节目',
        description: '测试描述',
        performer: '测试表演者',
        order: 1
      };

      const program = new Program(programData);
      
      expect(program.name).toBe('测试节目');
      expect(program.description).toBe('测试描述');
      expect(program.performer).toBe('测试表演者');
      expect(program.order).toBe(1);
    });

    test('VoteRecord模型应该有正确的字段', () => {
      const voteData = {
        sessionId: '507f1f77bcf86cd799439011',
        userId: 'test-user',
        programIds: ['507f1f77bcf86cd799439012', '507f1f77bcf86cd799439013'],
        timestamp: new Date()
      };

      const vote = new VoteRecord(voteData);
      
      expect(vote.userId).toBe('test-user');
      expect(vote.programIds).toHaveLength(2);
      expect(vote.timestamp).toBeInstanceOf(Date);
    });
  });

  describe('业务逻辑验证', () => {
    test('投票数量验证逻辑', () => {
      const maxSelections = 2;
      const selectedPrograms = ['prog1', 'prog2', 'prog3'];
      
      const isValid = selectedPrograms.length <= maxSelections;
      expect(isValid).toBe(false);
      
      const validSelection = selectedPrograms.slice(0, maxSelections);
      expect(validSelection.length <= maxSelections).toBe(true);
    });

    test('排名计算逻辑', () => {
      const voteCounts = [
        { programId: 'prog1', voteCount: 10 },
        { programId: 'prog2', voteCount: 15 },
        { programId: 'prog3', voteCount: 8 }
      ];

      // 按投票数排序
      const sorted = voteCounts.sort((a, b) => b.voteCount - a.voteCount);
      
      expect(sorted[0]?.programId).toBe('prog2'); // 15票，第一名
      expect(sorted[1]?.programId).toBe('prog1'); // 10票，第二名
      expect(sorted[2]?.programId).toBe('prog3'); // 8票，第三名
    });

    test('用户ID生成逻辑', () => {
      const crypto = require('crypto');
      
      const generateUserId = (ip: string, userAgent: string): string => {
        const data = `${ip}-${userAgent}`;
        return crypto.createHash('sha256').update(data).digest('hex').substring(0, 16);
      };

      const userId1 = generateUserId('192.168.1.1', 'Mozilla/5.0');
      const userId2 = generateUserId('192.168.1.1', 'Mozilla/5.0');
      const userId3 = generateUserId('192.168.1.2', 'Mozilla/5.0');

      expect(userId1).toBe(userId2); // 相同IP和UA应该生成相同ID
      expect(userId1).not.toBe(userId3); // 不同IP应该生成不同ID
      expect(userId1).toHaveLength(16); // ID长度应该是16
    });

    test('时间范围验证逻辑', () => {
      const now = new Date();
      const startTime = new Date(now.getTime() - 60000); // 1分钟前
      const endTime = new Date(now.getTime() + 60000);   // 1分钟后

      const isInTimeRange = (current: Date, start?: Date, end?: Date): boolean => {
        if (start && current < start) return false;
        if (end && current > end) return false;
        return true;
      };

      expect(isInTimeRange(now, startTime, endTime)).toBe(true);
      expect(isInTimeRange(new Date(now.getTime() - 120000), startTime, endTime)).toBe(false);
      expect(isInTimeRange(new Date(now.getTime() + 120000), startTime, endTime)).toBe(false);
    });
  });

  describe('数据验证逻辑', () => {
    test('MongoDB ObjectId验证', () => {
      const mongoose = require('mongoose');
      
      expect(mongoose.Types.ObjectId.isValid('507f1f77bcf86cd799439011')).toBe(true);
      expect(mongoose.Types.ObjectId.isValid('invalid-id')).toBe(false);
      expect(mongoose.Types.ObjectId.isValid('')).toBe(false);
      expect(mongoose.Types.ObjectId.isValid(null)).toBe(false);
    });

    test('投票数据完整性验证', () => {
      const validateVoteData = (data: any): { isValid: boolean; error?: string } => {
        if (!data.sessionId) return { isValid: false, error: '缺少会话ID' };
        if (!data.programIds || data.programIds.length !== 2) {
          return { isValid: false, error: '本次必须选择两个节目' };
        }
        if (!data.userId) return { isValid: false, error: '缺少用户ID' };
        return { isValid: true };
      };

      expect(validateVoteData({})).toEqual({ isValid: false, error: '缺少会话ID' });
      expect(validateVoteData({ sessionId: 'test' })).toEqual({ isValid: false, error: '本次必须选择两个节目' });
      expect(validateVoteData({ 
        sessionId: 'test', 
        programIds: ['prog1', 'prog2'], 
        userId: 'user1' 
      })).toEqual({ isValid: true });
    });
  });
});
