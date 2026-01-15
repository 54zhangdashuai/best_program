# 使用Node.js官方镜像作为基础镜像
FROM node:18-alpine AS builder

# 设置工作目录
WORKDIR /app

# 复制package文件
COPY package*.json ./
COPY tsconfig.json ./

# --- 修改点 1：安装所有依赖（包括 TypeScript），而不是只安装生产依赖 ---
# 原代码：RUN npm ci --only=production && npm cache clean --force
RUN npm ci

# 复制源代码
COPY src ./src

# 构建TypeScript项目
RUN npm run build

# --- 修改点 2：构建完成后，剔除开发依赖，只保留生产依赖 ---
# 这一步是为了确保复制到生产环境的 node_modules 只有运行时需要的包
RUN npm prune --production

# 生产环境镜像
FROM node:18-alpine

# 设置工作目录
WORKDIR /app

# 创建非root用户
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# 从构建阶段复制文件
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/package*.json ./

# 切换到非root用户
USER nodejs

# 暴露端口
EXPOSE 3000

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# 启动应用
CMD ["node", "dist/server.js"]