import mongoose, { Schema, Document } from 'mongoose';
import { VotingSession as IVotingSession } from '../types';

// 扩展接口以包含Mongoose Document方法
export interface VotingSessionDocument extends Document {
  name: string;
  description?: string;
  config: {
    maxSelectionsPerUser: number;
    allowRevoting: boolean;
    isActive: boolean;
    startTime?: Date;
    endTime?: Date;
  };
  programs: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
  
  // 虚拟字段
  isCurrentlyActive: boolean;
  
  // 实例方法
  activate(): Promise<VotingSessionDocument>;
  deactivate(): Promise<VotingSessionDocument>;
}

// 投票会话配置子模式
const VotingConfigSchema = new Schema({
  maxSelectionsPerUser: {
    type: Number,
    required: true,
    min: 1,
    max: 10,
    default: 2
  },
  allowRevoting: {
    type: Boolean,
    default: false
  },
  isActive: {
    type: Boolean,
    default: true
  },
  startTime: {
    type: Date,
    default: Date.now
  },
  endTime: {
    type: Date
  }
}, { _id: false });

// 投票会话主模式
const VotingSessionSchema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500
  },
  config: {
    type: VotingConfigSchema,
    required: true,
    default: () => ({})
  },
  programs: [{
    type: Schema.Types.ObjectId,
    ref: 'Program'
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// 索引
VotingSessionSchema.index({ name: 1 });
VotingSessionSchema.index({ 'config.isActive': 1 });
VotingSessionSchema.index({ createdAt: -1 });

// 虚拟字段：活跃状态
VotingSessionSchema.virtual('isCurrentlyActive').get(function(this: VotingSessionDocument) {
  const now = new Date();
  const config = this.config;
  
  if (!config.isActive) return false;
  if (config.startTime && now < config.startTime) return false;
  if (config.endTime && now > config.endTime) return false;
  
  return true;
});

// 实例方法：激活会话
VotingSessionSchema.methods.activate = function(this: VotingSessionDocument) {
  this.config.isActive = true;
  return this.save();
};

// 实例方法：停用会话
VotingSessionSchema.methods.deactivate = function(this: VotingSessionDocument) {
  this.config.isActive = false;
  return this.save();
};

// 静态方法：查找活跃会话
VotingSessionSchema.statics.findActive = function() {
  return this.find({ 'config.isActive': true });
};

// 验证：结束时间必须晚于开始时间
VotingSessionSchema.pre('save', function(this: VotingSessionDocument, next) {
  if (this.config.startTime && this.config.endTime) {
    if (this.config.endTime <= this.config.startTime) {
      next(new Error('结束时间必须晚于开始时间'));
      return;
    }
  }
  next();
});

export const VotingSession = mongoose.model<VotingSessionDocument>('VotingSession', VotingSessionSchema);