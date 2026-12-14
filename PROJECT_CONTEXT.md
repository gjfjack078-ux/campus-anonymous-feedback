# PROJECT_CONTEXT.md｜校园回响 开发上下文

> 用途：让后续开发（含 AI 协作）在最短时间内恢复项目上下文。
> 基线：Git 提交 `0e378f1`（2026-12-14）+ 工作区 7 个未提交文件；记录时间 2026-12-15。
> 与 `PROJECT_OVERVIEW.md` 的关系：后者是 2026-12-11 基线 `fa5abaf` 的**功能审计报告**（B01–B22 编号证据），内容详尽但已落后两个提交；本文以**当前代码 + 本次隔离运行实测**为准，冲突时以本文为准。

---

## 1. 一句话定位

以学校学号名单为准入的**封闭式**校园平台：学生匿名发帖交流、给指定教师写私密信件、参加站内投票；管理员治理内容、发公告、回信、建投票；超级管理员额外管学生名单与管理员账号。

- 无自助注册，账号由超管批量导入。
- 「匿名」只是**展示层**：库里始终保留 `user_id`，展示时用发帖当时保存的 `display_name` + `avatar_key` 快照。
- 单体 SSR，无前端构建管线，无打包器，无 TypeScript。

---

## 2. 技术栈与运行方式

| 项 | 实际使用 |
| --- | --- |
| 运行时 | Node.js（`.node-version` = 24.22.1；`package.json` engines `>=22.16 <27`；本机实测 v26.13.0 可跑） |
| 框架 | Express 4 + EJS 服务端渲染 |
| 数据库 | **`node:sqlite`（内置，同步 API `DatabaseSync`）**，WAL + 外键 + `busy_timeout=5000` |
| 会话 | `express-session` + **自研 SQLite Store**（`db/session-store.js`），cookie HttpOnly / SameSite=Lax / maxAge **1 天** / 生产 Secure |
| 密码 | `bcryptjs`（cost 10） |
| 上传 | `multer`（磁盘存储 + 文件头魔数校验）；名单导入用内存存储 |
| 表格 | `xlsx`（SheetJS，从 cdn.sheetjs.com 安装）+ `iconv-lite`（CSV UTF-8/GBK 自动识别） |
| 云模式 | 可选 `pg` + Neon PostgreSQL（`db/cloud-storage.js`），把 SQLite 快照与图片存云端 |
| 依赖安装 | `npm ci`（Windows 用 `npm.cmd ci`） |

### 启动 / 停止

```powershell
npm.cmd start              # 等价 node server.js，默认 0.0.0.0:3000
```

或双击 `scripts\启动网站.bat`（会自动装依赖、等端口就绪后开浏览器）。其余脚本：`关闭网站.bat`、`重启网站.bat`、`查看状态.bat`、`备份数据.bat`、`恢复出厂.bat`（调用 `scripts/reset-to-factory.ps1`）。

### 关键环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` / `HOST` | 3000 / `0.0.0.0` | 监听地址 |
| `DATA_DIR` | 无（用项目内路径） | **同时决定** `data.db`、`uploads/`、`letter-attachments/` 的位置；做隔离测试就靠它 |
| `SESSION_SECRET` | dev 固定串 | 生产**强制 ≥32 字符**，否则启动即抛错 |
| `ADMIN_INITIAL_PASSWORD` | `admin123` | 生产强制 ≥6 字符；新库首次启动用它建超管 `admin` |
| `STUDENT_INITIAL_PASSWORD` | `123456` | 生产强制 ≥6 字符；导入/重置学生用 |
| `DATABASE_URL` | 无 | 一旦设置即进入云快照模式（Render 上 `RENDER=true` 时必填） |
| `TRUST_PROXY` | 无 | 设 `loopback` 时信任反代 |
| `DEEPSEEK_API_KEY` | 无 | 发帖无标签时调用 DeepSeek 选题 |

> ⚠️ **坑（已核实）**：项目根目录的 `.env.local` **不会被任何代码或脚本加载**——没有 `dotenv` 依赖，启动脚本也没有 `node --env-file`。里面的 `DEEPSEEK_API_KEY / TZ / HOST / PORT` 实际不生效，需要靠系统环境变量或改启动脚本。

### 部署

- 腾讯云：`scripts/tencent/update.ps1`（打当前 commit 归档 → SSH 上传 → 校验 → `npm ci` → 备份数据 → 切换 → 探 `/healthz` → 失败回滚）；服务端 `campus-echo.service` + Nginx + Certbot，每日 03:30 备份。
- Render Free + Neon：见 `README.md`「Render 免费部署」。云模式下动态请求被**串行化**，每次写入提交一次压缩快照。

---

## 3. 目录结构与核心文件位置

```
server.js                 2411 行｜103 个 app.* 顶层注册（含 7 个中间件/兜底，即约 96 条路由）｜全部业务逻辑与 SQL 都在这里
middleware/auth.js        46 行｜requireStudent / requireAdmin / requireSuper / requirePasswordChanged
db/schema.sql             312 行｜25 张表 + 索引（幂等 CREATE IF NOT EXISTS）
db/database.js            108 行｜懒连接、migrate()、种子超管、种子话题、snapshot/restore
db/session-store.js       86 行｜express-session 的 SQLite Store（含过期清理定时器）
db/cloud-storage.js       可选云持久化（Neon）
db/data.db(+wal/shm)      本机真实数据，已在 .gitignore，**严禁在测试中使用**
lib/student-personalization.js  草稿 / 随手记 / 侧栏设置路由（被 server.js:1067 挂载）
lib/topic-recommendations.js    发帖自动选话题：DeepSeek 优先，无 key 时本地别名匹配
lib/avatars.js                  6 个匿名头像 SVG + 选项表，路由 /avatars/:key.svg
views/                    38 个页面模板 + 31 个 partial（共 69 个 .ejs）
public/style.css          4526 行 / 211KB｜全站主样式，46 处 @media
public/main.js            1489 行 / 65KB｜全站交互层
public/student-mobile.css 71 行｜学生端 ≤767px 移动布局（仅学生页加载）
public/compose.css        发帖页专用（bodyClass 含 echo-compose 时加载）
public/mailbox.css        信件页专用（bodyClass 含 echo-mailbox 时加载）
public/admin-workspace.css后台专用（bodyClass 含 admin-workspace 时加载）
scripts/                  Windows 启停/备份/恢复出厂 + 云导入 + 腾讯云部署 + 登录粒子单测
PROJECT_OVERVIEW.md       51KB 审计报告（B01–B22），历史基线，读它了解「哪些没实现」
README.md                 面向使用者的运行与部署说明
```

### 前端资产分工

| 文件 | 职责 | 加载条件 |
| --- | --- | --- |
| `main.js` | toast、模态/确认框、表单提交态、字数计数、相对时间、图片压缩与预览、点赞/收藏切换、举报弹窗、信件局部导航、投票倒计时、分页「加载更多」、滚动揭示、主题切换、通知单条已读 | 全站（`header.ejs`，`?v=33`） |
| `student-workspace.js` | 右侧栏「草稿箱 / 随手记」动态插入、侧栏排序与折叠设置持久化 | 学生页（`footer.ejs`） |
| `student-notes.js` | 随手记增改查、分类、图片、搜索 | 学生页 |
| `compose-page.js` | 发帖页话题选择器、分区/类型联动、草稿自动保存 | `create-post.ejs` |
| `topics-follow.js` / `followed-topics.js` | 关注话题按钮、关注区新帖轮询 | 学生页 |
| `avatar-settings.js` | 公开头像 / 匿名头像设置对话框 | 学生页 |
| `lightbox.js` | 图片灯箱 | 详情页 |
| `auth-page.js` | 登录/改密/改网名页交互 | 认证页 |
| `login-particles.js` | 学生登录页粒子背景（有单测 `scripts/test-login-particles.js`） | `login.ejs` |
| `phone-orientation.js` | 手机竖屏遮罩 + 横屏切 `width=1280` 桌面视口 | **仅非学生页**（学生端已开放竖屏） |
| `admin-workspace.js` / `admin-topics.js` | 后台交互、话题管理 | 后台 |

### EJS 复用要点

- `partials/header.ejs`：**全站唯一 `<head>`**，负责主题内联脚本、按 `bodyClass` 条件加载分页 CSS、学生/非学生分别加载 `student-mobile.css` 与 `phone-orientation.js`，并渲染学生顶栏（头像下拉菜单）。改这里会影响所有页面，历史上曾因误改被整体撤销。
- `partials/footer.ejs`：仅学生身份时输出举报弹窗 + 随手记面板 + 一批 `<script defer>`。
- `partials/student-nav.ejs`：桌面导航 `nav-pills` + 移动底部导航 `bottom-nav` + 移动顶部分区条 `mobile-campus`（仅当传入 `channelPage: true`，即首页/学习区/生活区/精选四个频道页）。
- `partials/student-shell-start.ejs` / `-end.ejs`：三栏骨架（左侧栏 `student-sidebar` + 主列 `ig-main` + 右侧栏 `student-right-rail`）。
- `partials/post-item.ejs`（列表卡）/ `ig-card.ejs`（首页大卡）：搜索关键词高亮走 `app.locals.highlight(text, q)`，**先 HTML 转义再包 `<mark>`**，安全。
- `partials/student-back.ejs`：统一「返回上一级」按钮，`data-back-fallback` 给 `main.js` 用（优先 `history.back()`，无历史时走 href）。当前 12 个页面使用：`change-nickname / change-password / create-post / letter-detail / letter-new / post-detail / search / status / student-my-content / student-notifications / student-vote-detail / topics`。
- `partials/icons.ejs`：`global.__LINE_ICONS` 线性图标库 + `global.icon()` + `global.avatarHTML()`（首字母彩色头像或自定义 SVG 头像）。

---

## 4. 数据模型（25 张表）

| 分组 | 表 | 关键点 |
| --- | --- | --- |
| 账号 | `students` | `student_no` UNIQUE；`nickname`（≤6 字）；`personal_avatar` / `anonymous_avatar`；`must_change_password` |
| | `admins` | `username` UNIQUE；`display_name`（学生写信时看到）；`role` = super/normal；`is_active` |
| | `sessions` | 会话持久化，`expired_at` 毫秒时间戳 |
| 内容 | `posts` | `zone`(study/life)、`title`(≤40，可空)、`content`(≤800)、`post_type`、`help_status`、`accepted_comment_id`（**无外键，代码校验**）、`is_anonymous`、`display_name`+`avatar_key`（快照）、`tags`（空格分隔，≤5 个 × ≤12 字）、`deleted_at`（软删除） |
| | `comments` | 学生评论或管理员回复（`is_admin_reply`）；≤300 字；软删除 |
| | `post_images` / `comment_images` | `file_path` 形如 `/uploads/uuid.png` |
| | `featured` | 管理员精选，`post_id` UNIQUE |
| | `post_likes` / `post_favorites` / `post_reactions` | 唯一约束防重复；`post_reactions` 为 6 表情白名单 |
| | `reports` | `target_type` = post/comment，`status` = pending/handled/dismissed |
| 话题 | `zone_topics` | 分区预设话题，`UNIQUE(zone, name)`，`sort_order` |
| | `topic_follows` | `UNIQUE(user_id, topic)`，`last_seen_post_id` 用于「关注后新帖」计数 |
| | `announcements` | `pinned` 置顶优先，学生端最多展示 3 条 |
| 信件 | `letters` | `sender_user_id` / `receiver_admin_id` / `category` / `closed` / `deleted_by_student` / `deleted_by_admin`（**双向独立软删除**） |
| | `letter_messages` | `sender_type` = student/admin；`is_read`（**接收方是否已读，与站内通知是两套已读**） |
| | `letter_images` | 私密附件，`file_path` 为纯文件名，只能经 `/letters/attachments/:id` 授权读取 |
| 投票 | `votes` | `start_time` / `end_time` 为 **`YYYY-MM-DD HH:MM:SS` 字符串**，状态判断靠字符串比较 |
| | `vote_records` | `UNIQUE(vote_id, user_id)` 一人一票，`choice` ∈ 支持/反对/中立 |
| 个性化 | `student_preferences` | `sidebar` JSON（右栏顺序与折叠） |
| | `post_drafts` | `version`（乐观锁）+ `client_key`（防重复，条件唯一索引）+ `published_post_id` |
| | `student_notes` | 随手记，同样有 `version` |
| | `student_notification_reads` | PK(`student_id`,`kind`,`event_id`)，`kind` ∈ like/reply/letter |
| 遗留 | `demo_records` | **死表**：演示数据脚本已于 `588853b` 移除，仅剩表结构 |

### 迁移方式

`db/database.js:migrate()` 每次启动执行：`ALTER TABLE ... ADD COLUMN` 包 try/catch 做幂等补列 + 执行整份 `schema.sql` + 种子超管（仅当无 super 时）+ 种子话题（仅当 `zone_topics` 为空时：学习 7 个 / 生活 8 个）。**没有版本号式迁移框架**，新增列必须走同样的幂等写法。

---

## 5. 账户体系与权限（含实测结论）

### 首次登录链路

```
超管导入名单 → students(must_change_password=1, password=STUDENT_INITIAL_PASSWORD)
学生 /login → 302 /change-password → 302 /change-nickname → 302 /student
管理员 /admin/login → 302 /change-password → 302 /admin
```

改密页**不要求输入旧密码**，只校验新密码 ≥6 位且两次一致。

### 守卫语义

| 中间件 | 行为 |
| --- | --- |
| `requireStudent` | 每请求**回查 students 表**刷新头像字段；查不到就销毁会话跳 `/login`（所以删除学生能即时踢下线） |
| `requireAdmin` / `requireSuper` | **只看 session**，不回查 admins 表 |
| `requirePasswordChanged` | `mustChangePassword` → `/change-password`；学生无网名 → `/change-nickname` |

> ❗ **实测确认的权限缺口**：超管停用（`is_active=0`）或重置普通管理员密码后，该管理员**已存在的会话仍可正常访问后台**（实测 `GET /admin/letters` 返回 200），最长存活到 cookie 过期（1 天）。新登录会被正确拒绝（提示含「停用」）。若要即时生效，需要在停用/重置时删除 `sessions` 表中对应会话（当前 Store 没有按 user 反查的能力，需给 session JSON 建索引或改用其他失效标记）。

### 权限矩阵（速查）

| 能力 | 学生 | 普通管理员 | 超管 |
| --- | --- | --- | --- |
| 发帖/评论/点赞/收藏/表情/举报/关注话题 | ✅ | ❌（无学生身份） | ❌ |
| 删除内容 | 仅自己的 | 全部（治理） | 全部 |
| 求助帖设状态/采纳最佳回答 | 仅帖子作者 | 可删（删采纳答案会自动重置状态） | 同 |
| 写信 / 续信 | ✅（对方回复后才能续写，关闭后不能） | — | — |
| 收信 / 回信 / 关闭信件 | — | 仅发给自己的 | 仅发给自己的（**不因超管而全量可见**） |
| 投票 | 仅进行中、一人一票 | ❌ | ❌ |
| 创建投票 / 改起止时间 / 看统计 | ❌ | ✅ | ✅ |
| 帖子精选、举报处理、话题、公告 | ❌ | ✅ | ✅ |
| 学生名单导入 / 重置 / 删除 | ❌ | ❌ | ✅ |
| 管理员创建 / 重置 / 启停 | ❌ | ❌ | ✅（目标是 super 时受保护） |

---

## 6. 路由地图（约 96 条路由 + 7 个中间件/兜底，按模块）

| 模块 | 路由（server.js 行号） |
| --- | --- |
| 公共 | `GET /healthz`(35)、`GET /avatars/:key.svg`(38)、`GET /uploads/:name`(347)、`GET /letters/attachments/:id`(524)、`GET /logout`(2365)、404 兜底(2372)、错误处理(2387) |
| 认证 | `GET|POST /login`(588/593)、`GET|POST /admin/login`(616/621)、`GET|POST /change-password`(643/649)、`GET|POST /change-nickname`(683/695)、`GET /`(578 按角色分流) |
| 全局中间件 | 静态白名单(331)、session(339)、后台角标 `adminSummary`(428)、学生右栏 `loadStudentRail` + `mobileUnread`(447) |
| 学生·浏览 | `GET /student`(768)、`/student/zone/:zone`(886)、`/student/search`(930)、`/student/tag/:name`(968)、`/student/featured`(1455)、`/student/favorites`(1397) |
| 学生·话题 | `GET /student/topics`(1030)、`GET /student/topics/updates`(1010 轮询 JSON)、`POST /student/topics/:name/follow|unfollow`(1042/1057) |
| 学生·发帖 | `GET /student/posts/new`(1076)、`POST /student/posts`(1090)、`GET /student/posts/:id`(1208)、`POST .../solve`(1216)、`.../accept`(1232)、`.../comments`(1250)、`.../delete`(1299)、`POST /student/comments/:id/delete`(1311) |
| 学生·互动 | 表单版 `POST /student/posts/:id/like`(1324)、`/favorite`(1338)；JSON 版 `POST /api/student/posts/:id/like`(1352)、`/favorite`(1367)、`/react/:emoji`(1382) |
| 学生·举报 | `POST /student/posts/:id/report`(1423)、`POST /student/comments/:id/report`(1439) |
| 学生·信件 | `GET /student/letters`(1489)、`GET /student/letters/new`(1514)、`POST /student/letters`(1516)、`GET /student/letters/:id`(1562)、`POST .../reply`(1573)、`POST .../delete`(1618) |
| 学生·通知 | `GET /student/notifications`(1650)、`POST /student/notifications/read`(1664 全部已读)、`POST /student/notifications/read-one`(1673 单条已读) |
| 学生·个人 | `GET /student/me`(1685)、`GET /student/me/posts|comments`(1698)、`POST /student/avatar`(1068)、`GET|POST /student/sidebar-settings`(736/747) |
| 学生·投票 | `GET /student/votes`(2307)、`GET /student/votes/:id`(2323)、`POST /student/votes/:id`(2344) |
| 后台·内容 | `GET /admin`(1725)、`GET /admin/posts`(1730)、`GET /admin/posts/:id`(1768)、`POST .../reply`(1776)、`.../delete`(1794)、`.../feature`(1803)、`.../unfeature`(1811)、`GET /admin/comments`(1818 → 重定向 `/admin/posts`)、`POST /admin/comments/:id/delete`(1823)、`GET /admin/featured`(1907) |
| 后台·治理 | `GET /admin/reports`(1921)、`POST /admin/reports/:id/handle`(1939)、`.../dismiss`(1959) |
| 后台·话题/公告 | `GET /admin/topics`(1843)、`POST /admin/topics/add|rename|delete`(1853/1863/1873)、`GET /admin/announcements`(1879)、`POST .../add|pin|delete`(1887/1896/1902) |
| 后台·信件 | `GET /admin/letters`(1968)、`GET /admin/letters/:id`(1983)、`POST .../reply`(1992)、`.../delete`(2014)、`.../close`(2021) |
| 后台·账号（超管） | `GET /admin/students`(2028)、`POST /admin/students/import`(2033)、`.../reset-password`(2105)、`.../delete`(2117)、`GET /admin/admins`(2148)、`POST /admin/admins/create`(2153)、`.../reset-password`(2177)、`.../toggle`(2190) |
| 后台·投票 | `GET /admin/votes`(2204)、`GET /admin/votes/new`(2220)、`POST /admin/votes`(2225)、`GET /admin/votes/:id`(2251 统计)、`GET|POST /admin/votes/:id/edit`(2266/2278) |
| 个性化（lib 挂载于 1067） | `GET|POST /student/notes`、`GET|POST /student/drafts`、草稿转随手记、`GET|POST /student/sidebar-settings`（**与 server.js 重复注册，见 §9**） |

分页约定：列表每页 10 条（`LIST_PAGE_SIZE`），多取 1 条判断 `hasMore`；带 `?partial=1` 时只返回 `{html, hasMore}` JSON 供「加载更多」追加。

---

## 7. 业务规则（改代码前必读）

### 匿名与隐私（不可牺牲的底线）

1. 匿名 = 展示层替换。发帖/评论/写信时把 `display_name`（匿名取网名，实名取真实姓名）和 `avatar_key` **快照写入行内**；之后改网名不影响历史内容。
2. **学生端所有列表/详情 SQL 只 SELECT 展示字段**，绝不取 `user_id`/`real_name`/`student_no`。后台帖子列表同理（实测页面 HTML 中不含 `user_id`、学号、真名）。
3. 唯一的「真名出现」是发帖/评论框旁的 `partials/publish-identity.ejs` 身份预览——那是**给用户看自己的**实名效果，属预期行为。
4. 信件附件只能经 `/letters/attachments/:id`，按「当前会话是该信件的发送学生 / 接收管理员」鉴权；`/uploads/:name` 遇到信件图片一律 404。
5. `/uploads/:name` 对**未被任何帖子/评论引用**的文件，只允许其归属学生（草稿或随手记引用）访问，其他人 404。

### 内容限制与治理

| 项 | 规则 |
| --- | --- |
| 帖子标题 | ≤40 字，可空（空时前端回退正文首行 20 字或「无标题」） |
| 帖子正文 | 必填，≤800 字 |
| 评论 | 必填，≤300 字 |
| 话题标签 | 最多 5 个、每个 ≤12 字，`#` 前缀会被剥掉，存空格分隔串；整词匹配用 `(' '||tags||' ') LIKE '% x %' ESCAPE '\'` |
| 图片 | 每次最多 9 张、单张 ≤5MiB、PNG/JPEG/GIF/WebP（**按文件头魔数复核**，不信任 MIME）；校验失败会 `cleanupUploadedFiles()` 删掉已落盘文件避免孤儿 |
| 发帖冷却 | 15 秒；10 分钟内同标题+同正文（归一化空白后）判为重复 |
| 评论冷却 | 10 秒；10 分钟重复拦截 |
| 信件正文/回复 | ≤1000 字；类别 ∈ 心理/生活权益/学习方面/其他 |
| 网名 | 1–6 字 |
| 公告 | 标题必填 ≤40，正文 ≤200，`pinned` 置顶优先，学生端取前 3 |
| 后台话题 | 1–12 字，同区唯一 |
| 投票 | 标题 ≤100，起止必填且开始 < 结束（`normalizeTime` 用正则白名单 + `Date` 真实性双重校验，能挡住 2 月 30 日） |

### 删除语义

- 帖子/评论：软删除 `deleted_at`；删帖会级联软删评论、清 `featured`、解除该帖被采纳的答案。
- 删掉「被采纳的最佳回答」→ 自动把求助帖 `accepted_comment_id=NULL`、`help_status='open'`。
- 信件：`deleted_by_student` / `deleted_by_admin` 各自独立，只对自己隐藏。
- 学生账号：**硬删除**，且仅当 5 类记录（帖/评/信/信消息/投票）全为 0 时允许；检查与删除在同一事务内防竞态。

### 信件流转（状态机）

```
学生写信 → letters(closed=0) + letter_messages(student)
  ↓ 学生此时不能续写（页面显示「等待老师回复」）
管理员回复 → letter_messages(admin, is_read=0)
  ↓ 学生打开详情 → 自动把管理员消息标 is_read=1；出现回复框（canReply = !closed && 存在 admin 消息）
学生续写 ⇄ 管理员回复（可多轮）
管理员关闭 → closed=1，双方都不能再写；页面显示「信件已关闭」
（无「重新打开」入口）
```

### 两套「已读」，不要混淆

| 机制 | 存储 | 触发 |
| --- | --- | --- |
| 信件消息已读 | `letter_messages.is_read` | 学生打开信件详情时自动置 1；驱动底部导航/侧栏红点（`unreadLetterCount`） |
| 站内通知已读 | `student_notification_reads` | 通知页「全部已读」按钮，或点击单条通知时前端 `keepalive` 调 `POST /student/notifications/read-one` |

站内通知**没有独立事件表**，而是用 CTE（`studentNotificationEvents`，server.js:1624）从 `post_likes` / `comments` / `letter_messages` 实时 UNION 出 `like|reply|letter` 三类事件，`event_id` 分别是 `post_likes.id` / `comments.id` / `letter_messages.id`。letter 类以 `m.is_read` 作为已读来源（`source_read`），like/reply 靠 reads 表。

### 投票可见性（**学生与管理员规则不一致，属现状设计**）

- 学生：只有 `status === 'ended'` 才查聚合票数；进行中只显示自己的选择/「已投票」。
- 管理员：`GET /admin/votes/:id` 任何时候都能看到实时票数与百分比（实测进行中显示「支持 100% 1 票」）。

### 上传目录解析

```
无 DATA_DIR： db/data.db  +  public/uploads/          +  db/letter-attachments/
有 DATA_DIR： $DATA_DIR/data.db + $DATA_DIR/uploads/  +  $DATA_DIR/letter-attachments/
有 DATABASE_URL： 额外建临时 scratchDir 承接上传，由 cloud-storage 同步到 Neon
```

---

## 8. UI 设计风格与移动端适配现状

### 风格

- 视觉基调：校园绿 `#214F3D` 系 + 玻璃拟态顶栏 + IG 风三栏信息流（`page-ig` / `ig-shell` / `ig-left|ig-main|ig-right` / `ig-card`）。
- 字体：本地自托管霞鹜文楷（`public/fonts/lxgw-wenkai/`，三套字重，`result.min.css` 各约 200KB）。
- 主题：深/浅双主题，`<html data-theme>`，localStorage `theme` 持久化，`header.ejs` 内联脚本在首屏前设置避免闪烁。
- 图标：`partials/icons.ejs` 集中管理，2px 线宽 / 24 viewBox，用 `icon(name, size, class)` 输出。
- 动效：滚动揭示 `reveal`、点赞火花 `spawnSparks`、登录页粒子；全站尊重 `prefers-reduced-motion`（style.css 中 14 处）。

### CSS 分层

```
style.css?v=78           全站基础（46 处 @media，断点 639 / 767 / 1100）
├─ admin-workspace.css   bodyClass 含 admin-workspace
├─ mailbox.css           bodyClass 含 echo-mailbox（信件页）
├─ compose.css           bodyClass 含 echo-compose（发帖页）
├─ student-mobile.css    仅学生页 + max-width:767px
└─ phone-orientation.css 全站（竖屏遮罩）
```

### 移动端策略（`0e378f1` 后的现状）

1. **学生端已开放竖屏**：`header.ejs` 对「学生已登录页」和「学生登录页（`studentLogin: true`）」**不加载** `phone-orientation.js`，改为加载 `student-mobile.css`。
2. **非学生端（管理员登录、后台、以及学生改密/改网名以外的页面）仍要求横屏**：竖屏显示「请横屏访问」全屏遮罩，横屏把 viewport 改成 `width=1280` 呈现桌面版。
3. 学生移动布局要点（`student-mobile.css`）：隐藏左侧栏/桌面顶栏/右栏，`ig-shell` 变单列；顶部显示 `mobile-campus`（品牌 + 「最新帖子/学习区/生活区/精选」四分区 + 搜索 + 通知红点）；底部固定 5 格 `bottom-nav`（首页/信件/发帖/投票/我的），信件未读与通知未读各带红点（`mobile-dot`）；卡片改双列网格 + 图片横滑；表单字号统一 16px 防 iOS 缩放；页面底部预留 `85px + safe-area-inset-bottom`。
4. `mobileUnread`（通知未读数）只在四个频道页由全局中间件计算（server.js:452），避免每页都跑一次 CTE。
5. 二级页面的返回入口统一用 `partials/student-back.ejs`（`main.js:242` 优先 `history.back()`，无历史则用 `href` 兜底）。

### 已知移动端缺口

- `GET /student/tag/:name`（话题聚合页 `tag-list.ejs`）**没有返回按钮**，手机上从话题 chip 点进去后只能靠底部导航离开。
- 学生端**横屏**时（视口宽 > 767px）不再加载 orientation 脚本，会落到 style.css 的 768–1100px「平板带」，该带宽只有零星几条规则，三栏布局可能偏挤。
- `favorites / student-votes / student-letters / student-me` 等页没有 `student-back`，但都在底部导航或 `mobile-entry` 里可达，属可接受。

---

## 9. 已确认的问题与技术债

### A. 确认的行为缺陷（有运行或代码证据）

| # | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| A1 | 停用 / 重置管理员密码**不使其已有会话失效** | 实测：停用后旧 cookie 访问 `/admin/letters` 仍 200 | 安全：最长 1 天的权限残留窗口 |
| A2 | `lib/topic-recommendations.js` 在**配置了 API key 但调用失败/超时/非 200 时直接 `return []`**，不回退本地别名匹配（只有「没有 key」才走本地） | 代码 L39/L57/L65 | 发帖无标签时，一旦 DeepSeek 不可用，帖子直接没有话题，且用户无感知 |
| A3 | `.env.local` 不被加载（无 dotenv、启动脚本无 `--env-file`） | 全库搜索无引用 | 用户以为配了 `DEEPSEEK_API_KEY`/`TZ` 生效，实际没有 |
| A4 | 未提交的 `public/compose.css`、`public/main.js` 改动**没有同步提升 `?v=` 版本号**（header.ejs 仍是 `compose.css?v=1`、`main.js?v=33`） | `git diff` + header.ejs L27/L28 | 浏览器缓存可能让改动「看不到效果」，验收时误判 |

### B. 重复与死代码（清理前需逐项确认）

| # | 内容 | 说明 |
| --- | --- | --- |
| B1 | `/student/sidebar-settings` GET+POST **注册两次**：`server.js:736/747` 与 `lib/student-personalization.js:5/10`（后者在 `server.js:1067` 挂载，因 Express 先注册先生效而**永不执行**） | 两份实现还不一致：lib 版 GET 对损坏 JSON 无 try/catch（会 500），POST 用 `!!` 强转 collapsed；server 版更严谨。删 lib 版即可 |
| B2 | `public/campus.css`（30.8KB，56 条规则）**无任何引用** | 上一代「campus」UI 遗留 |
| B3 | `public/home-particles.js`（2.5KB）、`public/particles.js`（5.6KB）**无引用**；`style.css:1893` 还留着 `.home-particles` 规则 | 已被 `login-particles.js` 取代 |
| B4 | 死模板：`views/admin-comments.ejs`、`views/partials/topic-rows.ejs`、`exchange-tabs.ejs`、`exchange-filters.ejs`、`zone-sidebar.ejs` | 全库无 render/include（`post-items.ejs`、`ig-cards.ejs` 是通过 `app.render('partials/...')` 字符串渲染的，**不是**死代码） |
| B5 | `demo_records` 表 | 演示数据脚本已在 `588853b` 删除，仅剩空表 |
| B6 | 点赞/收藏**两套路由**（表单版 `/student/posts/:id/like` + JSON 版 `/api/student/posts/:id/like`） | 属有意的无 JS 回退，但改一处要记得同步另一处 |
| B7 | `.bottom-nav` 在 **4 处**分别定义：`style.css:1127`（基础，`display:none`）、`style.css:1131`（≤639px 显示）、`style.css:3926`（≤639px 细化）、`student-mobile.css:26`（≤767px `display:grid`），另有 `style.css:4046/4138` 的学生主题覆盖 | **断点不一致（639 vs 767）**：640–767px 区间只有 `student-mobile.css` 生效，style.css 的细化规则不参与。改底部导航必须同时核对这 4 处 |

### C. 尚未实现的功能（`PROJECT_OVERVIEW.md` 已列，当前仍未见代码）

学生自助注册、找回密码、编辑已发布帖子正文、删除随手记、重新打开已关闭信件、批量账号操作（批量重置/停用）、操作审计日志、公告在线编辑、投票删除/改选项。

### D. 体验层面待观察

- 后台权限失败一律 302 回登录页，而不是 403，用户看不出是「没权限」还是「掉登录」。
- HTTP 200 也可能承载校验失败信息（表单重渲染），做自动化验收必须读响应内容而非只看状态码。
- 空评论提交曾返回 500，`0fb1f99` 已修复。
- `views/partials/student-nav.ejs:51` 在**每个**学生页面内联调用 `unreadLetterCount(user.id)`（只有首页路由传了 `unreadLetters`），等于每页多跑一次信件未读 SQL；`mobileUnread`（通知未读，走 CTE）已做了「仅四个频道页计算」的优化，信件未读可以照此收敛。
- **首页信息流只取最新 10 条且没有分页/加载更多**（`server.js:781`，`student-home.ejs` 里也没有 load-more 按钮）；更早的帖子只能从分区列表、搜索或话题页看到。`/student?partial=1` 会返回整页 HTML（首页未实现局部渲染），目前没有调用方，属无害遗留。

---

## 10. 本次隔离运行验证记录（2026-12-15）

**方法**：`DATA_DIR=%TEMP%\campus-verify-2026\data2`、`PORT=3199` 启动全新库；用 Node 内置 `http` 脚本走完整业务流（不碰 `db/data.db`、不使用任何真实账号）。

**结果：81 项检查，全部行为符合预期**（初次报告的 5 项「失败」经复核均为测试脚本判定口径问题，非应用缺陷）：

| 流程 | 实测结论 |
| --- | --- |
| 健康检查 / 登录页 / 未登录拦截 | `/healthz` = ok；`/student` 未登录 302 → `/login` |
| 超管首登 | `admin/admin123` → 强制改密 → `/admin` |
| 名单导入 | CSV（含 BOM）3 行 → 「成功 2 条，失败 1 条」，非法学号行给出「含非法字符」原因 |
| 管理员分级 | 新建 `teacher1` 用默认密码登录成功；访问 `/admin/students`（超管页）被 302 拦回 `/admin/login` |
| 学生首登 | 初始密码 → 改密 → 设网名 → `/student` |
| 匿名保护 | 首页与帖子详情 HTML 中**不含学号、不含真实姓名**（唯一出现真名的位置是本人身份预览，属预期） |
| 发帖 | 成功 302 → 详情；15 秒冷却命中；标题 41 字被拒；话题标签保留 |
| 评论 / 通知 | 他人评论 → 通知页出现该条并带 `data-notify-kind="reply"` / `data-notify-id`；`read-one` 返回 `{"ok":true}`，刷新后该条不再标未读；非法 `kind` 返回 400 |
| 互动 | JSON 点赞/收藏返回 `{"ok":true,"active":true,"count":1}`；表情 `🔥` 生效；非白名单表情 400；收藏页可见 |
| 投票 | 投票后 302 详情；重复投不同选项不改变统计；非法选项不入库；学生端进行中不见票数、管理端可见 |
| 信件 | 写信 → 详情；未回复前无回复表单；他人访问 403；管理员回复后学生可续写；关闭后回复表单消失并显示「信件已关闭」；未登录取附件 403 |
| 治理 | 举报后 302 带 `reported=1`；后台举报列表可见待处理项；设为精选后学生精选页可见；后台帖子列表 HTML 不含 `user_id`/学号/真名 |
| 静态与穿越 | `/style.css`、`/student-mobile.css` 可访问；无引用的 `/uploads/x.png` 404；`/../db/data.db` 404 |
| 浏览与搜索 | 分区列表正常；非法分区 302 → `/student`；搜索命中标题/正文/标签（结果内关键词被 `<mark>` 包裹）；话题广场、搜索页均含「返回上一级」；关注话题后 `/student/topics/updates` 返回 JSON |
| 个性化 | 侧栏设置读写正常且**过滤非法 key**（提交 `["notes","topics","evil"]` → 回读只剩 `notes,topics`）；随手记仅本人可读 |
| 边界 | 未知路由 404；不存在的帖子 404；退出后无法再访问学生页 |
| 全页面扫描 | 学生端 24 个页面 + 后台 16 个页面 + 访客 6 个入口逐个 GET，**无一 500、无模板错误**；越权访问返回 403（他人信件）或 302（超管专属页）；`?partial=1` 在搜索/精选/收藏页正确返回 `{html, hasMore}` JSON |
| 移动端实测（真实浏览器，视口 552×677） | `/student` 底部 5 格导航 `display:grid`+贴底、顶部「最新帖子/学习区/生活区/精选」分区条正常；`/student/search` 与 `/student/topics` 顶部「返回上一级」可见且点击后成功离开；三页 `scrollWidth == clientWidth`，**无横向滚动、无元素溢出**；对照 852px（>767）时移动导航与分区条均 `display:none`，与断点定义一致 |
| 权限残留 | 见 A1（停用管理员旧会话仍可用） |

**清理**：验证进程已停止，`%TEMP%\campus-verify-2026` 整个临时目录（含隔离库、脚本）已删除并核验；项目目录未新增任何文件（本文件除外），未安装任何依赖。

---

## 11. 开发注意事项（给自己和后续协作者）

1. **改动范围最小化**。只改任务要求的文件；`views/partials/header.ejs`、`footer.ejs`、`style.css` 是全站共用，动它们等于动所有页面，改前想清楚、改后必须全站抽查（学生页 + 后台页 + 登录页 + 移动/桌面）。
2. **改了 `public/` 下的 CSS/JS 必须同步提升 `header.ejs`/`footer.ejs` 里对应的 `?v=` 版本号**，否则用户浏览器读缓存，会误判「没生效」。
3. **绝不使用真实数据做测试**。要跑就 `DATA_DIR` 指向临时目录 + 换端口；测试账号自己造（导入 CSV 或 SQL 插入 + bcrypt hash + `must_change_password=1`）。真实库 `db/data.db`（+`-wal` 4MB）不要复制、不要覆盖——**直接拷 `.db` 文件会丢 WAL 里的数据**。
4. 临时产物（隔离库、验证脚本、截图、`npm i --no-save` 装的包）用完**彻底删除并给出核验证据**。
5. `git commit` / `push` 必须用户明确授权后才做。
6. 新增数据列 → 走 `db/database.js:migrate()` 的幂等 `ALTER TABLE ... try/catch` 或 `schema.sql` 的 `IF NOT EXISTS`；没有迁移版本表。
7. 写 SQL 时**显式列出字段**，不要 `SELECT *` 往视图层丢；学生端永远不要出现 `user_id` / `real_name` / `student_no`。
8. 时间一律用 `YYYY-MM-DD HH:MM:SS` 字符串（投票状态靠字符串比较）；表单 `datetime-local` 值用 `normalizeTime()` 进、`toLocal()` 出。
9. 标签匹配必须整词 + 转义：用 `topicLikeParam()` 配合 `(' '||tags||' ') LIKE ? ESCAPE '\'`。
10. 上传校验有三层（扩展名 → MIME → 文件头魔数），新增图片入口要沿用 `storedImageType()`，并在失败路径调用 `cleanupUploadedFiles()`。
11. 跳转一律过 `safeRedirect()`；列表来源过 `postListSource()` 白名单，防开放重定向。
12. 视图里输出用户内容用 `<%= %>`（自动转义）；只有 `icon()` / `avatarHTML()` / `highlight()` 这类受信 helper 才用 `<%- %>`。
13. 用户是**无编程基础的初学者**（Windows + VS Code）：交付功能时要附「怎么检查」的步骤说明；不擅自改 PRD、不擅自加需求外功能、不牺牲匿名与信件隐私；效果由用户自行验收，不要代替用户下结论。
14. 单测目前只有 `node --test scripts/test-login-particles.js`（5 项）。没有 CI，没有 lint 配置，改动靠人工与隔离运行验证。

---

## 12. 快速上手命令

```powershell
# 正常启动（真实数据）
npm.cmd start

# 隔离环境验证（推荐做法，不碰真实库）
$env:DATA_DIR = "$env:TEMP\campus-test"; $env:PORT = "3199"; node server.js

# 登录页粒子单测
node --test scripts/test-login-particles.js

# 备份真实数据（先关站）
scripts\备份数据.bat
```

默认账号（仅新建库）：超管 `admin / admin123`，学生统一初始密码 `123456`，两者首次登录都必须改密。
