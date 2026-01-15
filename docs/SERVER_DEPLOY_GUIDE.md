# 年会投票系统 - 完整服务器部署指南

本指南将帮助您将包含最新修复的投票系统部署到您的服务器上。

---

## 🛠️ 第一步：准备文件

您可以使用 **Git**（推荐）或 SCP 手动上传代码到服务器。

### 方法 A：使用 Git（推荐，方便后续更新）

#### 1. 在本地电脑准备仓库
如果您的项目还没有 Git 仓库，请执行：

```bash
# 初始化仓库
git init

# 添加所有文件（.gitignore 会自动排除敏感文件和垃圾文件）
git add .

# 提交代码
git commit -m "Initial deploy"

# 关联远程仓库（如果您有 GitHub/Gitee 等远程仓库）
# git remote add origin https://github.com/您的用户名/仓库名.git
# git push -u origin main
```

#### 2. 在服务器上拉取代码
登录到服务器，确保已安装 Git：

```bash
# 安装 Git (Ubuntu/Debian)
apt update && apt install git -y

# 克隆仓库（如果您推送到了远程）
git clone https://github.com/您的用户名/仓库名.git annual-meeting-voting

# 或者，如果您没有远程仓库，可以在服务器创建一个裸仓库作为中转（高级用法），
# 或者直接使用 SCP 上传整个目录（见方法 B）。
```

### 方法 B：手动上传（SCP）

如果您的服务器 IP 是 `1.2.3.4`，用户名是 `root`，可以使用 SCP 命令：

```powershell
# 在项目根目录下打开 PowerShell 执行
# 将当前目录下的文件上传到服务器的 /root/annual-meeting-voting 目录
scp -r src scripts package.json package-lock.json tsconfig.json Dockerfile docker-compose.prod.yml env.example root@1.2.3.4:/root/annual-meeting-voting
```

---

## ⚙️ 第二步：服务器端配置

登录到您的服务器：
```bash
ssh root@1.2.3.4
cd /root/annual-meeting-voting
```

### 1. 创建配置文件
复制模板并编辑 `.env` 文件：

```bash
cp env.example .env
nano .env
```

### 2. 修改关键配置
在 nano 编辑器中，重点修改以下几项（使用方向键移动，修改后按 `Ctrl+O` 保存，`Enter` 确认，`Ctrl+X` 退出）：

```ini
# --- 必须修改 ---
NODE_ENV=production

# 数据库配置（Docker 内部互联，通常保持默认即可）
MONGODB_URI=mongodb://mongodb:27017/annual-meeting-voting
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=redis123

# 安全配置（务必修改为随机字符串！）
JWT_SECRET=这里写一串很长的随机字符用于加密
SESSION_SECRET=这里写另一串随机字符

# 跨域配置（修改为您的实际域名或IP）
CORS_ORIGIN=http://您的服务器IP:3000
```

---

## 🚀 第三步：启动服务

使用 Docker Compose 一键构建并启动所有服务（数据库 + 应用）。

```bash
# 构建并后台启动
# 注意：这里使用 docker-compose.prod.yml 文件
docker-compose -f docker-compose.prod.yml up -d --build
```

此命令会自动：
1. 下载 MongoDB 和 Redis 镜像
2. 根据 `Dockerfile` 编译您的 Node.js 代码
3. 启动所有容器并建立网络连接

---

## ✅ 第四步：验证状态

### 1. 检查容器状态
```bash
docker-compose -f docker-compose.prod.yml ps
```
您应该看到 `voting-app-prod`, `voting-mongodb-prod`, `voting-redis-prod` 状态均为 `Up`。

### 2. 查看日志
如果启动失败，可以通过日志排查：
```bash
# 查看应用日志
docker-compose -f docker-compose.prod.yml logs -f app
```

### 3. 访问测试
在浏览器中访问：`http://您的服务器IP:3000/health`
如果返回 `OK` 或状态码 200，说明服务运行正常。

---

## 🔄 常用维护命令

**停止服务：**
```bash
docker-compose -f docker-compose.prod.yml down
```

**更新代码后重新部署：**
1. 获取新代码：
   - 如果使用 Git: `git pull`
   - 如果使用 SCP: 重新上传文件
2. 执行：
```bash
docker-compose -f docker-compose.prod.yml up -d --build
```

**备份数据库：**
```bash
# 备份 MongoDB 到当前目录
docker exec voting-mongodb-prod mongodump --archive --gzip > db_backup_$(date +%F).gz
```
