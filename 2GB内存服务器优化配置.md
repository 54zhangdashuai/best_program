# 2GB内存服务器优化配置指南

## ✅ 您的配置情况

- **物理内存**: 2GB
- **虚拟内存(Swap)**: 4GB
- **总可用内存**: 约6GB
- **Docker**: 已安装 ✅

**结论**: 可以运行，但需要优化配置！

---

## ⚠️ 重要提醒

### Swap内存的性能影响

Swap是硬盘空间模拟的内存，**速度比物理内存慢很多**（约100-1000倍）。

**影响:**
- ✅ 可以防止系统崩溃（内存不足时）
- ⚠️ 频繁使用Swap会导致性能下降
- ⚠️ 数据库操作可能变慢

**建议:**
1. **优先使用云数据库**（MongoDB和Redis），减轻服务器压力
2. 如果必须本地运行数据库，需要限制内存使用

---

## 🚀 部署方案选择

### 方案A: 使用云数据库（推荐，性能最好）

**架构:**
- 服务器: 只运行应用容器（约500MB-1GB内存）
- MongoDB: 使用腾讯云/阿里云云数据库
- Redis: 使用腾讯云/阿里云云数据库

**优点:**
- ✅ 性能最好（不占用服务器内存）
- ✅ 自动备份，数据安全
- ✅ 高可用，稳定可靠

**内存占用:**
- 应用容器: ~500MB-1GB
- 系统: ~500MB
- **总计: ~1.5GB**（完全够用！）

---

### 方案B: 本地运行所有服务（可行但需优化）

**架构:**
- 服务器: 运行应用 + MongoDB + Redis（都在Docker中）

**内存分配建议:**
- 应用容器: 512MB
- MongoDB: 512MB（限制）
- Redis: 256MB（限制）
- 系统: 500MB
- **总计: ~1.8GB**（接近物理内存上限）

**需要配置内存限制！**

---

## 📋 优化配置步骤

### 步骤1: 检查Swap是否生效

```bash
# 查看内存和Swap使用情况
free -h

# 应该看到类似输出:
#               total        used        free      shared  buff/cache   available
# Mem:           1.9Gi       200Mi       1.2Gi        10Mi       500Mi       1.5Gi
# Swap:          4.0Gi          0B       4.0Gi
```

### 步骤2: 优化Docker内存限制

创建优化的docker-compose配置（如果使用本地数据库）:

```yaml
# docker-compose.lowmem.yml
version: '3.8'

services:
  mongodb:
    image: mongo:7.0
    mem_limit: 512m  # 限制MongoDB内存
    memswap_limit: 1g  # Swap限制
    # ... 其他配置

  redis:
    image: redis:7-alpine
    mem_limit: 256m  # 限制Redis内存
    memswap_limit: 512m
    # ... 其他配置

  app:
    build:
      context: .
      dockerfile: Dockerfile
    mem_limit: 512m  # 限制应用内存
    memswap_limit: 1g
    # ... 其他配置
```

---

## 💡 推荐配置（2GB物理内存）

### 最佳方案: 应用 + 云数据库

**环境变量配置 (.env):**

```env
# 应用配置
NODE_ENV=production
PORT=3000

# 使用云数据库MongoDB（推荐）
MONGODB_URI=mongodb://用户名:密码@云数据库地址:27017/数据库名?authSource=admin

# 使用云数据库Redis（推荐）
REDIS_HOST=云Redis地址
REDIS_PORT=6379
REDIS_PASSWORD=你的Redis密码

# Node.js内存限制（防止OOM）
NODE_OPTIONS=--max-old-space-size=512
```

**优点:**
- 服务器只运行应用，内存占用小
- 数据库性能不受影响
- 数据更安全（自动备份）

---

## 🔍 监控内存使用

部署后，定期检查内存使用:

```bash
# 查看系统内存
free -h

# 查看Docker容器内存使用
docker stats

# 查看具体容器
docker stats voting-app-prod
```

**如果Swap使用率超过50%，建议:**
1. 升级服务器内存（推荐）
2. 或迁移数据库到云服务

---

## ✅ 总结

**您的配置（2GB + 4GB Swap）:**
- ✅ **可以运行**（使用云数据库方案）
- ⚠️ **勉强运行**（本地数据库方案，需要优化）
- 💡 **推荐**: 使用云数据库，服务器只运行应用

**下一步**: 上传代码并部署！

