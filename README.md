# SQL 搭子

SQL 搭子是一个中文 SQL 练习网站。点击词块拼出查询，提交后查看逐子句反馈，以及这条 SQL 在样例数据上返回的结果。适合刚开始学 SQL，或想复习查询写法的人。

[本地运行](#本地运行) · [部署与备份](docs/self-hosting.md)

## 做一题是什么样

![SQL 搭子做题流程：读题、点词块拼 SQL、检查答案。答对后继续，答错后查看详细反馈、修改并重试。](docs/images/sql-buddy-exercise-flow.png)

以「找出高薪员工」为例。在令牌库里点选 `SELECT`、`FROM`、`WHERE` 和对应词块，拼出查询。点「检查答案」后，可以看到样例结果。拼错时，可以根据标记调整对应的子句，再提交一次。

![「找出高薪员工」练习页面，展示题目、令牌库、已拼好的 SQL 和样例查询结果](docs/images/sql-buddy-exercise.png)

- **跟着学习路径练**。11 章、54 道常规题和 11 个章节挑战，从筛选和分组练到关联、子查询、日期报表和窗口函数。
- **挑薄弱的知识点练**。「自由练习」按知识点和难度筛题。部分题目有参考答案或逐步演示。
- **把做错的题再做一遍**。错题本推荐到期题目。每日任务、XP 和连续学习记录都随账号保存。

## 本地运行

推荐使用 **Node.js 24.x（24.15.0 起）**。其他支持的版本见 [package.json](package.json)。

```sh
git clone https://github.com/heolise/sql-buddy.git
cd sql-buddy
npm ci
npm run dev
```

保持开发服务运行，在另一个终端进入同一个 `sql-buddy` 目录，创建管理员账号。

```sh
npm run admin:create
```

按提示设置用户名和密码。打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)，使用该账号登录即可开始练习。其他用户可从登录页提交注册申请，管理员在「审核后台」通过后，他们就能开始练习。

SQLite 数据库首次运行时自动创建，默认保存在 `data/sql-buddy.sqlite`。前端使用 React 和 Vite，账号及进度由 Node.js 和 SQLite 管理。练习中的样例 SQL 由浏览器里的 SQLite 执行。

## 开发与部署

```sh
npm test       # 前端和服务端测试
npm run build  # 类型检查和生产构建
```

生产启动、环境变量、SQLite 备份和浏览器测试见 [部署与运维](docs/self-hosting.md)。目录结构和协作规则见 [AGENTS.md](AGENTS.md)。

本项目采用 [MIT 许可证](https://github.com/heolise/sql-buddy/blob/main/LICENSE)。
