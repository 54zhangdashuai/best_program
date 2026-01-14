@echo off
echo ================================
echo 测试模式启动（使用内存数据库）
echo ================================

echo.
echo [提示] 此模式使用内存数据库，仅用于测试
echo 数据在服务器重启后会丢失
echo.

:: 设置测试环境变量
set NODE_ENV=test
set USE_MEMORY_DB=true

echo 正在安装测试依赖...
npm install

echo.
echo 正在启动测试模式...
npm test

echo.
echo 如需启动服务器（测试模式）：
echo set NODE_ENV=test
echo set USE_MEMORY_DB=true  
echo npm start

pause