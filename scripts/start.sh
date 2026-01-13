#!/bin/bash

echo "================================"
echo "年会投票系统启动脚本"
echo "================================"

echo ""
echo "正在检查环境..."

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "[错误] 未找到 Node.js，请先安装 Node.js"
    echo "安装命令: brew install node (macOS) 或 sudo apt install nodejs (Ubuntu)"
    exit 1
fi

# 检查 npm
if ! command -v npm &> /dev/null; then
    echo "[错误] 未找到 npm"
    exit 1
fi

echo "[成功] Node.js 和 npm 已安装"

# 检查项目依赖
if [ ! -d "node_modules" ]; then
    echo ""
    echo "正在安装项目依赖..."
    npm install
    if [ $? -ne 0 ]; then
        echo "[错误] 依赖安装失败"
        exit 1
    fi
fi

# 检查环境变量文件
if [ ! -f ".env" ]; then
    echo ""
    echo "正在创建环境配置文件..."
    cp .env.example .env
    echo "[提示] 请编辑 .env 文件配置数据库连接信息"
fi

# 构建项目
echo ""
echo "正在构建项目..."
npm run build
if [ $? -ne 0 ]; then
    echo "[错误] 项目构建失败"
    exit 1
fi

echo ""
echo "================================"
echo "启动服务器..."
echo "================================"
echo ""
echo "访问地址: http://localhost:3000"
echo "健康检查: http://localhost:3000/health"
echo ""
echo "按 Ctrl+C 停止服务器"
echo ""

# 启动服务器
npm start