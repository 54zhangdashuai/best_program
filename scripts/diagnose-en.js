#!/usr/bin/env node

/**
 * System Diagnostic Script (English Version)
 * Check MongoDB and Redis connection status
 */

const { exec } = require('child_process');
const net = require('net');

console.log('System Diagnostic Tool for Annual Meeting Voting System');
console.log('====================================================\n');

// Check if port is open
function checkPort(host, port, name) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    
    socket.setTimeout(3000);
    
    socket.on('connect', () => {
      console.log(`✓ ${name} connection OK (${host}:${port})`);
      socket.destroy();
      resolve(true);
    });
    
    socket.on('timeout', () => {
      console.log(`✗ ${name} connection timeout (${host}:${port})`);
      socket.destroy();
      resolve(false);
    });
    
    socket.on('error', () => {
      console.log(`✗ ${name} connection failed (${host}:${port})`);
      resolve(false);
    });
    
    socket.connect(port, host);
  });
}

// Check if command exists
function checkCommand(command, name) {
  return new Promise((resolve) => {
    exec(`${command} --version`, (error) => {
      if (error) {
        console.log(`✗ ${name} not installed or not in PATH`);
        resolve(false);
      } else {
        console.log(`✓ ${name} installed`);
        resolve(true);
      }
    });
  });
}

// Check Docker container
function checkDockerContainer(containerName) {
  return new Promise((resolve) => {
    exec(`docker ps --filter "name=${containerName}" --format "{{.Names}}"`, (error, stdout) => {
      if (error) {
        console.log(`✗ Docker not installed or not accessible`);
        resolve(false);
      } else if (stdout.trim().includes(containerName)) {
        console.log(`✓ Docker container ${containerName} is running`);
        resolve(true);
      } else {
        console.log(`✗ Docker container ${containerName} not running`);
        resolve(false);
      }
    });
  });
}

async function diagnose() {
  console.log('Checking required software...\n');
  
  // Check Node.js
  const hasNode = await checkCommand('node', 'Node.js');
  
  // Check npm
  const hasNpm = await checkCommand('npm', 'npm');
  
  console.log('\nChecking database software...\n');
  
  // Check MongoDB
  const hasMongoDB = await checkCommand('mongod', 'MongoDB');
  
  // Check Redis
  const hasRedis = await checkCommand('redis-server', 'Redis');
  
  // Check Docker
  const hasDocker = await checkCommand('docker', 'Docker');
  
  console.log('\nChecking service connections...\n');
  
  // Check MongoDB connection
  const mongoConnected = await checkPort('localhost', 27017, 'MongoDB');
  
  // Check Redis connection
  const redisConnected = await checkPort('localhost', 6379, 'Redis');
  
  console.log('\nChecking Docker containers...\n');
  
  if (hasDocker) {
    await checkDockerContainer('mongodb');
    await checkDockerContainer('redis');
  }
  
  console.log('\n====================================================');
  console.log('DIAGNOSTIC SUMMARY');
  console.log('====================================================\n');
  
  if (hasNode && hasNpm) {
    console.log('✓ Node.js environment OK');
  } else {
    console.log('✗ Node.js environment has issues');
  }
  
  if (mongoConnected && redisConnected) {
    console.log('✓ Database connections OK, system ready to start');
    console.log('\nStart command: npm start');
  } else {
    console.log('✗ Database connection issues');
    console.log('\nSOLUTIONS:');
    
    if (!mongoConnected) {
      console.log('\nMongoDB Solutions:');
      if (hasMongoDB) {
        console.log('   1. Start MongoDB service: net start MongoDB (Windows)');
        console.log('   2. Or start manually: mongod --dbpath C:\\data\\db');
      } else if (hasDocker) {
        console.log('   1. Use Docker: docker run -d -p 27017:27017 --name mongodb mongo');
        console.log('   2. Or run script: scripts\\start-with-docker.bat');
      } else {
        console.log('   1. Install MongoDB: https://www.mongodb.com/try/download/community');
        console.log('   2. Or install Docker: https://www.docker.com/products/docker-desktop');
        console.log('   3. Or run script: scripts\\install-mongodb-windows.bat');
      }
    }
    
    if (!redisConnected) {
      console.log('\nRedis Solutions:');
      if (hasRedis) {
        console.log('   1. Start Redis service: redis-server');
      } else if (hasDocker) {
        console.log('   1. Use Docker: docker run -d -p 6379:6379 --name redis redis');
        console.log('   2. Or run script: scripts\\start-with-docker.bat');
      } else {
        console.log('   1. Recommended: Use Docker to install Redis');
        console.log('   2. Or download Redis for Windows');
      }
    }
    
    console.log('\nQuick solution scripts:');
    console.log('   scripts\\install-mongodb-windows.bat  - Install MongoDB');
    console.log('   scripts\\start-with-docker.bat        - Start with Docker');
    console.log('   scripts\\start-test-mode.bat          - Test mode (memory DB)');
  }
  
  console.log('\nMore help: docs/usage-guide.md');
}

// Run diagnostic
diagnose().catch(error => {
  console.error('Error during diagnosis:', error.message);
});