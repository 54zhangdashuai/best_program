import mongoose, { Schema, Document } from 'mongoose';
import { VoteRecord as IVoteRecord } from '../types';

// 扩展接口以包含Mongoose Document方法
export interface VoteRecordDocument extends Document {
  sessionId: mongoose.Types.ObjectId;
  userId: string;
  programIds: mongoose.Types.ObjectId[];
  timestamp: Date;
  userAgent?: string;
  ipAddress?: string;
  
  // 虚拟字段
  selectionCount: number;
}

// 投票记录模式
const VoteRecordSchema = new Schema({
  sessionId: {
    type: Schema.Types.ObjectId,
    ref: 'VotingSession',
    required: true,
    index: true
  },
  userId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  programIds: [{
    type: Schema.Types.ObjectId,
    ref: 'Program',
    required: true
  }],
  timestamp: {
    type: Date,
    default: Date.now,
    index: true
  },
  userAgent: {
    type: String,
    trim: true,
    maxlength: 500
  },
  ipAddress: {
    type: String,
    trim: true,
    validate: {
      validator: function(v: string) {
        if (!v) return true; // 允许空值
        // 简单的IP地址验证（IPv4和IPv6）
        const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
        const ipv6Regex = /^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$/;
        return ipv4Regex.test(v) || ipv6Regex.test(v);
      },
      message: 'IP地址格式不正确'
    }
  }
}, {
  timestamps: false, // 使用自定义的timestamp字段
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// 复合索引
VoteRecordSchema.index({ sessionId: 1, userId: 1 }, { unique: true }); // 防止重复投票
VoteRecordSchema.index({ sessionId: 1, timestamp: -1 }); // 按时间查询
VoteRecordSchema.index({ timestamp: -1 }); // 全局时间查询

// 虚拟字段：投票的节目数量
VoteRecordSchema.virtual('selectionCount').get(function(this: VoteRecordDocument) {
  return this.programIds.length;
});

// 静态方法：检查用户是否已投票
VoteRecordSchema.statics.hasUserVoted = function(sessionId: string, userId: string) {
  return this.findOne({ sessionId, userId });
};

// 静态方法：获取会话的投票统计
VoteRecordSchema.statics.getSessionStats = function(sessionId: string) {
  return this.aggregate([
    { $match: { sessionId: new mongoose.Types.ObjectId(sessionId) } },
    { $unwind: '$programIds' },
    { 
      $group: {
        _id: '$programIds',
        voteCount: { $sum: 1 }
      }
    },
    { $sort: { voteCount: -1 } }
  ]);
};

// 静态方法：获取时间段内的投票趋势
VoteRecordSchema.statics.getVotingTrend = function(
  sessionId: string, 
  startTime: Date, 
  endTime: Date
) {
  return this.aggregate([
    { 
      $match: { 
        sessionId: new mongoose.Types.ObjectId(sessionId),
        timestamp: { $gte: startTime, $lte: endTime }
      }
    },
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m-%d %H:%M',
            date: '$timestamp'
          }
        },
        count: { $sum: 1 }
      }
    },
    { $sort: { '_id': 1 } }
  ]);
};

// 静态方法：获取用户投票详情
VoteRecordSchema.statics.getUserVote = function(sessionId: string, userId: string) {
  return this.findOne({ sessionId, userId }).populate('programIds');
};

// 验证：投票的节目必须属于同一会话
VoteRecordSchema.pre('save', async function(this: VoteRecordDocument, next) {
  if (this.programIds && this.programIds.length > 0) {
    const programs = await mongoose.model('Program').find({
      _id: { $in: this.programIds }
    });
    
    // 检查所有节目是否都属于指定会话
    const invalidPrograms = programs.filter(program => 
      program.sessionId.toString() !== this.sessionId.toString()
    );
    
    if (invalidPrograms.length > 0) {
      next(new Error('投票的节目必须属于指定的会话'));
      return;
    }
    
    // 检查是否有重复的节目ID
    const uniqueProgramIds = [...new Set(this.programIds.map(id => id.toString()))];
    if (uniqueProgramIds.length !== this.programIds.length) {
      next(new Error('不能对同一个节目重复投票'));
      return;
    }
  }
  next();
});

export const VoteRecord = mongoose.model<VoteRecordDocument>('VoteRecord', VoteRecordSchema);