@echo off
REM ==========================================
REM 年会投票系统 - Docker云端部署脚本 (Windows)
REM ==========================================

echo ==========================================
echo 年会投票系统 - Docker云端部署
echo ==========================================
echo.

REM 检查Docker是否安装
docker --version >nul 2>&1
if errorlevel 1 (
    echo [错误] 未检测到Docker
    echo 请先安装Docker Desktop: https://www.docker.com/products/docker-desktop
    pause
    exit /b 1
)

REM 检查Docker Compose是否安装
docker-compose --version >nul 2>&1
if errorlevel 1 (
    echo [错误] 未检测到Docker Compose
    pause
    exit /b 1
)

echo [成功] Docker环境检查通过
echo.

REM 检查环境变量文件
if not exist ".env" (
    echo [警告] 未找到.env文件，正在创建...
    if exist "env.example" (
        copy env.example .env >nul
        echo [成功] 已从env.example创建.env文件
        echo [警告] 请编辑.env文件配置生产环境变量！
        echo        特别是: MONGODB_URI, REDIS_HOST, REDIS_PASSWORD, JWT_SECRET
        pause
    ) else (
        echo [错误] 找不到env.example文件
        pause
        exit /b 1
    )
)

echo.
echo ==========================================
echo 开始构建和部署...
echo ==========================================
echo.

REM 构建Docker镜像
echo [信息] 正在构建Docker镜像...
docker-compose -f docker-compose.prod.yml build
if errorlevel 1 (
    echo [错误] Docker镜像构建失败
    pause
    exit /b 1
)

REM 停止旧容器
echo.
echo [信息] 正在停止旧容器...
docker-compose -f docker-compose.prod.yml down

REM 启动新容器
echo.
echo [信息] 正在启动服务...
docker-compose -f docker-compose.prod.yml up -d
if errorlevel 1 (
    echo [错误] 服务启动失败
    pause
    exit /b 1
)

REM 等待服务启动
echo.
echo [信息] 等待服务启动（30秒）...
timeout /t 30 /nobreak >nul

REM 检查容器状态
echo.
echo ==========================================
echo 服务状态检查
echo ==========================================
docker ps | findstr "voting-app-prod" >nul
if errorlevel 1 (
    echo [错误] 应用容器未运行
    echo 查看日志: docker-compose -f docker-compose.prod.yml logs app
    pause
    exit /b 1
) else (
    echo [成功] 应用容器运行中
)

echo.
echo ==========================================
echo 部署完成！
echo ==========================================
echo.
echo 常用命令:
echo   查看日志:     docker-compose -f docker-compose.prod.yml logs -f app
echo   停止服务:     docker-compose -f docker-compose.prod.yml down
echo   重启服务:     docker-compose -f docker-compose.prod.yml restart
echo   查看状态:     docker-compose -f docker-compose.prod.yml ps
echo.
echo 访问地址:
echo   应用地址:     http://localhost:3000
echo   健康检查:     http://localhost:3000/health
echo.
echo 提示:
echo   1. 确保防火墙已开放端口 3000
echo   2. 生产环境建议配置Nginx反向代理和SSL证书
echo   3. 建议使用云数据库服务（MongoDB和Redis）
echo.

pause

