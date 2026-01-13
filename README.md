# 年会投票系统

一个支持300人同时投票的实时投票平台，专为年会节目评选设计。

## 功能特性

- 📱 移动端友好的投票界面
- 🔄 实时排名显示
- 📊 大屏幕实时展示
- 👥 支持300人并发投票
- 🔒 防重复投票机制
- 📈 投票数据统计和导出
- ⚡ WebSocket实时通信

## 技术栈

- **后端**: Node.js + TypeScript + Express
- **实时通信**: Socket.IO
- **数据库**: MongoDB + Redis
- **测试**: Jest + fast-check
- **前端**: React + TypeScript (待实现)

## 快速开始

### 环境要求

- Node.js >= 18
- MongoDB
- Redis

### 安装依赖

```bash
npm install
```

### 环境配置

复制环境变量模板：

```bash
cp .env.example .env
```

编辑 `.env` 文件，配置数据库连接等信息。

### 开发模式

```bash
npm run dev
```

### 构建项目

```bash
npm run build
```

### 运行测试

```bash
npm test
```

### 生产模式

```bash
npm start
```

## API 端点

- `GET /` - API信息
- `GET /health` - 健康检查

## 项目结构

```
src/
├── config/          # 配置文件
├── types/           # TypeScript类型定义
├── test/            # 测试工具
└── server.ts        # 主服务器文件
```

## 开发进度

- [x] 项目初始化和基础架构
- [ ] 数据模型和数据库层
- [ ] 核心投票逻辑
- [ ] 排名计算和实时更新
- [ ] RESTful API端点
- [ ] 前端界面
- [ ] 部署配置

## 许可证

MIT