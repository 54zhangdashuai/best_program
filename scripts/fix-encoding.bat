@echo off
echo ================================
echo 修复Windows终端中文乱码问题
echo ================================

echo.
echo 正在设置终端编码为UTF-8...
chcp 65001

echo.
echo 正在测试中文显示...
echo 测试中文：你好世界！
echo 测试符号：✅ ❌ 📱 🔧 💡

echo.
echo 如果上面的中文和符号显示正常，说明修复成功！
echo.

echo 现在可以正常运行系统诊断：
echo node scripts/diagnose.js
echo.

echo 如果要永久修复，请按照以下步骤：
echo 1. 右键点击PowerShell标题栏
echo 2. 选择"属性"
echo 3. 在"选项"标签页中，勾选"使用旧版控制台"
echo 4. 重启PowerShell
echo.

pause