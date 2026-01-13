#!/usr/bin/env node

/**
 * 年会投票系统演示脚本
 * 展示如何使用系统的主要功能
 */

const axios = require('axios');
const fs = require('fs');

const BASE_URL = 'http://localhost:3000';

async function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function checkServerHealth() {
  try {
    console.log('🔍 检查服务器状态...');
    const response = await axios.get(`${BASE_URL}/health`);
    console.log('✅ 服务器运行正常');
    console.log(`   状态: ${response.data.status}`);
    return true;
  } catch (error) {
    console.log('❌ 服务器未启动或连接失败');
    console.log('   请先启动服务器: npm start');
    return false;
  }
}

async function demonstrateQRCodeGeneration() {
  console.log('\n📱 演示二维码生成功能...');
  
  // 使用示例会话ID
  const sessionId = '507f1f77bcf86cd799439011';
  
  try {
    // 生成投票二维码 (JSON格式)
    console.log('   生成投票二维码...');
    const votingQR = await axios.get(`${BASE_URL}/api/v1/qrcode/voting/${sessionId}`);
    console.log('   ✅ 投票二维码生成成功');
    console.log(`   📱 投票链接: ${votingQR.data.data.url}`);
    
    // 生成结果查看二维码
    console.log('   生成结果查看二维码...');
    const resultsQR = await axios.get(`${BASE_URL}/api/v1/qrcode/results/${sessionId}`);
    console.log('   ✅ 结果二维码生成成功');
    console.log(`   📊 结果链接: ${resultsQR.data.data.url}`);
    
    // 生成管理后台二维码
    console.log('   生成管理后台二维码...');
    const adminQR = await axios.get(`${BASE_URL}/api/v1/qrcode/admin/${sessionId}`);
    console.log('   ✅ 管理二维码生成成功');
    console.log(`   ⚙️  管理链接: ${adminQR.data.data.url}`);
    
    // 批量生成二维码
    console.log('   批量生成所有二维码...');
    const allQR = await axios.get(`${BASE_URL}/api/v1/qrcode/session/${sessionId}/all`);
    console.log('   ✅ 批量生成成功');
    
    // 获取二维码统计
    console.log('   获取二维码统计...');
    const stats = await axios.get(`${BASE_URL}/api/v1/qrcode/stats`);
    console.log(`   📈 缓存的二维码数量: ${stats.data.data.totalCached}`);
    
  } catch (error) {
    if (error.response) {
      console.log(`   ❌ 请求失败: ${error.response.status} ${error.response.statusText}`);
      console.log(`   错误信息: ${error.response.data.error?.message || '未知错误'}`);
    } else {
      console.log(`   ❌ 网络错误: ${error.message}`);
    }
  }
}

async function demonstrateImageGeneration() {
  console.log('\n🖼️  演示图片格式二维码生成...');
  
  const sessionId = '507f1f77bcf86cd799439011';
  
  try {
    // 生成PNG格式的投票二维码
    console.log('   生成PNG格式投票二维码...');
    const response = await axios.get(
      `${BASE_URL}/api/v1/qrcode/voting/${sessionId}?format=png&width=300`,
      { responseType: 'arraybuffer' }
    );
    
    // 保存图片文件
    const filename = 'voting-qr-demo.png';
    fs.writeFileSync(filename, response.data);
    console.log(`   ✅ 二维码图片已保存: ${filename}`);
    console.log('   📱 您可以用手机扫描这个二维码文件');
    
  } catch (error) {
    console.log(`   ❌ 图片生成失败: ${error.message}`);
  }
}

async function demonstrateAPIUsage() {
  console.log('\n🔧 演示API使用方法...');
  
  console.log('\n   📋 可用的API端点:');
  console.log('   GET  /                           - 系统信息');
  console.log('   GET  /health                     - 健康检查');
  console.log('   GET  /api/v1/qrcode/voting/:id   - 生成投票二维码');
  console.log('   GET  /api/v1/qrcode/results/:id  - 生成结果二维码');
  console.log('   GET  /api/v1/qrcode/admin/:id    - 生成管理二维码');
  console.log('   GET  /api/v1/qrcode/session/:id/all - 批量生成二维码');
  console.log('   GET  /api/v1/qrcode/stats         - 二维码统计');
  console.log('   DELETE /api/v1/qrcode/session/:id/cache - 清除缓存');
  
  console.log('\n   📝 使用示例:');
  console.log('   # 生成JSON格式二维码');
  console.log(`   curl "${BASE_URL}/api/v1/qrcode/voting/507f1f77bcf86cd799439011"`);
  
  console.log('\n   # 生成PNG图片二维码');
  console.log(`   curl "${BASE_URL}/api/v1/qrcode/voting/507f1f77bcf86cd799439011?format=png" --output qr.png`);
  
  console.log('\n   # 自定义尺寸');
  console.log(`   curl "${BASE_URL}/api/v1/qrcode/voting/507f1f77bcf86cd799439011?width=500"`);
}

async function main() {
  console.log('🎉 年会投票系统功能演示');
  console.log('================================');
  
  // 检查服务器状态
  const isServerRunning = await checkServerHealth();
  if (!isServerRunning) {
    return;
  }
  
  await delay(1000);
  
  // 演示二维码生成
  await demonstrateQRCodeGeneration();
  
  await delay(1000);
  
  // 演示图片生成
  await demonstrateImageGeneration();
  
  await delay(1000);
  
  // 演示API使用
  await demonstrateAPIUsage();
  
  console.log('\n🎊 演示完成！');
  console.log('\n💡 提示:');
  console.log('   1. 确保 MongoDB 和 Redis 服务正在运行');
  console.log('   2. 查看生成的 voting-qr-demo.png 文件');
  console.log('   3. 使用手机扫描二维码测试功能');
  console.log('   4. 查看详细使用指南: docs/使用指南.md');
}

// 运行演示
main().catch(error => {
  console.error('演示过程中发生错误:', error.message);
  process.exit(1);
});