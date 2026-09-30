# SQL 搭子

通过点击 SQL 语句块练习查询，包含学习路径、错题复习、XP、宝石和连续学习记录。第三版采用 React + Node.js + SQLite：用户提交注册申请，管理员审核通过后才能学习，进度保存到账号的云端快照。

## 本地运行

使用 `package.json` 支持的 Node.js 版本：22.x（至少 22.22.2）、24.x（至少 24.15.0），或 26 及以上。运行前安装依赖：

```powershell
npm install
npm run dev
```

开发页面默认在 `http://127.0.0.1:5173`，API 默认在 `http://127.0.0.1:8787`；Vite 将 `/api` 转发给 API。SQLite 默认位于 `data/sql-buddy.sqlite`，首次启动会自动建立目录并执行迁移。

在另一个交互式终端创建管理员：

```powershell
npm run admin:create
```

按提示输入用户名和密码，密码输入会被遮盖。管理员直接处于已通过状态，可登录后打开“审核后台”。创建管理员与运行服务必须使用同一个 `SQL_BUDDY_DB_PATH`。用户名只接受汉字、英文字母和数字，规范化后为 2–20 个字符；密码至少 8 个字符，无大小写或符号组合要求。

普通用户提交用户名、密码和申请理由后等待审核。驳回用户可修改理由重新提交；停用用户不能进入学习区。第三版没有密码找回或密码重置功能，请妥善保存账号凭据。

## 配置与生产启动

配置通过进程环境变量读取，项目不会自动加载 `.env`。在 PowerShell 中设置变量后启动：

```powershell
$env:NODE_ENV = 'production'
$env:SQL_BUDDY_HOST = '127.0.0.1'
$env:SQL_BUDDY_PORT = '8787'
$env:SQL_BUDDY_DB_PATH = 'D:\sql-buddy-data\sql-buddy.sqlite'
$env:SQL_BUDDY_ALLOWED_ORIGIN = 'https://sql.example.com'
npm run build
npm start
```

将示例域名和数据库路径替换为实际值。生产服务同时提供构建后的页面和 API，应由 HTTPS 反向代理发布到同一个域名。`NODE_ENV=production` 会启用安全 Cookie；允许的来源必须是准确的公开协议、域名和端口，不包含路径或末尾斜杠。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `SQL_BUDDY_HOST` | `127.0.0.1` | API 监听地址 |
| `SQL_BUDDY_PORT` | `8787` | API 监听端口 |
| `SQL_BUDDY_DB_PATH` | `data/sql-buddy.sqlite` | SQLite 文件，相对路径以启动目录解析 |
| `SQL_BUDDY_ALLOWED_ORIGIN` | `http://127.0.0.1:5173` | 允许发起变更请求的准确来源 |
| `NODE_ENV` | 未设置 | 设置为 `production` 后提供静态构建并启用安全 Cookie |

数据库目录必须位于持久磁盘，且运行用户具有读写权限。当前部署方式是单实例服务；不要让多个实例使用临时磁盘分别保存同一应用的数据。

## 进度与备份

审核通过的账号使用自己的云端进度。首次发现有效的旧本机进度时，用户明确选择“导入本机进度”或“使用云端进度”。离线缓存只供浏览，答题提交、奖励领取、保护购买和重置均不可写入。退出登录清除本机账号缓存，保留服务端学习数据。

同一浏览器的标签页共用登录状态。切换账号后，其他页面会重新确认身份；旧账号的待处理操作不能写入新账号。API 请求最多等待 15 秒，超时后按网络失败处理，可重试或查看该账号已有的只读缓存。

备份前先正常停止服务（例如在运行终端按 `Ctrl+C`），关闭所有访问该数据库的进程，让 SQLite 完成关闭和 WAL 检查点，再复制 `SQL_BUDDY_DB_PATH` 指向的文件到备份位置。不要在服务运行中只复制 `.sqlite` 主文件。若上次异常退出，应先用 SQLite 工具执行 `PRAGMA wal_checkpoint(TRUNCATE);` 并关闭连接后再复制。

恢复时停止服务，保留现有数据库作为回退副本，将备份复制到配置的数据库路径，确认文件权限后启动。若遗留同名 `-wal` 或 `-shm` 文件，应在所有连接关闭后随旧数据库一起移到回退目录，避免与恢复文件混用。备份包含账号、密码哈希、审核记录和进度，应限制访问。

## 开发与验收

```powershell
npm install
npm run dev
npm run admin:create
npm test          # 前端组件/规则与服务端测试
npm run coverage  # 前端和服务端覆盖率报告
npm run build     # 类型检查、前端构建和服务端打包
npm start         # 运行已构建的生产服务
npm run e2e:prepare
npm run e2e       # 独立测试数据库中的桌面、手机和账号流程
```

浏览器测试只使用 `test-results/sql-buddy-e2e.sqlite`，每次准备时重建该测试文件；准备脚本不会读取或删除 `SQL_BUDDY_DB_PATH` 指向的生产文件。运行前安装 Playwright 浏览器（`npx playwright install chromium`）。源码和协作规则见 [AGENTS.md](./AGENTS.md)；方案记录位于 `docs/superpowers/`。
