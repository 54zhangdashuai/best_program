# MongoDB连接问题解决指南

## 🚨 问题描述
启动系统时出现错误：
```
MongoDB连接失败: MongooseServerSelectionError: connect ECONNREFUSED ::1:27017
```

## 🔍 问题原因
这个错误表示系统无法连接到MongoDB数据库，通常是因为：
1. **MongoDB服务没有启动**
2. **MongoDB没有安装**
3. **端口27017被占用**

## ⚡ 快速解决方案

### 方案1：运行诊断脚本（推荐）
```bash
node scripts/diagnose.js
```
这个脚本会自动检查所有问题并提供解决建议。

### 方案2：使用Docker（最简单）
如果您已安装Docker：
```bash
# 运行Docker启动脚本
scripts\start-with-docker.bat

# 或手动启动
docker run -d --name mongodb -p 27017:27017 mongo:latest
docker run -d --name redis -p 6379:6379 redis:latest
```

### 方案3：安装MongoDB
```bash
# 运行MongoDB安装脚本
scripts\install-mongodb-windows.bat
```

或手动安装：
1. 访问 https://www.mongodb.com/try/download/community
2. 下载MongoDB Community Server (Windows版本)
3. 运行安装程序，选择"Complete"安装
4. 安装时勾选"Install MongoDB as a Service"

## 🔧 手动启动MongoDB

### Windows系统
```cmd
# 方法1：启动MongoDB服务
net start MongoDB

# 方法2：手动启动（如果服务启动失败）
mongod --dbpath "C:\data\db"
```

### 创建数据目录（如果不存在）
```cmd
mkdir C:\data\db
```

## ✅ 验证连接

### 检查MongoDB是否运行
```bash
# 检查端口是否开放
netstat -an | findstr :27017

# 或使用诊断脚本
node scripts/diagnose.js
```

### 测试连接
```bash
# 使用mongo客户端测试
mongo --eval "db.runCommand('ping')"
```

## 🐳 Docker解决方案详细步骤

### 1. 安装Docker
- 下载Docker Desktop: https://www.docker.com/products/docker-desktop
- 安装并启动Docker

### 2. 启动数据库容器
```bash
# 启动MongoDB
docker run -d --name mongodb -p 27017:27017 mongo:latest

# 启动Redis  
docker run -d --name redis -p 6379:6379 redis:latest

# 检查容器状态
docker ps
```

### 3. 启动系统
```bash
npm start
```

## 🔄 常见问题解决

### 问题1：端口被占用
```bash
# 检查端口占用
netstat -ano | findstr :27017

# 结束占用进程（替换PID）
taskkill /PID <进程ID> /F
```

### 问题2：权限问题
- 以管理员身份运行命令提示符
- 或使用Docker方案避免权限问题

### 问题3：防火墙阻止
- 检查Windows防火墙设置
- 允许MongoDB和Redis通过防火墙

## 📋 完整检查清单

运行以下命令逐一检查：

```bash
# 1. 检查Node.js
node --version

# 2. 检查MongoDB安装
mongod --version

# 3. 检查MongoDB服务
net start MongoDB

# 4. 检查端口
netstat -an | findstr :27017

# 5. 运行系统诊断
node scripts/diagnose.js

# 6. 启动系统
npm start
```

## 🎯 推荐解决流程

1. **首先运行诊断**：`node scripts/diagnose.js`
2. **如果有Docker**：运行 `scripts\start-with-docker.bat`
3. **如果没有Docker**：运行 `scripts\install-mongodb-windows.bat`
4. **验证连接**：再次运行诊断脚本
5. **启动系统**：`npm start`

## 💡 预防措施

为避免以后出现此问题：
1. 将MongoDB设置为Windows服务自动启动
2. 或使用Docker Compose管理所有服务
3. 定期检查服务状态

## 📞 获取帮助

如果问题仍未解决：
1. 查看详细日志信息
2. 检查 `docs/使用指南.md`
3. 运行 `node scripts/diagnose.js` 获取详细诊断信息

---

**记住**：最简单的解决方案是使用Docker！运行 `scripts\start-with-docker.bat` 即可一键解决所有数据库问题。