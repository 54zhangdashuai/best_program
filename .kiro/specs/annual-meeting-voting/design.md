# 设计文档

## 概述

年会投票系统是一个基于Web的实时投票平台，采用现代化的前后端分离架构。系统支持300名用户同时通过移动设备进行投票，并在大屏幕上实时显示排名结果。

核心技术栈：
- 前端：React + TypeScript，响应式设计
- 后端：Node.js + Express + TypeScript
- 实时通信：Socket.IO (WebSocket)
- 数据存储：MongoDB（持久化） + Redis（缓存和实时数据）
- 二维码生成：qrcode库

## 架构

### 系统架构图

```mermaid
graph TB
    subgraph "客户端层"
        A[移动投票界面] 
        B[大屏幕显示界面]
        C[管理后台界面]
    end
    
    subgraph "网络层"
        D[负载均衡器]
        E[CDN静态资源]
    end
    
    subgraph "应用层"
        F[Node.js API服务器]
        G[Socket.IO实时服务]
        H[二维码生成服务]
    end
    
    subgraph "数据层"
        I[Redis缓存]
        J[MongoDB数据库]
    end
    
    A --> D
    B --> D
    C --> D
    D --> F
    F --> G
    F --> H
    G --> I
    F --> I
    F --> J
    I --> J
    
    E --> A
    E --> B
    E --> C
```

### 数据流架构

```mermaid
sequenceDiagram
    participant U as 用户手机
    participant S as Socket.IO服务
    participant R as Redis缓存
    participant M as MongoDB
    participant D as 大屏幕
    
    U->>S: 提交投票
    S->>R: 更新实时计数
    S->>M: 持久化投票记录
    R->>S: 获取最新排名
    S->>D: 推送排名更新
    S->>U: 确认投票成功
```

## 组件和接口

### 前端组件架构

#### 移动投票界面组件
```typescript
// 主要组件结构
interface VotingAppProps {
  sessionId: string;
}

interface ProgramListProps {
  programs: Program[];
  selectedPrograms: string[];
  maxSelections: number;
  onSelectionChange: (programIds: string[]) => void;
}

interface VoteSubmissionProps {
  selectedPrograms: string[];
  onSubmit: () => Promise<void>;
  isSubmitting: boolean;
}
```

#### 大屏幕显示组件
```typescript
interface DisplayScreenProps {
  sessionId: string;
}

interface RankingListProps {
  rankings: ProgramRanking[];
  animationEnabled: boolean;
}

interface RealTimeStatsProps {
  totalVotes: number;
  activeUsers: number;
  lastUpdateTime: Date;
}
```

#### 管理后台组件
```typescript
interface AdminPanelProps {
  sessionId: string;
}

interface SessionConfigProps {
  config: VotingConfig;
  onConfigUpdate: (config: VotingConfig) => void;
}

interface ProgramManagementProps {
  programs: Program[];
  onProgramsUpdate: (programs: Program[]) => void;
}
```

### 后端API接口

#### RESTful API端点
```typescript
// 投票会话管理
POST   /api/sessions              // 创建投票会话
GET    /api/sessions/:id          // 获取会话信息
PUT    /api/sessions/:id          // 更新会话配置
DELETE /api/sessions/:id          // 删除会话

// 节目管理
GET    /api/sessions/:id/programs // 获取节目列表
POST   /api/sessions/:id/programs // 添加节目
PUT    /api/programs/:id          // 更新节目信息
DELETE /api/programs/:id          // 删除节目

// 投票操作
POST   /api/sessions/:id/votes    // 提交投票
GET    /api/sessions/:id/results  // 获取投票结果

// 二维码生成
GET    /api/sessions/:id/qrcode   // 生成投票二维码

// 统计和导出
GET    /api/sessions/:id/stats    // 获取统计数据
GET    /api/sessions/:id/export   // 导出投票数据
```

#### Socket.IO事件接口
```typescript
// 客户端到服务器事件
interface ClientToServerEvents {
  joinSession: (sessionId: string) => void;
  submitVote: (voteData: VoteSubmission) => void;
  requestRankings: (sessionId: string) => void;
}

// 服务器到客户端事件
interface ServerToClientEvents {
  rankingsUpdate: (rankings: ProgramRanking[]) => void;
  voteConfirmation: (result: VoteResult) => void;
  sessionStats: (stats: SessionStats) => void;
  error: (error: ErrorMessage) => void;
}
```

## 数据模型

### MongoDB文档结构

#### 投票会话模型
```typescript
interface VotingSession {
  _id: ObjectId;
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
```

#### 节目模型
```typescript
interface Program {
  _id: ObjectId;
  sessionId: ObjectId;
  name: string;
  description?: string;
  performer?: string;
  imageUrl?: string;
  order: number;
  createdAt: Date;
}
```

#### 投票记录模型
```typescript
interface VoteRecord {
  _id: ObjectId;
  sessionId: ObjectId;
  userId: string;        // 基于IP+UserAgent生成的唯一标识
  programIds: ObjectId[];
  timestamp: Date;
  userAgent?: string;
  ipAddress?: string;
}
```

### Redis数据结构

#### 实时投票计数
```typescript
// Redis键值结构
"session:{sessionId}:votes:{programId}" -> 投票数量 (Number)
"session:{sessionId}:rankings" -> 排序后的节目ID列表 (Sorted Set)
"session:{sessionId}:voters" -> 已投票用户集合 (Set)
"session:{sessionId}:stats" -> 会话统计信息 (Hash)
```

#### 用户会话管理
```typescript
"user:{userId}:session:{sessionId}" -> 用户投票状态 (Hash)
"session:{sessionId}:active_users" -> 活跃用户数量 (Number)
```

## 正确性属性

*属性是系统在所有有效执行中应该保持为真的特征或行为——本质上是关于系统应该做什么的正式声明。属性作为人类可读规范和机器可验证正确性保证之间的桥梁。*

### 属性反思

在分析了所有验收标准后，我识别出以下可以合并的冗余属性：
- 属性2.5和3.1都涉及投票统计的实时更新，可以合并为一个综合属性
- 属性1.3、1.4、1.5都涉及选择逻辑，可以合并为一个选择管理属性
- 属性2.1和2.2都涉及投票提交验证，可以合并为一个投票验证属性

### 核心正确性属性

**属性 1: 节目列表完整显示**
*对于任何*投票会话，当加载投票界面时，应该显示该会话中的所有可用节目
**验证需求: 需求 1.2**

**属性 2: 选择数量限制管理**
*对于任何*投票配置和用户选择，系统应该正确执行选择数量限制，阻止超出限制的选择，并在达到要求时启用提交
**验证需求: 需求 1.3, 1.4, 1.5**

**属性 3: 投票提交验证和处理**
*对于任何*投票提交尝试，系统应该验证选择数量，处理有效投票，并阻止重复投票
**验证需求: 需求 2.1, 2.2, 2.3**

**属性 4: 实时统计更新**
*对于任何*成功的投票提交，系统应该立即更新投票统计并保持数据一致性
**验证需求: 需求 2.5, 3.1**

**属性 5: 排名计算准确性**
*对于任何*投票统计更新，系统应该正确重新计算排名，包括处理平票情况的时间排序
**验证需求: 需求 3.2, 3.5**

**属性 6: 排名显示完整性**
*对于任何*排名显示，应该包含节目名称、当前票数和排名位置的完整信息
**验证需求: 需求 3.4**

**属性 7: 实时排名更新传播**
*对于任何*排名变化，系统应该立即向所有连接的大屏幕客户端推送更新
**验证需求: 需求 3.3**

**属性 8: 并发投票数据完整性**
*对于任何*并发投票提交，系统应该正确处理所有投票而不丢失数据
**验证需求: 需求 4.2**

**属性 9: 节目管理CRUD操作**
*对于任何*节目管理操作（创建、读取、更新、删除），系统应该正确执行并维护数据完整性
**验证需求: 需求 5.1**

**属性 10: 配置管理和应用**
*对于任何*投票配置变更，系统应该正确应用新设置而不影响已有投票数据
**验证需求: 需求 5.2, 5.3**

**属性 11: 数据重置完整性**
*对于任何*投票重置操作，系统应该完全清空所有相关投票数据
**验证需求: 需求 5.5**

**属性 12: 投票数据持久化**
*对于任何*成功的投票提交，系统应该将投票记录正确持久化到数据库
**验证需求: 需求 6.1**

**属性 13: 统计查询准确性**
*对于任何*时间段统计查询，系统应该返回该时间段内的准确投票趋势数据
**验证需求: 需求 6.2**

**属性 14: 报告生成完整性**
*对于任何*报告生成请求，系统应该包含所有投票详情和统计信息
**验证需求: 需求 6.3**

**属性 15: 数据导出格式正确性**
*对于任何*数据导出请求，系统应该生成格式正确的CSV或Excel文件
**验证需求: 需求 6.4**

**属性 16: UI状态反馈一致性**
*对于任何*用户交互，系统应该提供准确的状态反馈和错误提示信息
**验证需求: 需求 7.2, 7.3, 7.4**

<function_calls>
<invoke name="prework">
<parameter name="featureName">annual-meeting-voting

## 错误处理

### 客户端错误处理策略

#### 网络连接错误
- **自动重试机制**: 投票提交失败时自动重试3次，间隔递增（1s, 2s, 4s）
- **离线检测**: 监听网络状态变化，显示离线提示
- **数据缓存**: 在本地存储用户选择，网络恢复后自动提交

#### 用户输入错误
- **实时验证**: 在用户选择过程中实时验证选择数量
- **友好提示**: 提供清晰的错误信息和操作指引
- **状态恢复**: 错误后保持用户之前的有效选择

#### 会话错误
- **会话过期**: 检测会话状态，过期时引导用户重新扫码
- **无效会话**: 处理不存在或已结束的投票会话
- **权限验证**: 验证用户访问权限

### 服务端错误处理策略

#### API错误响应格式
```typescript
interface ErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: Date;
}
```

#### 数据库错误处理
- **连接池管理**: 使用连接池避免连接耗尽
- **事务回滚**: 投票操作失败时回滚所有相关更改
- **数据一致性**: 使用MongoDB事务确保数据一致性

#### 并发控制
- **乐观锁**: 使用版本号防止并发更新冲突
- **限流机制**: 限制单个IP的请求频率
- **队列处理**: 高并发时使用队列缓冲投票请求

#### 系统监控和告警
- **健康检查**: 定期检查数据库和Redis连接状态
- **性能监控**: 监控响应时间和错误率
- **自动恢复**: 服务异常时自动重启和故障转移

## 测试策略

### 双重测试方法

我们将采用单元测试和基于属性的测试相结合的方法：

#### 单元测试
- **具体示例验证**: 测试特定的用例和边界条件
- **集成点测试**: 验证组件间的交互
- **错误条件测试**: 测试各种错误场景的处理

#### 基于属性的测试
- **通用属性验证**: 通过随机化输入验证通用属性
- **全面输入覆盖**: 自动生成大量测试用例
- **最小配置**: 每个属性测试至少运行100次迭代

### 测试框架配置

#### 前端测试
- **单元测试**: Jest + React Testing Library
- **属性测试**: fast-check库
- **集成测试**: Cypress用于端到端测试

#### 后端测试
- **单元测试**: Jest + Supertest
- **属性测试**: fast-check库
- **负载测试**: Artillery用于并发测试

#### 实时功能测试
- **WebSocket测试**: 使用socket.io-client模拟多个连接
- **并发测试**: 模拟300个并发用户的投票场景
- **数据一致性测试**: 验证高并发下的数据完整性

### 测试标记格式

每个属性测试必须使用以下标记格式引用设计文档属性：
**Feature: annual-meeting-voting, Property {number}: {property_text}**

例如：
```typescript
// Feature: annual-meeting-voting, Property 1: 节目列表完整显示
test('should display all available programs for any voting session', () => {
  // 属性测试实现
});
```

### 测试数据生成策略

#### 智能生成器设计
- **会话生成器**: 生成具有不同配置的有效投票会话
- **节目生成器**: 生成各种类型的节目数据
- **用户行为生成器**: 模拟真实的用户投票行为模式
- **并发场景生成器**: 生成复杂的并发访问模式

#### 边界条件覆盖
- **极限值测试**: 测试最大并发用户数、最大节目数等
- **空数据测试**: 测试空会话、无节目等边界情况
- **异常输入测试**: 测试无效数据和恶意输入的处理

### 性能测试要求

#### 响应时间目标
- **API响应**: 95%的请求在500ms内完成
- **WebSocket消息**: 实时更新延迟小于100ms
- **页面加载**: 首屏渲染时间小于2秒

#### 并发性能目标
- **同时在线用户**: 支持300个并发用户
- **投票吞吐量**: 每秒处理100个投票请求
- **数据一致性**: 高并发下保证100%数据准确性

#### 资源使用监控
- **内存使用**: 监控内存泄漏和峰值使用
- **CPU使用**: 确保CPU使用率在合理范围内
- **数据库性能**: 监控查询响应时间和连接数