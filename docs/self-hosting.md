# SQL 搭子部署与运维

本地开发和首次登录见 [README](../README.md)。

## 配置与生产启动

项目读取进程环境变量。如需使用 `.env` 里的值，请先将它们导入进程环境。以下命令适用于 PowerShell。

```powershell
$env:NODE_ENV = 'production'
$env:SQL_BUDDY_HOST = '127.0.0.1'
$env:SQL_BUDDY_PORT = '8787'
$env:SQL_BUDDY_DB_PATH = 'D:\sql-buddy-data\sql-buddy.sqlite'
$env:SQL_BUDDY_ALLOWED_ORIGIN = 'https://sql.example.com'
npm run build
npm start
```

将示例域名和数据库路径替换为实际值。生产服务同时提供构建后的页面和 API，请通过 HTTPS 反向代理将两者发布到同一个域名。`NODE_ENV=production` 会启用安全 Cookie。允许的来源必须与公开访问的协议、域名和端口一致，填写格式见示例。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `SQL_BUDDY_HOST` | `127.0.0.1` | API 监听地址 |
| `SQL_BUDDY_PORT` | `8787` | API 监听端口 |
| `SQL_BUDDY_DB_PATH` | `data/sql-buddy.sqlite` | SQLite 文件，相对路径以启动目录解析 |
| `SQL_BUDDY_ALLOWED_ORIGIN` | `http://127.0.0.1:5173` | 允许发起变更请求的准确来源 |
| `NODE_ENV` | 未设置 | 设置为 `production` 后提供静态构建并启用安全 Cookie |

以单实例方式部署。数据库目录必须位于持久磁盘，且提供给运行用户读写权限。

## 进度与备份

审核通过的账号使用自己的云端进度。首次发现有效的旧本机进度时，用户明确选择“导入本机进度”或“使用云端进度”。离线缓存只供浏览，答题提交、奖励领取、保护购买和重置均不可写入。退出登录清除本机账号缓存，保留服务端学习数据。

同一浏览器的标签页共用登录状态。切换账号后，其他页面会重新确认身份，并按账号隔离待处理操作。API 请求最多等待 15 秒，超时后按网络失败处理，可重试或查看该账号已有的只读缓存。

备份前先正常停止服务（例如在运行终端按 `Ctrl+C`），关闭所有访问该数据库的进程，让 SQLite 完成关闭和 WAL 检查点，再复制 `SQL_BUDDY_DB_PATH` 指向的文件到备份位置。不要在服务运行中只复制 `.sqlite` 主文件。若上次异常退出，应先用 SQLite 工具执行 `PRAGMA wal_checkpoint(TRUNCATE);` 并关闭连接后再复制。

恢复时停止服务，保留现有数据库作为回退副本，将备份复制到配置的数据库路径，确认文件权限后启动。若遗留同名 `-wal` 或 `-shm` 文件，应在所有连接关闭后随旧数据库一起移到回退目录，避免与恢复文件混用。备份包含账号、密码哈希、审核记录和进度，应限制访问。

## 浏览器测试

先安装 Playwright 的 Chromium，再运行桌面和手机测试。

```sh
npx playwright install chromium
npm run e2e
```

测试会重建独立的 `test-results/sql-buddy-e2e.sqlite`，并使用默认开发端口 5173 和 8787。运行前请让这两个端口空闲。准备脚本不会读取或删除 `SQL_BUDDY_DB_PATH` 指向的生产文件。
