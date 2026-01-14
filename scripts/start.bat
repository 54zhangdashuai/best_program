@echo off
echo ================================
echo 年会投票系统启动脚本
echo ================================

echo.
echo 正在检查环境...

:: 检查 Node.js
node --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未找到 Node.js，请先安装 Node.js
    echo 下载地址: https://nodejs.org
    pause
    exit /b 1
)

:: 检查 npm
npm --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未找到 npm
    pause
    exit /b 1
)

echo [成功] Node.js 和 npm 已安装

:: 检查项目依赖
if not exist "node_modules" (
    echo.
    echo 正在安装项目依赖...
    npm install
    if %errorlevel% neq 0 (
        echo [错误] 依赖安装失败
        pause
        exit /b 1
    )
)

:: 检查环境变量文件
if not exist ".env" (
    echo.
    echo 正在创建环境配置文件...
    copy .env.example .env
    echo [提示] 请编辑 .env 文件配置数据库连接信息
)

:: 运行系统诊断
echo.
echo 正在检查数据库连接...
node scripts/diagnose.js

echo.
echo 按任意键继续启动服务器，或按 Ctrl+C 取消...
pause >nul

:: 构建项目
echo.
echo 正在构建项目...
npm run build
if %errorlevel% neq 0 (
    echo [错误] 项目构建失败
    echo.
    echo 可能的解决方案：
    echo 1. 运行诊断脚本: node scripts/diagnose.js
    echo 2. 检查数据库连接
    echo 3. 查看详细错误信息
    pause
    exit /b 1
)

echo.
echo ================================
echo 启动服务器...
echo ================================
echo.
echo 访问地址: http://localhost:3000
echo 健康检查: http://localhost:3000/health
echo.
echo 如果启动失败，请：
echo 1. 确保 MongoDB 和 Redis 正在运行
echo 2. 运行诊断脚本: node scripts/diagnose.js
echo 3. 查看 docs/使用指南.md
echo.
echo 按 Ctrl+C 停止服务器
echo.

:: 启动服务器
npm start