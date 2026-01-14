#!/usr/bin/env node

/**
 * 系统诊断脚本
 * 检查MongoDB和Redis连接状态
 */

const { exec } = require('child_process');
const net = require('net');

console.log('🔍 年会投票系统诊断工具');
console.log('================================\n');

// 检查端口是否开放
function checkPort(host, port, name) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    
    socket.setTimeout(3000);
    
    socket.on('connect', () => {
      console.log(`✅ ${name} 连接正常 (${host}:${port})`);
      socket.destroy();
      resolve(true);
    });
    
    socket.on('timeout', () => {
      console.log(`❌ ${name} 连接超时 (${host}:${port})`);
      socket.destroy();
      resolve(false);
    });
    
    socket.on('error', () => {
      console.log(`❌ ${name} 连接失败 (${host}:${port})`);
      resolve(false);
    });
    
    socket.connect(port, host);
  });
}

// 检查命令是否存在
function checkCommand(command, name) {
  return new Promise((resolve) => {
    exec(`${command} --version`, (error) => {
      if (error) {
        console.log(`❌ ${name} 未安装或不在PATH中`);
        resolve(false);
      } else {
        console.log(`✅ ${name} 已安装`);
        resolve(true);
      }
    });
  });
}

// 检查Docker容器
function checkDockerContainer(containerName) {
  return new Promise((resolve) => {
    exec(`docker ps --filter "name=${containerName}" --format "{{.Names}}"`, (error, stdout) => {
      if (error) {
        console.log(`❌ Docker 未安装或无法访问`);
        resolve(false);
      } else if (stdout.trim().includes(containerName)) {
        console.log(`✅ Docker容器 ${containerName} 正在运行`);
        resolve(true);
      } else {
        console.log(`❌ Docker容器 ${containerName} 未运行`);
        resolve(false);
      }
    });
  });
}

async function diagnose() {
  console.log('📋 检查必需软件...\n');
  
  // 检查Node.js
  const hasNode = await checkCommand('node', 'Node.js');
  
  // 检查npm
  const hasNpm = await checkCommand('npm', 'npm');
  
  console.log('\n📋 检查数据库软件...\n');
  
  // 检查MongoDB
  const hasMongoDB = await checkCommand('mongod', 'MongoDB');
  
  // 检查Redis
  const hasRedis = await checkCommand('redis-server', 'Redis');
  
  // 检查Docker
  const hasDocker = await checkCommand('docker', 'Docker');
  
  console.log('\n📋 检查服务连接...\n');
  
  // 检查MongoDB连接
  const mongoConnected = await checkPort('localhost', 27017, 'MongoDB');
  
  // 检查Redis连接
  const redisConnected = await checkPort('localhost', 6379, 'Redis');
  
  console.log('\n📋 检查Docker容器...\n');
  
  if (hasDocker) {
    await checkDockerContainer('mongodb');
    await checkDockerContainer('redis');
  }
  
  console.log('\n================================');
  console.log('📊 诊断结果总结');
  console.log('================================\n');
  
  if (hasNode && hasNpm) {
    console.log('✅ Node.js 环境正常');
  } else {
    console.log('❌ Node.js 环境有问题');
  }
  
  if (mongoConnected && redisConnected) {
    console.log('✅ 数据库连接正常，可以启动系统');
    console.log('\n🚀 启动命令: npm start');
  } else {
    console.log('❌ 数据库连接有问题');
    console.log('\n💡 解决方案:');
    
    if (!mongoConnected) {
      console.log('\n📦 MongoDB 解决方案:');
      if (hasMongoDB) {
        console.log('   1. 启动MongoDB服务: net start MongoDB (Windows)');
        console.log('   2. 或手动启动: mongod --dbpath C:\\data\\db');
      } else if (hasDocker) {
        console.log('   1. 使用Docker启动: docker run -d -p 27017:27017 --name mongodb mongo');
        console.log('   2. 或运行脚本: scripts\\start-with-docker.bat');
      } else {
        console.log('   1. 安装MongoDB: https://www.mongodb.com/try/download/community');
        console.log('   2. 或安装Docker: https://www.docker.com/products/docker-desktop');
        console.log('   3. 或运行脚本: scripts\\install-mongodb-windows.bat');
      }
    }
    
    if (!redisConnected) {
      console.log('\n📦 Redis 解决方案:');
      if (hasRedis) {
        console.log('   1. 启动Redis服务: redis-server');
      } else if (hasDocker) {
        console.log('   1. 使用Docker启动: docker run -d -p 6379:6379 --name redis redis');
        console.log('   2. 或运行脚本: scripts\\start-with-docker.bat');
      } else {
        console.log('   1. 推荐使用Docker安装Redis');
        console.log('   2. 或下载Redis for Windows');
      }
    }
    
    console.log('\n🔧 快速解决脚本:');
    console.log('   scripts\\install-mongodb-windows.bat  - 安装MongoDB');
    console.log('   scripts\\start-with-docker.bat        - 使用Docker启动');
    console.log('   scripts\\start-test-mode.bat          - 测试模式（内存数据库）');
  }
  
  console.log('\n📚 更多帮助: docs\\使用指南.md');
}

// 运行诊断
diagnose().catch(error => {
  console.error('诊断过程中发生错误:', error.message);
});