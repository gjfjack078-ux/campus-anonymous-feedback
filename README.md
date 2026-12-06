# 校园回响

校园匿名交流与意见反馈平台。学生可以匿名发帖、参与话题讨论、给指定教师写信和投票。管理员可以回复信件、管理社区内容、发布公告及投票。超级管理员还可以批量导入学生和管理管理员账号。

## 启动方式

需要 Node.js 22.5 或更高版本，应用使用 Node.js 自带的 SQLite。

在 Windows 上，双击 `scripts\启动网站.bat`。脚本会在缺少依赖时联网安装，并在启动后打开浏览器。也可以在项目目录中运行：

```powershell
npm.cmd ci
npm.cmd start
```

依赖已安装时，可以直接运行启动命令。在 macOS 或 Linux 上，将 `npm.cmd` 换成 `npm`。

- 学生入口：[http://localhost:3000/login](http://localhost:3000/login)
- 管理员入口：[http://localhost:3000/admin/login](http://localhost:3000/admin/login)

新建数据库时，系统创建默认超级管理员，账号为 `admin`，初始密码为 `admin123`。使用现有数据库时，请使用已有账号和密码。学生账号由超级管理员导入，初始密码为 `123456`。新账号首次登录需要修改密码。

## 项目文件

| 路径 | 用途 |
| --- | --- |
| `server.js`、`middleware/`、`lib/` | 服务入口、权限检查和业务逻辑 |
| `views/`、`public/` | EJS 页面、静态资源和公开上传文件 |
| `db/` | SQLite 初始化、会话存储、数据库和信件附件 |
| `package.json`、`package-lock.json` | 依赖声明和锁定版本 |
| `scripts/` | 启动、关闭、重启、查看状态、备份、恢复出厂，以及生成或清理展示数据 |
| `node_modules/` | 本机已安装的运行依赖 |

现有数据保存在 `db/data.db`。SQLite 管理同目录下的 `data.db-wal` 和 `data.db-shm`。备份时先关闭网站，再运行 `scripts\备份数据.bat`。脚本会把数据库副本写入 `backups/`，上传图片和信件附件需要另外复制 `public/uploads/` 和 `db/letter-attachments/`。
