# 极简 Git 自动部署指南

本指南为您提供一套最简单的开发流程：**本地写代码 -> 推送 -> 云端一键更新**。

## 🔍 问题诊断：为什么之前无法登录？

您在云端无法登录的原因是：**Docker 容器没有读取到您在 `.env` 中设置的密码**。
即使您在服务器的 `.env` 文件里改了密码，但由于 `docker-compose.prod.yml` 之前忘记把这个变量传给程序，程序依然在使用默认密码 `54zds`。

**我已经帮您修复了这个问题**。下次更新后，您的自定义密码就会生效。

---

## 🚀 极简工作流

### 1. 本地开发 (Local)

当您在本地完成代码修改后，只需三步提交：

```bash
# 1. 添加修改
git add .

# 2. 提交说明
git commit -m "更新说明"

# 3. 推送到远程仓库
git push
```

### 2. 云端更新 (Server)

登录您的服务器，进入项目目录，执行我为您准备好的**一键更新脚本**：

```bash
# 首次使用前，请给脚本添加执行权限（只需执行一次）
chmod +x scripts/deploy_update.sh

# === 以后每次更新只需执行这一行 ===
./scripts/deploy_update.sh
```

---

## 🛠️ 首次配置检查（必读）

为了确保这套流程能跑通，请在服务器上检查 `.env` 文件是否包含以下配置：

```ini
:q
# 编辑配置文件
nano .env
```

确保添加了这两行（如果想用自定义密码）：

```ini
ADMIN_PASSWORD=您的自定义密码
ADMIN_AUTH_SECRET=随便写一长串字符用于加密
```

如果不设置，默认密码是 `54zds`。

---

## ❓ 常见问题

**Q: 脚本执行时提示 `Permission denied`？**
A: 请执行 `chmod +x scripts/deploy_update.sh` 给脚本赋予执行权限。

**Q: 更新后还是无法登录？**
A:

1. 确认 `.env` 里的 `ADMIN_PASSWORD` 是否正确。
2. 尝试使用无痕模式浏览器访问（排除本地缓存干扰）。
3. 如果还没生效，可以强制重启：`docker-compose -f docker-compose.prod.yml restart app`。
