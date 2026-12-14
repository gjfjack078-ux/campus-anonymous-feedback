# 校园回响

校园匿名交流与意见反馈平台。学生可以匿名发帖、参与话题讨论、给指定教师写信和投票。管理员可以回复信件、管理社区内容、发布公告及投票。超级管理员还可以批量导入学生和管理管理员账号。

## 本机运行

需要 Node.js 22.16 至 26，推荐使用项目 `.node-version` 指定的版本。Windows 可双击 `scripts\启动网站.bat`，或在项目目录运行：

```powershell
npm.cmd ci
npm.cmd start
```

依赖已安装时直接运行启动命令。macOS 或 Linux 使用 `npm`。

- 学生入口 [http://localhost:3000/login](http://localhost:3000/login)
- 管理员入口 [http://localhost:3000/admin/login](http://localhost:3000/admin/login)

本机新建数据库时，默认超管为 `admin / admin123`，学生默认初始密码为 `123456`。新账号首次登录须修改密码。使用已有数据库时沿用已有账号和密码。

## 腾讯云部署与更新

当前服务器通过 Nginx 提供 HTTPS，Node.js 由 `campus-echo.service` 管理。应用使用本机 SQLite，数据库、公开上传和私密附件统一保存在 `/var/lib/campus-echo/`。系统启动时会自动启动 Nginx、网站和备份计划。TLS 由 Certbot 自动续期。

### 从 Windows 发布更新

在项目根目录修改、验证并提交代码。执行以下命令将当前提交打包，通过 SSH 上传到服务器：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\tencent\update.ps1
```

脚本默认使用 `$env:USERPROFILE\.ssh\campus_echo_tencent`。可加 `-Commit <提交号>` 指定其他提交。服务器校验上传包、安装锁定依赖、在切换版本前备份数据，然后重启并探测 `/healthz`。健康检查失败时自动切回上一版代码。数据目录在应用目录之外，发布时不会被覆盖。

### 查看状态与备份

SSH 登录后执行：

```bash
sudo systemctl status campus-echo nginx
sudo journalctl -u campus-echo -n 100 --no-pager
sudo systemctl list-timers campus-echo-backup.timer snap.certbot.renew.timer
sudo /usr/local/sbin/campus-echo-backup
sudo ls -lh /var/backups/campus-echo/
```

备份每天北京时间 03:30 执行，保留约两周。每份归档含一致的 SQLite 副本、公开上传和信件附件。恢复前先停站，备份当前数据，验证归档中的 `data.db`，再在维护窗口恢复数据库和两类附件。恢复后应确保目录和文件由 `campus-echo` 用户拥有。证书和应用密钥分别保存在 `/etc/letsencrypt/` 与 `/etc/campus-echo/`。

## Render 免费部署

使用 Render Free Web Service 运行 Node.js，Neon Free 保存数据。应用继续使用 SQLite 执行业务操作。云端将 SQLite 快照和新增图片存在同一个 PostgreSQL 事务中，登录态也会随数据库保留。已验证权限后，应用通过既有 URL 读取图片。Render 实例的本地文件仅供运行期间使用。

### 1. 创建 Neon 项目

1. 在 [Neon 控制台](https://console.neon.tech/) 创建 **Free** 项目。项目名称可填 `campus-echo`，分支选 `main`，数据库可用默认的 `neondb`。地区选 `AWS Asia Pacific (Singapore)`。
2. 点击 **Connect**，选主分支及应用数据库，关闭 **Connection pooling**，复制完整的 PostgreSQL URL，保留 URL 自带的 SSL 参数和编码。它会作为 Render 的 `DATABASE_URL`。
3. 云端从空库开始时，直接前往下一节。如需迁移本机已有账号、内容和图片，请在首次启动 Render **之前**完成下方的「迁移现有数据」。

### 2. 创建 Render 服务

在 [Render 控制台](https://dashboard.render.com/) 选 **New → Web Service**，连接 GitHub，选择 `gjfjack078-ux/campus-anonymous-feedback`。

| 页面字段 | 填写内容 |
| --- | --- |
| Name | `campus-echo`，如已被占用可加自定义后缀 |
| Project | 留空，或选你已有的项目 |
| Language / Runtime | `Node` |
| Branch | `main` |
| Region | `Singapore` |
| Root Directory | 留空 |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Instance Type | `Free` |
| Health Check Path | `/healthz` |
| Auto-Deploy | `On Commit` |
| Pre-Deploy Command、Persistent Disk、Build Filters | 留空 |

在 **Environment Variables** 中新增：

| 键 | 值 |
| --- | --- |
| `DATABASE_URL` | Neon 的完整 PostgreSQL URL |
| `NODE_ENV` | `production` |
| `PORT` | `10000` |
| `TZ` | `Asia/Shanghai` |
| `SESSION_SECRET` | 使用 Render 的 Generate 生成，或复制下面命令的第 1 行输出 |
| `ADMIN_INITIAL_PASSWORD` | 复制下面命令的第 2 行输出。用于云端新建超管的首次登录 |
| `STUDENT_INITIAL_PASSWORD` | 复制下面命令的第 3 行输出。用于云端导入和重置学生账号，也可在「学生账号」管理页查看 |

Node.js 版本由 `.node-version` 固定，无需另设 `NODE_VERSION`。超管用户名默认为 `admin`。以下命令输出三个独立随机值，请妥善保存：

```powershell
node -e "for (let i = 0; i < 3; i++) console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

点击 **Deploy Web Service**。部署完成后，用 Render 分配的 HTTPS 地址测试 `/healthz`，从 `/admin/login` 进入后台，从 `/login` 进入学生端。

### 迁移现有数据（可选，首次部署前）

先关闭本机网站。使用 PowerShell 在项目目录安装依赖，然后执行以下命令。按提示粘贴 Neon URL 和准备填入 Render 的两项初始密码：

```powershell
npm.cmd ci
$env:DATABASE_URL = Read-Host 'Neon PostgreSQL URL'
$env:ADMIN_INITIAL_PASSWORD = Read-Host '云端管理员初始密码'
$env:STUDENT_INITIAL_PASSWORD = Read-Host '云端学生初始密码'
npm.cmd run import:cloud
Remove-Item Env:DATABASE_URL, Env:ADMIN_INITIAL_PASSWORD, Env:STUDENT_INITIAL_PASSWORD
```

导入会读取本机 SQLite 的一致副本和记录引用的图片、清除旧会话，并为仍使用公开默认密码的账号设置相应的云端初始密码。已经自设的密码保留。导入脚本仅在目标云库尚未初始化时写入，避免覆盖站点。源数据库和本机图片保留原样。

### 免费额度

建议使用未绑定付费方式的 Render 工作区，Neon 保持 Free。额度耗尽时，免费模式可能暂停服务或构建。Render 空闲约 15 分钟会休眠，首次访问需等待唤醒。Neon 的免费存储和计算额度适合低流量试用。应用会串行处理动态请求，数据库更新时传输压缩后的 SQLite 快照，图片按件存储。服务端共享资源及免费额度会限制活跃用户数和图片流量。

额度和休眠规则以官方说明为准。 [Render Free 说明](https://render.com/docs/free) · [Render 计费 FAQ](https://render.com/docs/faq#all-of-my-services-run-on-free-instances-can-i-still-be-billed) · [Neon Free 说明](https://neon.com/blog/neon-free-plan-1-gb-per-project)

## 文件与备份

| 路径 | 用途 |
| --- | --- |
| `server.js`、`middleware/`、`lib/`、`db/*.js`、`db/schema.sql` | 应用逻辑、数据库结构、云端存储 |
| `views/`、`public/` | 页面模板和静态资源 |
| `package.json`、`package-lock.json`、`.node-version` | 可重复安装的依赖和 Node.js 版本 |
| `scripts/` | 本机启停、备份、恢复出厂、登录页测试、云端导入和腾讯云部署脚本 |

GitHub 只需要提交上述代码和配置、`.gitignore`、`README.md`。本机数据库、用户上传、信件附件、`.env`、`node_modules/` 和备份留在本机。本机备份时先关闭网站，再运行 `scripts\备份数据.bat`。图片和附件需另外复制 `public/uploads/` 和 `db/letter-attachments/`。
