#!/bin/bash

# ==========================================
# 极简 Git 自动更新部署脚本
# ==========================================
# 使用方法：
# 在服务器上执行: ./scripts/deploy_update.sh

set -e

echo "🚀 开始更新部署..."

# 1. 拉取最新代码
echo "📥 拉取 Git 代码..."
git pull

# 2. 重新构建并启动
echo "🔄 重新构建容器..."
docker-compose -f docker-compose.prod.yml up -d --build app

# 3. 清理无用镜像（可选，节省空间）
docker image prune -f

echo "✅ 更新完成！"
