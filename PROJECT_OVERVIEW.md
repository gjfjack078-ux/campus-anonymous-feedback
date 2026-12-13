# 校园回响｜项目现状与功能盘点

审计基线为 2026-12-11 本地工作树的 Git 提交 `fa5abaf`。文档记录实际代码及同版本本地运行结果。测试使用 Node.js 26.13.0、Edge Chromium 和 Playwright（当前会话无 Browser 插件），应用绑定 `127.0.0.1:18541`，`DATA_DIR` 指向临时目录，使用全新 SQLite 库、虚构账号、虚构内容及测试图片。测试环境关闭外部数据库连接。浏览器执行页面访问、登录和部分点击操作，浏览器会话的 HTTP 客户端执行其余表单和接口，SQLite 用于核对结果。附件、图片和数据均写入独立环境。

**证据口径**：实测指实际浏览器操作或带角色会话的 HTTP 测试，详情以文末 B 编号为准。页面打开仅证明该样例渲染成功。源码指已追踪入口、条件和实现，交互或边界未经逐项实测。异常指已复现的业务异常。部分实现指前端或后台能力已有实现，但功能范围有限或分支有异常。未实现指未在本次代码中找到对应端到端流程。未确认指证据不足。源码行号以审计基线为准。

## 1. 产品定位与工作方式

这是以学校已有学号名单为准的封闭式校园平台。学生在学习／生活交流区发帖、讨论、互助、关注话题，也可以向启用的管理员写私密信件、参加站内投票。管理后台集中了内容治理、公告、投票、私信和账号管理。公开内容的匿名方式是以网名和匿名头像代替实名展示，服务端仍保存作者关系。私信强调会话参与者可见。投票前端只展示自己的投票状态或总计，数据库仍保存个人投票选择。

学生首页是获知最新动态、公告、活跃议题和话题的入口。发帖与写信是两条独立通道。超管负责导入学生、开设普通管理员。学生没有自助注册入口。生产环境可独立部署此单体服务，系统没有依赖前端构建流水线。

## 2. 角色与权限矩阵

| 能力 | 访客 | 学生 | 普通管理员 | 超管 | 依据 |
| --- | --- | --- | --- | --- | --- |
| 学生／管理员登录入口 | 可访问 | 已登录时转角色首页 | 同左 | 同左 | [登录与分流](server.js#L574)，B01–B05 |
| 首次改密、学生设网名 | 先登录 | 强制改密后设置网名 | 强制改密 | 强制改密 | [守卫](middleware/auth.js)，B02、B04、B05 |
| 首页、交流区、搜索、个人内容、互动 | 无 | 通过学生守卫后可操作 | 无学生角色权限 | 无学生角色权限 | [学生主路由](server.js#L759) |
| 删帖／删评论 | 无 | 自己的内容 | 后台治理，可删除他人内容 | 同普通管理员 | [学生删除](server.js#L1269)、[后台删除](server.js#L1752) |
| 求助状态与最佳回答 | 无 | 限帖子作者及适用类型 | 可治理内容 | 同普通管理员 | [求助路由](server.js#L1187) |
| 私信与附件 | 无 | 查看自己发出的信，满足条件可续信 | 查看发给自己的信，回复、关闭、隐藏 | 同普通管理员的收件范围 | [信件权限与附件](server.js#L514)，B10 |
| 创建／调整投票、后台汇总 | 无 | 无 | 可创建、调整起止时间、读聚合结果 | 同普通管理员 | [后台投票](server.js#L2162)，B11 |
| 参加投票 | 无 | 仅进行中，一人一票 | 自己的管理账号无学生投票资格 | 同左 | [学生投票](server.js#L2265)，B11 |
| 举报处理、精选、公告、预设话题 | 无 | 可举报，浏览发布后的内容 | 可处理和管理 | 同普通管理员 | [后台治理](server.js#L1683)，B12–B13 |
| 学生导入、重置、删除 | 无 | 无 | 无 | 有，删除受业务记录和外键限制 | [学生账号](server.js#L1986)，B03、B04、B14 |
| 创建、停用、重置普通管理员 | 无 | 无 | 无 | 有，目标超管受保护 | [管理员账号](server.js#L2106)，B03、B14 |
| 草稿、随手记、侧栏偏好 | 无 | 私有且按学生 ID 归属 | 无后台浏览入口 | 同普通管理员 | [个性化](lib/student-personalization.js)、[侧栏](server.js#L727)，B09 |

实际鉴权细节：

- 学生守卫会再次查学生 ID 并刷新头像，找不到会销毁会话。管理守卫依赖会话中的角色和首次改密标志。账号停用检查发生在管理员登录时，现存会话行为列为源码待确认风险。
- 权限失败不统一采用 401/403。角色不匹配多重定向登录，已登录访问另一角色往往最终回自己的首页。不存在的帖子返回 404。无权或不存在的信件详情常返回 403。
- 密码存 bcrypt 哈希。学生和管理员初始密码分别由配置决定。管理员创建表单允许留空用默认值。改密页面校验长度和两次一致，当前没有旧密码输入步骤。网名最长 6 字，修改后的历史帖子显示名是已保存的快照。
- 可访客请求的资源包括登录页、健康检查、头像 SVG、静态资源及具备公开引用的上传文件。私信附件通过消息和信件参与关系约束。草稿、随手记图片需归属学生会话。详见 [上传访问](server.js#L346)、[私信附件](server.js#L520)。

## 3. 页面结构与导航

| 区域 | 页面与入口 | 跳转和返回 |
| --- | --- | --- |
| 访客／首次设置 | `/`、`/login`、`/admin/login`、`/change-password`、`/change-nickname` | 根路由按会话分流。首次学生依次改密、设网名后进首页。管理员改密后进后台。退出销毁会话 |
| 学生主导航 | 首页、交流区、精选专区、话题广场、搜索、私密信件、投票、我的收藏、我的 | 共用 [学生侧栏](views/partials/student-sidebar.ejs)。交流区展开学习／生活频道 |
| 首页二级入口 | 发帖、写私密信件、搜索、公告、投票、话题和最新帖子卡片 | 首页发帖直接进入学习区预选的表单。学习交流区的「在这里发帖」进入同一表单。前者返回首页，后者默认返回分区 |
| 社区详情 | 搜索／标签／精选／收藏／分区列表 → 帖子详情 → 评论区 | 后端根据白名单保留列表来源。详情的返回链接可恢复列表和卡片锚点。通用前端在来源匹配时用浏览器历史恢复位置 |
| 私信 | 私密信件列表 → 写信／信件详情 | 写信成功进详情。详情可续信或返回列表。前端还支持桌面信件局部载入 |
| 学生个人区 | 我的 → 发帖记录、评论记录、消息通知、头像设置 | 头像下拉只含改网名、改密码、切主题、退出。收藏、信件和我的位于主导航 |
| 后台主导航 | 后台首页、帖子、精选、举报、话题、公告、信件、投票。超管另有学生账号和管理员账号 | 帖子管理 → 帖子详情。评论管理旧链接重定向帖子管理。投票 → 新建／统计／编辑起止时间。信件 → 详情 |
| 边界页面 | `status.ejs`、全局 404、静态资源、建议横屏页 | 程序可返回重定向、模板、纯文本错误或 JSON，视入口而定 |

模板入口见 [首页](views/student-home.ejs)、[分区](views/zone-list.ejs)、[发帖](views/create-post.ejs)、[共享头部](views/partials/header.ejs)、[后台侧栏](views/partials/admin-sidebar.ejs) 和 [返回逻辑](public/main.js#L232)。手机识别依赖短边、粗指针／无悬停与方向，竖屏展示提示，横屏切换为 1280 宽的电脑版视口。它属于界面行为，访问权限仍由同一套服务端守卫决定。对应 [方向脚本](public/phone-orientation.js)、B19。

## 4. 学生功能清单

| 模块 | 入口、操作和结果 | 条件与边界 | 证据 |
| --- | --- | --- | --- |
| 首页与侧栏 | 首页聚合公告、活跃投票、精选／话题入口、跨区最新动态。右栏共享关注、公告、热门话题以及动态插入的草稿和随手记 | 没有近期开帖时回退预设话题。设置按账号保存，折叠及布局控件的所有手势尚未逐项验证 | [首页](server.js#L759)、[右栏](views/partials/student-right-rail.ejs)、[前端工作区](public/student-workspace.js)，B06、B09 |
| 分区与搜索 | 学习／生活 → 按筛选条件浏览。搜索标题、正文、标签。列表支持普通分页及 `partial=1` 局部内容 | 无效分区回首页。内容类型、求助状态、时间、图片等可用项随页面变化。最近搜索保存在浏览器，最多 5 个。筛选组合和翻页边界见未覆盖项 | [列表查询](server.js#L797)、[模板筛选](views/partials/list-filters.ejs)、[搜索记录](public/main.js#L345)，B06、B16 |
| 话题 | 广场浏览预设、扩展及热门话题 → 主题详情 → 关注／取消。访问话题会更新已查看帖子 ID，轮询刷新新帖提示 | 最多关注 50 个，关注按学生和话题组合唯一，后台管理的是分区预设。历史帖子仍通过标签文本关联 | [话题与关注](server.js#L959)、[刷新](public/followed-topics.js)，B09、B18 |
| 发帖 | 首页、交流区、草稿入口 → 选分区、类型、可选标题、正文、话题、图片、匿名选项 → 提交进入详情 | 标题 ≤40，可空。正文必填 ≤800。标签最多5个、单个 ≤12，图片每次最多9张、单张5 MiB，支持 PNG/JPEG/GIF/WebP。15 秒冷却、10 分钟相似内容判断。首页来源在错误及成功后继续使用 | [发帖](server.js#L1061)、[表单](views/create-post.ejs)、[话题选择器](public/compose-page.js)，B07、B16、B17 |
| 评论与帖子治理 | 详情提交评论、图、匿名选项。删除自己的评论或帖子。求助作者设置状态、采纳或取消采纳 | 评论约束 300 字，10 秒冷却、10 分钟重复判断。选中的回答必须来自同帖且未删除。删除采纳评论会重置求助状态 | [详情和评论](server.js#L1154)、[删除](server.js#L1269)，B08、B17。空评论回显实测 500。本人删除未单独走浏览器控件 |
| 点赞、收藏、表情 | 卡片／详情点赞、收藏并可取消。收藏列表展示本人收藏。详情提供六种表情回应 | 点赞与收藏按人／帖唯一。表情以白名单校验。普通表单和 JSON 两套路由共同支撑 UI | [互动路由](server.js#L1294)、[前端](public/main.js#L386)，B08、B20 |
| 举报与精选 | 卡片／详情举报帖子或评论，弹窗选择原因后送后台。精选列表展示后台设为精选的帖子 | 举报与管理员精选、学生收藏是不同数据关系。举报回执和责任人的权限见后台 | [举报](server.js#L1393)、[举报弹窗](views/partials/report-modal.ejs)，B12 |
| 私密信件 | 写信选择启用的管理员和分类 → 匿名／实名正文及图片 → 会话 → 等待回复后续信。本方删除只隐藏本方 | 正文 ≤1000。对方未回复时学生还不能续写，关闭后双方不能续写。详情打开标记对方消息已读。附件校验内容头并要求会话参与者 | [信件](server.js#L1459)、[附件](server.js#L520)、[前端局部导航](public/main.js#L635)，B10、B17 |
| 投票 | 首页／列表进入议题，进行中选支持、反对、中立。提交后显示已投，结束后展示汇总 | 未开始、已结束、非法选择、已有投票均不会创建新记录。数据库有唯一约束。前端倒计时以服务端输出时间为源 | [学生投票](server.js#L2265)、[详情模板](views/student-vote-detail.ejs)，B11 |
| 我的与头像 | 查看自己的帖子、评论，切换公开身份头像／匿名头像，改网名、改密码、退出 | 已发表内容保存展示名及头像键。学生删档后守卫检查账户存在性 | [个人区](server.js#L1643)、[头像](server.js#L1053)、[设置对话框](views/partials/avatar-settings.ejs)，B06、B18 |
| 消息通知 | 我的 → 消息通知 → 打开关联对象或标记已读 | 汇总他人点赞、回复、老师来信。消息实体分别来自原业务表，独立的已读关系保存标记。不等同私信消息自己的已读字段 | [通知](server.js#L1595)、[通知模板](views/student-notifications.ejs)，B15 |
| 草稿箱 | 发帖自动／手动保存，右侧打开已有草稿。也可移到随手记。发帖成功后草稿退出待发布列表 | 仅本人未发布草稿，使用 `version` 检查冲突、`client_key` 避免重复。移到便笺在事务中写入并移除草稿 | [接口](lib/student-personalization.js#L55)、[前端](public/student-workspace.js)，B09。浏览器防离开提示及冲突 UI 未穷尽 |
| 随手记 | 右栏新增／查看／编辑，分类，文字和图片，列表搜索 | 私有，标题40、正文800、分类20、图片最多9。版本冲突返回 409。源码无独立删除接口 | [接口](lib/student-personalization.js#L20)、[组件](public/student-notes.js)，B09、B18 |
| 通用交互 | 主题、输入校验、弹窗确认、可见状态、图片预览和灯箱、相对时间、键盘提交、分页加载 | 已实测主题切换及若干页面。拖放、灯箱键盘、上限和浏览器无 JS 的回退分别为源码核对或未确认 | [通用前端](public/main.js)、[灯箱](public/lightbox.js)、[登录交互](public/auth-page.js) |

## 5. 后台功能清单

| 模块 | 入口、流程和结果 | 约束／现状 | 证据 |
| --- | --- | --- | --- |
| 后台首页和账号入口 | 登录后看后台工作台及帖子数、待处举报数、收件未读数，侧栏进各模块 | 汇总由请求中间件预先查询。收件徽标限当前管理员 | [导航汇总](server.js#L425)、[后台首页](views/admin-home.ejs)，B02、B04、B13 |
| 帖子与评论 | 所有／分区列表 → 详情 → 管理员实名显示名回复、设为精选、取消精选、删帖、删评论 | 管理详情选择展示字段，匿名仍显示已保存的网名。删帖级联软删除评论，旧评论列表路由重定向。删人内容样例未覆盖全部入口 | [帖子治理](server.js#L1683)，B12、B13 |
| 精选 | 在帖子管理添加，精选管理移除。学生精选展示可见帖子 | 帖子和精选关系唯一。精选管理会过滤软删除帖 | [精选管理](server.js#L1865)，B12 |
| 举报 | 列表查看 pending／handled／dismissed。处理时可选择删除对象。驳回只改状态 | 举报 target 是帖子或评论 ID。处理人记录为管理员。删除目标的所有组合未实测 | [举报管理](server.js#L1879)、[后台模板](views/admin-reports.ejs)，B12 |
| 话题 | 按区新增、改名、删除预设话题 | 1–12 字，同区唯一。新增时自动排最后。删除保留旧帖文字标签，改名也只修改预设行 | [话题管理](server.js#L1792)，B13 |
| 公告 | 新增标题／正文、切换置顶、删除。学生端按置顶优先和新旧排序 | 标题必填 ≤40，正文 ≤200。右栏通常读取前三条。源码无在线编辑已有公告路由 | [公告管理](server.js#L1837)、[右栏加载](server.js#L438)，B13 |
| 私密信件 | 本人收件 → 详情已读 → 回复、关闭或删除本方显示 | 收件权限按管理员 ID，超管同样受约束。后台回复只处理文字。关闭后不可回复，源码无重新打开入口 | [管理收件](server.js#L1926)，B10 |
| 投票 | 新建议题、看统计、修改起止时间 | 标题 ≤100，起止必填且起点早于终点。后台统计可在进行中查看聚合结果。管理路由使用统一管理员权限。源码无删除议题／更改选项入口 | [管理投票](server.js#L2162)、[统计模板](views/admin-vote-detail.ejs)，B11 |
| 学生账号 | CSV／表格导入 → 检查成功失败。重置或删除账号 | 学号唯一、字母数字校验，批次以事务写入。代码包含 UTF-8/GBK 解码与 SheetJS。已有帖子、评论、信件、投票等会阻止删除，其他关联由外键影响 | [学生管理](server.js#L1986)，B03、B14。本轮验证 CSV、XLSX，未验证旧版 XLS 和 GBK |
| 管理员账号 | 创建普通管理员，可填写初始密码或用默认。重置、启停 | 超管创建于数据库初始化。普通管理员登录检查启用状态。后台按钮围绕普通账号，服务端也检查目标角色 | [管理员管理](server.js#L2106)，B03、B04、B14 |

## 6. 跨角色业务与数据流

1. **账号生命周期**。超管导入名单，写 `students` 并标记首次改密 → 学生登录，生成 SQLite 持久会话 → 改密 → 设置网名 → 进入首页。管理员创建写 `admins`，登录改密后进入后台。退出销毁当前会话。账号配置、密码哈希和可见展示名各自独立。
2. **内容生命周期**。发帖先校验分区、标题、正文、重复和冷却 → SQLite 事务写 `posts`、`post_images`，需要时标记草稿已发布 → 首页、列表、详情查询读取非软删除数据 → 互动写对应关系表，通知按原业务数据汇总 → 账号本人删除或后台治理更新软删除时间。回复、投票等权限走各自守卫和对象检查。
3. **内容治理**。学生提出举报 → `reports` 待处理 → 管理员查看上下文并处理／驳回 → 更新举报状态和处理人，处理时按选项更新帖子／评论的可见性。管理员精选另写 `featured`，影响精选列表。
4. **信件生命周期**。学生选启用收件人，上传完成后写 `letters`、首条 `letter_messages` 和 `letter_images` → 指定管理员读信／回复 → 学生读回复并可续写 → 管理员关闭，或各自隐藏。两种已读字段分别用于信件与站内通知展示。
5. **投票生命周期**。管理员创建议题 → 按服务器本地时间计算状态 → 学生提交时校验状态、选项和重复 → 记录约束一人一票 → 后台和结束后的学生页面显示汇总。编辑时间会重新决定状态，原记录仍在。
6. **个性化数据**。偏好按学生 ID 保存 JSON，草稿和便笺按学生 ID 与版本读写。草稿附件在发布时复用文件路径。草稿移便笺在事务里操作，私有图片经统一上传路由核对引用及归属。
7. **传输与渲染**。普通表单回传 HTML 或 3xx。认证和一些局部交互由 Fetch 调用后解析 HTML，另一部分使用 JSON。错误形态包括页面内提示、跳转提示、400/403/404/409、以及异常兜底 500。HTTP 200 也可能包含校验提示，验收需要读取响应内容或持久结果。

## 7. 技术架构与数据关系

| 区域 | 实际职责 |
| --- | --- |
| [package.json](package.json)、[server.js](server.js) | Node.js CommonJS 单体，Express 4、EJS、express-session、bcryptjs、Multer、SheetJS、iconv-lite。应用直接由 Node 启动，默认端口 3000。路由、查询、模板能力和业务校验主要集中在 server.js |
| [middleware/auth.js](middleware/auth.js)、[db/session-store.js](db/session-store.js) | 学生、管理员、超管、首次设置守卫。会话表保存 JSON 和过期时间，cookie 为 HttpOnly、SameSite=Lax，生产使用 Secure。HTTPS 反代信任条件由配置决定 |
| [views/](views/)、[public/](public/) | SSR 页面和共享 partial。CSS 控制视图，原生 JS 做主题、对话框、交互和局部加载，另有校园图、字体、粒子、头像 SVG 资源。EJS 渲染数据来自路由及 `res.locals` |
| [db/database.js](db/database.js)、[db/schema.sql](db/schema.sql) | 内置 node:sqlite 同步连接，WAL、外键、忙等待，启动时建表及迁移旧字段。首次初始化超管和预设话题。默认数据文件 `db/data.db`，可用 `DATA_DIR` 隔离数据库与附件 |
| [lib/student-personalization.js](lib/student-personalization.js)、[lib/avatars.js](lib/avatars.js) | 草稿／便笺／侧栏路由、头像键和 SVG 映射 |
| [db/cloud-storage.js](db/cloud-storage.js)、[scripts/import-cloud.js](scripts/import-cloud.js) | 可选云持久化分支。远端 PostgreSQL 的 `campus_state` 存压缩 SQLite 快照、修订号，`campus_images` 存图片二进制。进程内队列和远端事务锁协调，启动恢复快照。此轮未接真实远端 |
| [scripts/tencent/](scripts/tencent/) | Git 已提交版本打归档，经 SSH 上传、校验、安装锁定依赖、发布前备份、本机健康探测及失败切回旧代码。线上 SSH、Nginx、证书和定时器未在本阶段运行或检查 |
| [scripts/](scripts/) | Windows 启停状态和备份脚本。恢复出厂、演示数据生成及清理、话题演示写库脚本。离线预览生成器在项目根写单文件 HTML，预览依赖模拟数据和浏览器状态，不能作为线上功能证据 |

| SQLite 关系 | 持久化模型及注意点 |
| --- | --- |
| `students`、`admins`、`sessions` | 学号／用户名唯一，学生保存网名和两类头像，管理员保存角色与启用状态。Session JSON 持有当次登录用户，非数据库全字段同步视图 |
| `posts`、`comments`、`post_images`、`comment_images` | 学生→帖子、帖子→评论，评论分学生／管理员，帖子与评论可软删除。附件是数据库索引加文件。采纳评论由 `accepted_comment_id` 指针关联，非外键 |
| `post_likes`、`post_favorites`、`post_reactions`、`featured` | 各自保存点赞、收藏、表情、精选。用户与帖子、用户与帖子及表情、精选帖子分别受唯一约束 |
| `zone_topics`、`topic_follows`、`announcements` | 区分预设话题、按话题名关注、公告。帖子标签是空格分隔字符串，非 topic ID。关注具有读到的帖子 ID |
| `letters`、`letter_messages`、`letter_images` | 会话参与者、每条消息、附件。会话拥有两方删除标志和关闭标志，消息有已读状态。原始文件可位于私信目录或历史上传目录 |
| `votes`、`vote_records` | 议题与学生投票记录，`UNIQUE(vote_id,user_id)`。展示聚合不代表数据库删除个人关联 |
| `reports`、`student_notification_reads` | 举报多态目标地址由代码解释。通知已读按用户、类型、事件关联并去重 |
| `student_preferences`、`post_drafts`、`student_notes` | 偏好及附件数组使用 JSON 文本，草稿／便笺版本号用于并发检查。草稿发布使用帖子 ID 标记 |
| `demo_records` | 展示数据脚本记录实体类型和 ID，便于后续清理。不等同正式业务状态 |

## 8. 问题、部分实现与未确认项

| 分类 | 现状与影响 | 依据 |
| --- | --- | --- |
| 已复现异常：评论校验失败返回 500 | 在有效帖子提交空评论时，评论并未保存，服务端返回「服务器开小差」。POST 回显走帖子详情模板，但统一右栏数据只在 GET 阶段准备，日志明确报 `railTopics is not defined`。长度、冷却、相似内容等其他分支共用同一错误函数，需分别确认。 | [评论回显](server.js#L1221)、[装载条件](server.js#L446)、[出错片段](views/partials/student-right-rail.ejs#L17)，B17 |
| 部分实现：侧栏设置存在重复注册 | `server.js` 先注册 GET/POST，已处理响应后不会继续进入 `lib/` 中的同路由。后者的归一化逻辑不能据此认为已生效 | [实际先注册](server.js#L727)、[后注册](lib/student-personalization.js#L5)，B09 |
| 部分实现：评论专页 | 有后台评论模板和删除接口，旧评论列表路由实际转到帖子列表，评论在帖子详情管理 | [重定向](server.js#L1776)，B13 |
| 部分实现：账号状态即时性待确认 | 管理员守卫从会话读角色和改密标志，学生守卫复查账户存在但未同步首次改密字段。因此已签发会话对账号停用／强制重置的即时响应需单独确认 | [鉴权](middleware/auth.js)、[账号操作](server.js#L2063)，源码证据 |
| 部分实现：业务删除 | 主要是内容软删除、信件单方隐藏。没有通用附件垃圾回收或账号全量级联删除入口。正常删除一个无关联测试账号已验证 | [删除路径](server.js#L1269)、[账号删除](server.js#L2075)、[外键](db/schema.sql)，B14 |
| 部分实现：投票可见规则因角色而异 | 学生进行中不可查看统计，管理员详情模板无结束状态限制，会显示聚合。需业务方决定是否符合保密口径 | [后台统计](server.js#L2209)、[学生详情](server.js#L2281)、[统计模板](views/admin-vote-detail.ejs) |
| 未实现于当前版本 | 学生自助注册、找回密码／短信邮箱流程、公开帖子正文编辑、便笺删除、重开已关闭信件、批量禁用或批量重置账号、后台审计日志页面。仅按实际路由及页面范围判断 | 见附录路由清单，当前源码未找到相应端到端路径 |
| 未完全验证 | 旧数据升级、图片全部格式与大小边界、合并冲突、频率／重复限制所有组合、分页跨多页、通知计数精度、长会话过期、附图的不同访问路径、浏览器灯箱与拖拽和纯键盘流程、每个确认弹窗、浏览器无 JS 回退 | 本轮主要验证主链和明确样例，详细覆盖见 B 编号 |
| 未验证环境 | 普通用户实际数据、生产部署、远端 Postgres、旧机器和旧 SQLite 文件、非 Edge Chromium、真实手机、性能容量及无障碍合规 | 测试范围隔离在 Windows 临时库和 Edge 模拟环境 |

## 9. 运行证据与源码索引

B 编号关联本次实际检查。文件路径来自临时审计目录，截图只含虚构账号及数据。此文档之外的证据文件不纳入 Git 项目交付。


| 编号 | 检查 | 结果 | 已观察内容 |
| --- | --- | --- | --- |
| B01 | 游客和登录页面 | 通过 | 角色分流、访客保护页跳转和 404。截图 01 |
| B02 | 超管首次改密 | 通过 | 实际用管理登录表单进入首次改密并进入工作台。截图 02 |
| B03 | CSV导入和管理员创建 | 通过 | 导入 3 个虚构学生且识别重复行，创建普通管理员 |
| B04 | 普管首次改密和权限 | 通过 | 普通管理员首次改密，访问学生账号管理收到管理员登录重定向 |
| B05 | 学生首次登录改密设网名 | 通过 | 两个学生分别通过登录、首次改密和网名设置。截图 03 |
| B06 | 学生静态页面及头像菜单 | 通过 | 批量访问学生页面，实际点头像展开确认四项、点击切换主题 |
| B07 | 首页发帖入口与实际发布 | 通过 | 首页点发帖，学习区预选，实际填写表单并传图，进入求助帖详情。截图 04–05 |
| B08 | 评论与点赞收藏回应 | 通过 | 评论带图、点赞、收藏、表情写入核验。本人发起采纳和求助状态请求 |
| B09 | 关注、侧栏设置、草稿与随手记 | 通过 | 话题关注取消、侧栏设置接口、草稿创建／冲突／移便笺、便笺更新 |
| B10 | 信件附件、回复、关闭 | 通过 | 写信带图、本人及收件人可访问、其他学生拒绝、非收件超管进不去详情、双向回复和关闭。截图 06 |
| B11 | 投票三态、重复投票和统计 | 通过 | 进行中提交、重复投票不增记录、后台统计及编辑、已结束展示结果和未开始提示。截图 07。初次测试脚本的时区及文案断言已在重测中更正 |
| B12 | 举报精选与管理回复 | 通过 | 两类举报、驳回与处理、精选和撤销、教师回复。截图 08 |
| B13 | 公告话题和后台页面 | 通过 | 普通管理员及超管页面抽查、话题添加改名删除、公告置顶并出现在学生首页后删除 |
| B14 | 账号重置删除和管理员停用 | 通过 | 重置与删除无关联临时学生、重置并停用普通管理员，核对数据状态 |
| B15 | 通知、退出与空状态 | 通过 | 读取通知、调用标记已读、退出后学生页跳登录，测试无效帖子、信件和投票地址 |
| B16 | 发帖返回和浏览器搜索 | 通过 | 实际点击首页发帖与返回。按代码实际行为先点搜索框进入搜索页，再输入搜索，命中测试帖子。验证学习区入口及返回地址。截图 11 |
| B17 | 表单异常及边界 | 发现异常 | 空帖、倒序投票时间显示可读校验提示，关闭后的信件回复返回 403。空评论返回 500，程序日志记录模板异常 |
| B18 | 头像及隐藏接口 | 通过 | 头像选择值写库。便笺、草稿、侧栏、关注更新、健康检查、SVG 请求成功 |
| B19 | 手机竖屏与横屏 | 通过 | Edge 手机模拟，竖屏提示，横屏出现登录表单，数据属性为 landscape。截图 09–10 |
| B20 | 真实点赞收藏控件 | 通过 | 实际点击详情中的点赞和收藏，校验 aria-pressed 状态翻转 |
| B21 | XLSX 导入与已发帖学生删除限制 | 通过 | 上传本地生成的 XLSX 后验证入库，尝试删除已有发帖学生时出现关联记录阻止提示 |
| B22 | 通知与相册入口 | 通过 | 再次检查消息通知页，并探查帖子图片控件。未操作灯箱键盘和焦点行为 |

页面探测共 52 次，包含角色入口、有效页面及无效对象请求。以下记录 HTTP 最终响应，重定向后的 200 不代表原入口开放。检查过程中 Edge 页级脚本异常记录为 0 条，服务端另有 B17 的模板错误。

[检查结果 JSON](<C:/Users/hp/AppData/Local/Temp/campus-audit-77481315065c477097fcd268d241a612/results.json>) · [补充检查 JSON](<C:/Users/hp/AppData/Local/Temp/campus-audit-77481315065c477097fcd268d241a612/results-followup.json>) · [截图总览](<C:/Users/hp/AppData/Local/Temp/campus-audit-77481315065c477097fcd268d241a612/overview-contact.png>) · [服务器错误日志](<C:/Users/hp/AppData/Local/Temp/campus-audit-77481315065c477097fcd268d241a612/server-errors.log>)。临时目录清理后这些链接可能失效。

额外验证：`node --test scripts/test-login-particles.js` 5 项通过，覆盖粒子缓存、可见性切换、静止属性更新、减少动态效果和帧率一致性。离线预览在临时目录生成成功，大小 1,206,352 字节，未把离线交互等同线上交互。

### 实际页面探测清单

| 角色 | 请求路径 | 最终状态 | 最终页面 |
| --- | --- | --- | --- |
| 访客 | `/` | 200 | `/login` · 学生登录 · 校园回响 |
| 访客 | `/login` | 200 | `/login` · 学生登录 · 校园回响 |
| 访客 | `/admin/login` | 200 | `/admin/login` · 管理员登录 · 校园回响 |
| 访客 | `/student` | 200 | `/login` · 学生登录 · 校园回响 |
| 访客 | `/admin` | 200 | `/admin/login` · 管理员登录 · 校园回响 |
| 访客 | `/change-password` | 200 | `/login` · 学生登录 · 校园回响 |
| 访客 | `/missing-audit` | 404 | `/missing-audit` · 页面不存在 · 校园回响 |
| 学生 | `/student` | 200 | `/student` · 平台首页 · 校园回响 |
| 学生 | `/student/zone/study` | 200 | `/student/zone/study` · 学习交流区 · 校园回响 |
| 学生 | `/student/zone/life` | 200 | `/student/zone/life` · 生活交流区 · 校园回响 |
| 学生 | `/student/zone/invalid` | 200 | `/student` · 平台首页 · 校园回响 |
| 学生 | `/student/search?q=审计` | 200 | `/student/search` · 搜索帖子 · 校园回响 |
| 学生 | `/student/tag/考研` | 200 | `/student/tag/%E8%80%83%E7%A0%94` · #考研 · 校园回响 |
| 学生 | `/student/topics` | 200 | `/student/topics` · 话题 · 校园回响 |
| 学生 | `/student/featured` | 200 | `/student/featured` · 精选 · 校园回响 |
| 学生 | `/student/favorites` | 200 | `/student/favorites` · 我的收藏 · 校园回响 |
| 学生 | `/student/letters` | 200 | `/student/letters` · 信件 · 校园回响 |
| 学生 | `/student/letters/new` | 200 | `/student/letters/new` · 写信 · 校园回响 |
| 学生 | `/student/votes` | 200 | `/student/votes` · 投票 · 校园回响 |
| 学生 | `/student/me` | 200 | `/student/me` · 我的 · 校园回响 |
| 学生 | `/student/me/posts` | 200 | `/student/me/posts` · 我的帖子 · 校园回响 |
| 学生 | `/student/me/comments` | 200 | `/student/me/comments` · 我的评论 · 校园回响 |
| 学生 | `/student/notifications` | 200 | `/student/notifications` · 消息通知 · 校园回响 |
| 学生 | `/change-nickname` | 200 | `/change-nickname` · 修改网名 · 校园回响 |
| 学生 | `/change-password` | 200 | `/change-password` · 修改密码 · 校园回响 |
| 学生 | `/student/posts/new?draft=1` | 200 | `/student/posts/new` · 发布帖子 · 校园回响 |
| 学生 | `/student/letters/1` | 200 | `/student/letters/1` · 信件详情 · 校园回响 |
| 普通管理员 | `/admin/letters/1` | 200 | `/admin/letters/1` · 信件详情 · 校园回响 |
| 学生 | `/student/votes/1` | 200 | `/student/votes/1` · 投票详情 · 校园回响 |
| 普通管理员 | `/admin/votes/1` | 200 | `/admin/votes/1` · 投票统计 · 校园回响 |
| 普通管理员 | `/admin/votes/1/edit` | 200 | `/admin/votes/1/edit` · 修改投票时间 · 校园回响 |
| 普通管理员 | `/admin/posts/1` | 200 | `/admin/posts/1` · 帖子详情 · 校园回响 |
| 普通管理员 | `/admin/reports` | 200 | `/admin/reports` · 举报处理 · 校园回响 |
| 普通管理员 | `/admin` | 200 | `/admin` · 管理后台 · 校园回响 |
| 普通管理员 | `/admin/posts` | 200 | `/admin/posts` · 帖子管理 · 校园回响 |
| 普通管理员 | `/admin/comments` | 200 | `/admin/posts` · 帖子管理 · 校园回响 |
| 普通管理员 | `/admin/featured` | 200 | `/admin/featured` · 精选管理 · 校园回响 |
| 普通管理员 | `/admin/topics` | 200 | `/admin/topics` · 话题管理 · 校园回响 |
| 普通管理员 | `/admin/reports` | 200 | `/admin/reports` · 举报处理 · 校园回响 |
| 普通管理员 | `/admin/announcements` | 200 | `/admin/announcements` · 公告管理 · 校园回响 |
| 普通管理员 | `/admin/letters` | 200 | `/admin/letters` · 收到的信件 · 校园回响 |
| 普通管理员 | `/admin/votes` | 200 | `/admin/votes` · 投票管理 · 校园回响 |
| 普通管理员 | `/admin/votes/new` | 200 | `/admin/votes/new` · 创建投票 · 校园回响 |
| 普通管理员 | `/admin/students` | 200 | `/admin` · 管理后台 · 校园回响 |
| 普通管理员 | `/admin/admins` | 200 | `/admin` · 管理后台 · 校园回响 |
| 超管 | `/admin/students` | 200 | `/admin/students` · 学生账号 · 校园回响 |
| 超管 | `/admin/admins` | 200 | `/admin/admins` · 管理员账号 · 校园回响 |
| 学生 | `/student/notifications` | 200 | `/student/notifications` · 消息通知 · 校园回响 |
| 学生 | `/student/posts/1` | 200 | `/student/posts/1` · 帖子详情 · 校园回响 |
| 学生 | `/student/posts/999999` | 404 | `/student/posts/999999` · 帖子不存在 · 校园回响 |
| 学生 | `/student/letters/999999` | 403 | `/student/letters/999999` · 无法查看这封信 · 校园回响 |
| 学生 | `/student/votes/999999` | 200 | `/student/votes` · 投票 · 校园回响 |

### 全部显式路由

来源为本版本 Express 的 `app.get/post` 声明，数组路径按入口拆开，重复注册保留。普通静态加载、通用 middleware 与 404 兜底见 server.js。权限栏列的是声明守卫，资源级规则仍见前文。

| 方法 | 路径 | 声明入口权限 | 源码 |
| --- | --- | --- | --- |
| GET | `/healthz` | 路由内检查／公开 | [server.js:34](server.js#L34) |
| GET | `/avatars/:key.svg` | 路由内检查／公开 | [server.js:37](server.js#L37) |
| GET | `/uploads/:name` | 路由内检查／公开 | [server.js:346](server.js#L346) |
| GET | `/letters/attachments/:id` | 路由内检查／公开 | [server.js:520](server.js#L520) |
| GET | `/` | 路由内检查／公开 | [server.js:574](server.js#L574) |
| GET | `/login` | 路由内检查／公开 | [server.js:584](server.js#L584) |
| POST | `/login` | 路由内检查／公开 | [server.js:589](server.js#L589) |
| GET | `/admin/login` | 路由内检查／公开 | [server.js:612](server.js#L612) |
| POST | `/admin/login` | 路由内检查／公开 | [server.js:617](server.js#L617) |
| GET | `/change-password` | 路由内检查／公开 | [server.js:639](server.js#L639) |
| POST | `/change-password` | 路由内检查／公开 | [server.js:645](server.js#L645) |
| GET | `/change-nickname` | 学生 | [server.js:679](server.js#L679) |
| POST | `/change-nickname` | 学生 | [server.js:691](server.js#L691) |
| GET | `/student/sidebar-settings` | 学生，完成首次设置 | [server.js:727](server.js#L727) |
| POST | `/student/sidebar-settings` | 学生，完成首次设置 | [server.js:738](server.js#L738) |
| GET | `/student` | 学生，完成首次设置 | [server.js:759](server.js#L759) |
| GET | `/student/zone/:zone` | 学生，完成首次设置 | [server.js:877](server.js#L877) |
| GET | `/student/search` | 学生，完成首次设置 | [server.js:921](server.js#L921) |
| GET | `/student/tag/:name` | 学生，完成首次设置 | [server.js:959](server.js#L959) |
| GET | `/student/topics/updates` | 学生，完成首次设置 | [server.js:1001](server.js#L1001) |
| GET | `/student/topics` | 学生，完成首次设置 | [server.js:1005](server.js#L1005) |
| POST | `/student/topics/:name/follow` | 学生，完成首次设置 | [server.js:1027](server.js#L1027) |
| POST | `/student/topics/:name/unfollow` | 学生，完成首次设置 | [server.js:1042](server.js#L1042) |
| POST | `/student/avatar` | 学生，完成首次设置 | [server.js:1053](server.js#L1053) |
| GET | `/student/posts/new` | 学生，完成首次设置 | [server.js:1061](server.js#L1061) |
| POST | `/student/posts` | 学生，完成首次设置 | [server.js:1075](server.js#L1075) |
| GET | `/student/posts/:id` | 学生，完成首次设置 | [server.js:1179](server.js#L1179) |
| POST | `/student/posts/:id/solve` | 学生，完成首次设置 | [server.js:1187](server.js#L1187) |
| POST | `/student/posts/:id/accept` | 学生，完成首次设置 | [server.js:1203](server.js#L1203) |
| POST | `/student/posts/:id/comments` | 学生，完成首次设置 | [server.js:1221](server.js#L1221) |
| POST | `/student/posts/:id/delete` | 学生，完成首次设置 | [server.js:1269](server.js#L1269) |
| POST | `/student/comments/:id/delete` | 学生，完成首次设置 | [server.js:1281](server.js#L1281) |
| POST | `/student/posts/:id/like` | 学生，完成首次设置 | [server.js:1294](server.js#L1294) |
| POST | `/student/posts/:id/favorite` | 学生，完成首次设置 | [server.js:1308](server.js#L1308) |
| POST | `/api/student/posts/:id/like` | 学生，完成首次设置 | [server.js:1322](server.js#L1322) |
| POST | `/api/student/posts/:id/favorite` | 学生，完成首次设置 | [server.js:1337](server.js#L1337) |
| POST | `/api/student/posts/:id/react/:emoji` | 学生，完成首次设置 | [server.js:1352](server.js#L1352) |
| GET | `/student/favorites` | 学生，完成首次设置 | [server.js:1367](server.js#L1367) |
| POST | `/student/posts/:id/report` | 学生，完成首次设置 | [server.js:1393](server.js#L1393) |
| POST | `/student/comments/:id/report` | 学生，完成首次设置 | [server.js:1409](server.js#L1409) |
| GET | `/student/featured` | 学生，完成首次设置 | [server.js:1425](server.js#L1425) |
| GET | `/student/letters` | 学生，完成首次设置 | [server.js:1459](server.js#L1459) |
| GET | `/student/letters/new` | 学生，完成首次设置 | [server.js:1484](server.js#L1484) |
| POST | `/student/letters` | 学生，完成首次设置 | [server.js:1486](server.js#L1486) |
| GET | `/student/letters/:id` | 学生，完成首次设置 | [server.js:1532](server.js#L1532) |
| POST | `/student/letters/:id/reply` | 学生，完成首次设置 | [server.js:1543](server.js#L1543) |
| POST | `/student/letters/:id/delete` | 学生，完成首次设置 | [server.js:1588](server.js#L1588) |
| GET | `/student/notifications` | 学生，完成首次设置 | [server.js:1620](server.js#L1620) |
| POST | `/student/notifications/read` | 学生，完成首次设置 | [server.js:1634](server.js#L1634) |
| GET | `/student/me` | 学生，完成首次设置 | [server.js:1643](server.js#L1643) |
| GET | `/student/me/posts` | 学生，完成首次设置 | [server.js:1656](server.js#L1656) |
| GET | `/student/me/comments` | 学生，完成首次设置 | [server.js:1656](server.js#L1656) |
| GET | `/admin` | 管理员，完成首次设置 | [server.js:1683](server.js#L1683) |
| GET | `/admin/posts` | 管理员，完成首次设置 | [server.js:1688](server.js#L1688) |
| GET | `/admin/posts/:id` | 管理员，完成首次设置 | [server.js:1726](server.js#L1726) |
| POST | `/admin/posts/:id/reply` | 管理员，完成首次设置 | [server.js:1734](server.js#L1734) |
| POST | `/admin/posts/:id/delete` | 管理员，完成首次设置 | [server.js:1752](server.js#L1752) |
| POST | `/admin/posts/:id/feature` | 管理员，完成首次设置 | [server.js:1761](server.js#L1761) |
| POST | `/admin/posts/:id/unfeature` | 管理员，完成首次设置 | [server.js:1769](server.js#L1769) |
| GET | `/admin/comments` | 管理员，完成首次设置 | [server.js:1776](server.js#L1776) |
| POST | `/admin/comments/:id/delete` | 管理员，完成首次设置 | [server.js:1781](server.js#L1781) |
| GET | `/admin/topics` | 管理员，完成首次设置 | [server.js:1801](server.js#L1801) |
| POST | `/admin/topics/add` | 管理员，完成首次设置 | [server.js:1811](server.js#L1811) |
| POST | `/admin/topics/rename` | 管理员，完成首次设置 | [server.js:1821](server.js#L1821) |
| POST | `/admin/topics/delete` | 管理员，完成首次设置 | [server.js:1831](server.js#L1831) |
| GET | `/admin/announcements` | 管理员，完成首次设置 | [server.js:1837](server.js#L1837) |
| POST | `/admin/announcements/add` | 管理员，完成首次设置 | [server.js:1845](server.js#L1845) |
| POST | `/admin/announcements/pin` | 管理员，完成首次设置 | [server.js:1854](server.js#L1854) |
| POST | `/admin/announcements/delete` | 管理员，完成首次设置 | [server.js:1860](server.js#L1860) |
| GET | `/admin/featured` | 管理员，完成首次设置 | [server.js:1865](server.js#L1865) |
| GET | `/admin/reports` | 管理员，完成首次设置 | [server.js:1879](server.js#L1879) |
| POST | `/admin/reports/:id/handle` | 管理员，完成首次设置 | [server.js:1897](server.js#L1897) |
| POST | `/admin/reports/:id/dismiss` | 管理员，完成首次设置 | [server.js:1917](server.js#L1917) |
| GET | `/admin/letters` | 管理员，完成首次设置 | [server.js:1926](server.js#L1926) |
| GET | `/admin/letters/:id` | 管理员，完成首次设置 | [server.js:1941](server.js#L1941) |
| POST | `/admin/letters/:id/reply` | 管理员，完成首次设置 | [server.js:1950](server.js#L1950) |
| POST | `/admin/letters/:id/delete` | 管理员，完成首次设置 | [server.js:1972](server.js#L1972) |
| POST | `/admin/letters/:id/close` | 管理员，完成首次设置 | [server.js:1979](server.js#L1979) |
| GET | `/admin/students` | 超管，完成首次设置 | [server.js:1986](server.js#L1986) |
| POST | `/admin/students/import` | 超管，完成首次设置 | [server.js:1991](server.js#L1991) |
| POST | `/admin/students/:id/reset-password` | 超管，完成首次设置 | [server.js:2063](server.js#L2063) |
| POST | `/admin/students/:id/delete` | 超管，完成首次设置 | [server.js:2075](server.js#L2075) |
| GET | `/admin/admins` | 超管，完成首次设置 | [server.js:2106](server.js#L2106) |
| POST | `/admin/admins/create` | 超管，完成首次设置 | [server.js:2111](server.js#L2111) |
| POST | `/admin/admins/:id/reset-password` | 超管，完成首次设置 | [server.js:2135](server.js#L2135) |
| POST | `/admin/admins/:id/toggle` | 超管，完成首次设置 | [server.js:2148](server.js#L2148) |
| GET | `/admin/votes` | 管理员，完成首次设置 | [server.js:2162](server.js#L2162) |
| GET | `/admin/votes/new` | 管理员，完成首次设置 | [server.js:2178](server.js#L2178) |
| POST | `/admin/votes` | 管理员，完成首次设置 | [server.js:2183](server.js#L2183) |
| GET | `/admin/votes/:id` | 管理员，完成首次设置 | [server.js:2209](server.js#L2209) |
| GET | `/admin/votes/:id/edit` | 管理员，完成首次设置 | [server.js:2224](server.js#L2224) |
| POST | `/admin/votes/:id/edit` | 管理员，完成首次设置 | [server.js:2236](server.js#L2236) |
| GET | `/student/votes` | 学生，完成首次设置 | [server.js:2265](server.js#L2265) |
| GET | `/student/votes/:id` | 学生，完成首次设置 | [server.js:2281](server.js#L2281) |
| POST | `/student/votes/:id` | 学生，完成首次设置 | [server.js:2302](server.js#L2302) |
| GET | `/logout` | 路由内检查／公开 | [server.js:2323](server.js#L2323) |
| GET | `/student/sidebar-settings` | 学生，完成首次设置，先注册版本已响应 | [lib/student-personalization.js:5](lib/student-personalization.js#L5) |
| POST | `/student/sidebar-settings` | 学生，完成首次设置，先注册版本已响应 | [lib/student-personalization.js:10](lib/student-personalization.js#L10) |
| GET | `/student/notes` | 学生，完成首次设置 | [lib/student-personalization.js:20](lib/student-personalization.js#L20) |
| POST | `/student/notes` | 学生，完成首次设置 | [lib/student-personalization.js:24](lib/student-personalization.js#L24) |
| POST | `/student/drafts/:id/move-to-notes` | 学生，完成首次设置 | [lib/student-personalization.js:55](lib/student-personalization.js#L55) |
| GET | `/student/drafts` | 学生，完成首次设置 | [lib/student-personalization.js:73](lib/student-personalization.js#L73) |
| POST | `/student/drafts` | 学生，完成首次设置 | [lib/student-personalization.js:77](lib/student-personalization.js#L77) |

共 103 条声明入口（含重复及两个合并数组路径）。

### 界面控件源码索引

这张表追踪 EJS 中显式表单目标、带 ID 的对话框和按钮声明行，供接手时定位次级操作。EJS 表达式以花括号标记。动态添加的随手记、草稿、图片预览、确认框、分页、话题选择等还需查看第 4 节关联的 JS。按钮行号是源码覆盖证据，实际点击记录以 B 编号为准。

| 模板 | 表单目标或对话框 ID | 按钮行号 |
| --- | --- | --- |
| [admin-admins.ejs](views/admin-admins.ejs#L18) | `/admin/admins/create`、`/admin/admins/{ a.id }/toggle`、`/admin/admins/{ a.id }/reset-password` | 18、39、42 |
| [admin-announcements.ejs](views/admin-announcements.ejs#L20) | `/admin/announcements/add`、`/admin/announcements/pin`、`/admin/announcements/delete` | 20、38、41 |
| [admin-comments.ejs](views/admin-comments.ejs#L35) | `/admin/comments/{ c.id }/delete` | 35 |
| [admin-featured.ejs](views/admin-featured.ejs#L29) | `/admin/posts/{ p.id }/unfeature` | 29 |
| [admin-letter-detail.ejs](views/admin-letter-detail.ejs#L27) | `/admin/letters/{ letter.id }/reply`、`/admin/letters/{ letter.id }/close`、`/admin/letters/{ letter.id }/delete` | 27、33、43 |
| [admin-login.ejs](views/admin-login.ejs#L44) | `/admin/login` | 44、60 |
| [admin-post-detail.ejs](views/admin-post-detail.ejs#L28) | `/admin/posts/{ post.id }/unfeature`、`/admin/posts/{ post.id }/feature`、`/admin/posts/{ post.id }/delete`、`/admin/comments/{ c.id }/delete`、`/admin/reports/{ r.id }/handle`、`/admin/reports/{ r.id }/dismiss`、`/admin/posts/{ post.id }/reply{ zoneQuery }` | 28、33、38、63、74、78、102 |
| [admin-posts.ejs](views/admin-posts.ejs#L45) | `/admin/posts/{ p.id }/unfeature`、`/admin/posts/{ p.id }/feature`、`/admin/posts/{ p.id }/delete` | 45、50、55 |
| [admin-reports.ejs](views/admin-reports.ejs#L36) | `/admin/reports/{ r.id }/handle`、`/admin/reports/{ r.id }/dismiss` | 36、41 |
| [admin-students.ejs](views/admin-students.ejs#L14) | `/admin/students/import`、`/admin/students/{ s.id }/reset-password`、`/admin/students/{ s.id }/delete` | 14、39、42 |
| [admin-topics.ejs](views/admin-topics.ejs#L26) | `/admin/topics/delete`、`/admin/topics/rename`、`/admin/topics/add` | 26、29、37、38、47 |
| [change-nickname.ejs](views/change-nickname.ejs#L42) | `/change-nickname` | 42 |
| [change-password.ejs](views/change-password.ejs#L41) | `/change-password` | 41、62、78 |
| [create-post.ejs](views/create-post.ejs#L45) | `/student/posts`、`composeTopicPicker` | 45、49、69、70、84 |
| [favorites.ejs](views/favorites.ejs#L21) | — | 21 |
| [featured-list.ejs](views/featured-list.ejs#L27) | — | 27 |
| [letter-detail.ejs](views/letter-detail.ejs#L28) | `/student/letters/{ letter.id }/delete`、`/student/letters/{ letter.id }/reply` | 28、46 |
| [letter-new.ejs](views/letter-new.ejs#L45) | `/student/letters` | 45 |
| [login.ejs](views/login.ejs#L75) | `/login` | 75、91 |
| [admin-sidebar.ejs](views/partials/admin-sidebar.ejs#L12) | — | 12 |
| [avatar-settings.ejs](views/partials/avatar-settings.ejs#L19) | `/student/avatar` | 19 |
| [exchange-filters.ejs](views/partials/exchange-filters.ejs#L7) | `{ filterAction }` | 7、39 |
| [header.ejs](views/partials/header.ejs#L49) | — | 49 |
| [ig-card.ejs](views/partials/ig-card.ejs#L46) | — | 46、52、55 |
| [notes.ejs](views/partials/notes.ejs#L4) | `noteBrowser`、`noteReader`、`notePhoto`、`noteEditor` | 4、6、13、18、21、32 |
| [page-hero.ejs](views/partials/page-hero.ejs#L20) | `/student/topics/{ encodeURIComponent(followName) }/{ following ? 'unfollow' : 'follow' }` | 20 |
| [report-modal.ejs](views/partials/report-modal.ejs#L15) | `report` | 15、16 |
| [student-sidebar.ejs](views/partials/student-sidebar.ejs#L18) | — | 18 |
| [topic-follow.ejs](views/partials/topic-follow.ejs#L3) | `/student/topics/{ encodeURIComponent(topicName) }/{ following ? 'unfollow' : 'follow' }` | 3 |
| [zone-sidebar.ejs](views/partials/zone-sidebar.ejs#L16) | — | 16 |
| [post-detail.ejs](views/post-detail.ejs#L25) | `/student/posts/{ post.id }/solve{ postQuery }`、`/student/posts/{ post.id }/delete{ postQuery }`、`/student/comments/{ best.id }/delete{ postQuery }`、`/student/posts/{ post.id }/accept{ postQuery }`、`/student/comments/{ c.id }/delete{ postQuery }`、`/student/posts/{ post.id }/comments{ postQuery }` | 25、35、38、62、65、73、95、98、118、137、140、160、184 |
| [search.ejs](views/search.ejs#L17) | `/student/search` | 17、25、77、82、84、89、94、100、104、105、139 |
| [student-home.ejs](views/student-home.ejs#L28) | `/student/search` | 28 |
| [student-me.ejs](views/student-me.ejs#L17) | — | 17 |
| [student-notifications.ejs](views/student-notifications.ejs#L10) | `read` | 10 |
| [student-vote-detail.ejs](views/student-vote-detail.ejs#L49) | `vote` | 49 |
| [tag-list.ejs](views/tag-list.ejs#L32) | — | 32 |
| [topics.ejs](views/topics.ejs#L57) | `/student/topics/{ encodeURIComponent(t.name) }/{ following ? 'unfollow' : 'follow' }` | 57 |
| [vote-edit.ejs](views/vote-edit.ejs#L17) | `/admin/votes/{ vote.id }/edit` | 17 |
| [vote-new.ejs](views/vote-new.ejs#L22) | `/admin/votes` | 22 |
| [zone-list.ejs](views/zone-list.ejs#L24) | `/student/search` | 24、44 |
