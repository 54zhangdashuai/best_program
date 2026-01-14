#!/bin/bash

# ==========================================
# 年会投票系统 - Docker云端部署脚本
# ==========================================
# 适用于腾讯云/阿里云服务器部署
#
# 使用方法:
#   chmod +x scripts/docker-deploy.sh
#   ./scripts/docker-deploy.sh
#

set -e  # 遇到错误立即退出

echo "=========================================="
echo "年会投票系统 - Docker云端部署"
echo "=========================================="
echo ""

# 检查Docker是否安装
if ! command -v docker &> /dev/null; then
    echo "❌ 错误: 未检测到Docker"
    echo "请先安装Docker: https://docs.docker.com/get-docker/"
    exit 1
fi

# 检查Docker Compose是否安装
if ! command -v docker-compose &> /dev/null; then
    echo "❌ 错误: 未检测到Docker Compose"
    echo "请先安装Docker Compose: https://docs.docker.com/compose/install/"
    exit 1
fi

echo "✅ Docker环境检查通过"
echo ""

# 检查环境变量文件
if [ ! -f ".env" ]; then
    echo "⚠️  未找到.env文件，正在创建..."
    if [ -f "env.example" ]; then
        cp env.example .env
        echo "✅ 已从env.example创建.env文件"
        echo "⚠️  请编辑.env文件配置生产环境变量！"
        echo "   特别是: MONGODB_URI, REDIS_HOST, REDIS_PASSWORD, JWT_SECRET"
        read -p "按回车键继续，或按Ctrl+C退出编辑.env文件..."
    else
        echo "❌ 错误: 找不到env.example文件"
        exit 1
    fi
fi

echo ""
echo "=========================================="
echo "开始构建和部署..."
echo "=========================================="
echo ""

# 构建Docker镜像
echo "📦 正在构建Docker镜像..."
docker-compose -f docker-compose.prod.yml build

# 停止旧容器（如果存在）
echo ""
echo "🛑 正在停止旧容器..."
docker-compose -f docker-compose.prod.yml down || true

# 启动新容器
echo ""
echo "🚀 正在启动服务..."
docker-compose -f docker-compose.prod.yml up -d

# 等待服务启动
echo ""
echo "⏳ 等待服务启动（30秒）..."
sleep 30

# 检查服务状态
echo ""
echo "=========================================="
echo "服务状态检查"
echo "=========================================="

# 检查容器是否运行
if docker ps | grep -q voting-app-prod; then
    echo "✅ 应用容器运行中"
else
    echo "❌ 应用容器未运行"
    echo "查看日志: docker-compose -f docker-compose.prod.yml logs app"
    exit 1
fi

# 检查健康状态
echo ""
echo "🏥 检查健康状态..."
HEALTH_CHECK_URL="http://localhost:${PORT:-3000}/health"

if command -v curl &> /dev/null; then
    if curl -f -s "$HEALTH_CHECK_URL" > /dev/null; then
        echo "✅ 健康检查通过"
    else
        echo "⚠️  健康检查失败，请手动检查: $HEALTH_CHECK_URL"
    fi
else
    echo "ℹ️  未安装curl，跳过健康检查"
fi

echo ""
echo "=========================================="
echo "部署完成！"
echo "=========================================="
echo ""
echo "📋 常用命令:"
echo "  查看日志:     docker-compose -f docker-compose.prod.yml logs -f app"
echo "  停止服务:     docker-compose -f docker-compose.prod.yml down"
echo "  重启服务:     docker-compose -f docker-compose.prod.yml restart"
echo "  查看状态:     docker-compose -f docker-compose.prod.yml ps"
echo ""
echo "🌐 访问地址:"
echo "  应用地址:     http://$(hostname -I | awk '{print $1}'):${PORT:-3000}"
echo "  健康检查:     http://$(hostname -I | awk '{print $1}'):${PORT:-3000}/health"
echo ""
echo "💡 提示:"
echo "  1. 确保防火墙已开放端口 ${PORT:-3000}"
echo "  2. 生产环境建议配置Nginx反向代理和SSL证书"
echo "  3. 建议使用云数据库服务（MongoDB和Redis）"
echo ""

