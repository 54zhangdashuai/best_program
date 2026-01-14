@echo off
echo ================================
echo 使用Docker启动数据库服务
echo ================================

echo.
echo 正在检查Docker是否安装...

docker --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] Docker 未安装
    echo 请先安装 Docker Desktop: https://www.docker.com/products/docker-desktop
    pause
    exit /b 1
)

echo [成功] Docker 已安装

echo.
echo 正在启动MongoDB容器...
docker run -d --name mongodb -p 27017:27017 mongo:latest
if %errorlevel% neq 0 (
    echo [提示] MongoDB容器可能已存在，正在启动...
    docker start mongodb
)

echo.
echo 正在启动Redis容器...
docker run -d --name redis -p 6379:6379 redis:latest
if %errorlevel% neq 0 (
    echo [提示] Redis容器可能已存在，正在启动...
    docker start redis
)

echo.
echo 等待数据库服务启动...
timeout /t 10

echo.
echo 正在检查服务状态...
docker ps --filter "name=mongodb" --filter "name=redis"

echo.
echo ================================
echo 数据库服务已启动！
echo ================================
echo.
echo MongoDB: localhost:27017
echo Redis: localhost:6379
echo.
echo 现在可以启动年会投票系统：
echo npm start
echo.
pause