import mongoose, { Schema, Document } from 'mongoose';
import { Program as IProgram } from '../types';

// 扩展接口以包含Mongoose Document方法
export interface ProgramDocument extends Document {
  sessionId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  performer?: string;
  imageUrl?: string;
  order: number;
  createdAt: Date;
  
  // 虚拟字段
  voteCount: number;
  
  // 实例方法
  updateOrder(newOrder: number): Promise<ProgramDocument>;
}

// 节目模式
const ProgramSchema = new Schema({
  sessionId: {
    type: Schema.Types.ObjectId,
    ref: 'VotingSession',
    required: true,
    index: true
  },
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
  performer: {
    type: String,
    trim: true,
    maxlength: 100
  },
  imageUrl: {
    type: String,
    trim: true,
    validate: {
      validator: function(v: string) {
        if (!v) return true; // 允许空值
        // 简单的URL验证
        return /^https?:\/\/.+/.test(v);
      },
      message: '图片URL格式不正确'
    }
  },
  order: {
    type: Number,
    required: true,
    min: 0
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// 复合索引
ProgramSchema.index({ sessionId: 1, order: 1 });
ProgramSchema.index({ sessionId: 1, name: 1 }, { unique: true });

// 虚拟字段：投票统计（需要从Redis获取）
ProgramSchema.virtual('voteCount').get(function(this: ProgramDocument) {
  // 这个值需要从Redis缓存中获取，这里只是占位
  return 0;
});

// 静态方法：按会话ID查找节目
ProgramSchema.statics.findBySession = function(sessionId: string) {
  return this.find({ sessionId }).sort({ order: 1 });
};

// 静态方法：获取会话中的节目数量
ProgramSchema.statics.countBySession = function(sessionId: string) {
  return this.countDocuments({ sessionId });
};

// 实例方法：更新排序
ProgramSchema.methods.updateOrder = function(this: ProgramDocument, newOrder: number) {
  this.order = newOrder;
  return this.save();
};

// 验证：同一会话中的节目名称不能重复
ProgramSchema.pre('save', async function(this: ProgramDocument, next) {
  if (this.isNew || this.isModified('name')) {
    const existingProgram = await mongoose.model('Program').findOne({
      sessionId: this.sessionId,
      name: this.name,
      _id: { $ne: this._id }
    });
    
    if (existingProgram) {
      next(new Error('同一会话中不能有重复的节目名称'));
      return;
    }
  }
  next();
});

export const Program = mongoose.model<ProgramDocument>('Program', ProgramSchema);