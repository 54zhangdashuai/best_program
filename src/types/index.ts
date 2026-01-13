import { ObjectId } from 'mongoose';

// 投票会话接口
export interface VotingSession {
  _id?: ObjectId;
  name: string;
  description?: string;
  config: {
    maxSelectionsPerUser: number;
    allowRevoting: boolean;
    isActive: boolean;
    startTime?: Date;
    endTime?: Date;
  };
  programs: Program[];
  createdAt: Date;
  updatedAt: Date;
}

// 节目接口
export interface Program {
  _id?: ObjectId;
  sessionId: ObjectId;
  name: string;
  description?: string;
  performer?: string;
  imageUrl?: string;
  order: number;
  createdAt: Date;
}

// 投票记录接口
export interface VoteRecord {
  _id?: ObjectId;
  sessionId: ObjectId;
  userId: string;
  programIds: ObjectId[];
  timestamp: Date;
  userAgent?: string;
  ipAddress?: string;
}

// 节目排名接口
export interface ProgramRanking {
  programId: ObjectId;
  name: string;
  voteCount: number;
  rank: number;
  performer?: string;
  firstVoteTime?: Date;
}

// 投票提交接口
export interface VoteSubmission {
  sessionId: string;
  programIds: string[];
  userId: string;
}

// 投票结果接口
export interface VoteResult {
  success: boolean;
  message: string;
  data?: any;
}

// 会话统计接口
export interface SessionStats {
  totalVotes: number;
  activeUsers: number;
  lastUpdateTime: Date;
  rankings: ProgramRanking[];
  isActive?: boolean;
}

// 错误响应接口
export interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: Date;
}

// Socket.IO事件接口
export interface ClientToServerEvents {
  joinSession: (sessionId: string) => void;
  submitVote: (voteData: VoteSubmission) => void;
  requestRankings: (sessionId: string) => void;
}

export interface ServerToClientEvents {
  rankingsUpdate: (rankings: ProgramRanking[]) => void;
  voteConfirmation: (result: VoteResult) => void;
  sessionStats: (stats: SessionStats) => void;
  error: (error: ErrorResponse) => void;
}