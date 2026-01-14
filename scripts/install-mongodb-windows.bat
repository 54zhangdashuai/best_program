@echo off
echo ================================
echo MongoDB 安装和启动脚本 (Windows)
echo ================================

echo.
echo 正在检查MongoDB是否已安装...

:: 检查MongoDB是否已安装
mongod --version >nul 2>&1
if %errorlevel% equ 0 (
    echo [成功] MongoDB 已安装
    goto :start_mongodb
)

echo [提示] MongoDB 未安装，请按照以下步骤安装：
echo.
echo 1. 访问 https://www.mongodb.com/try/download/community
echo 2. 下载 MongoDB Community Server (Windows)
echo 3. 运行安装程序，选择 "Complete" 安装
echo 4. 安装时勾选 "Install MongoDB as a Service"
echo 5. 安装完成后重新运行此脚本
echo.
pause
exit /b 1

:start_mongodb
echo.
echo 正在启动MongoDB服务...

:: 尝试启动MongoDB服务
net start MongoDB >nul 2>&1
if %errorlevel% equ 0 (
    echo [成功] MongoDB 服务已启动
    goto :check_connection
)

:: 如果服务启动失败，尝试手动启动
echo [提示] 正在尝试手动启动MongoDB...
start /B mongod --dbpath "C:\data\db" >nul 2>&1

timeout /t 3 >nul

:check_connection
echo.
echo 正在测试MongoDB连接...

:: 测试连接
mongo --eval "db.runCommand('ping')" >nul 2>&1
if %errorlevel% equ 0 (
    echo [成功] MongoDB 连接正常
    echo.
    echo 现在可以启动年会投票系统了：
    echo npm start
) else (
    echo [错误] MongoDB 连接失败
    echo.
    echo 请检查：
    echo 1. MongoDB 服务是否正在运行
    echo 2. 端口 27017 是否被占用
    echo 3. 防火墙设置是否阻止连接
)

echo.
pause