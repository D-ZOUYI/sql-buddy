# 仓库规则盘点

范围为 `b063c6a` 中受 Git 跟踪的全部 Markdown，以及原根指令引用的 `master:DESIGN.md`。字节数取 Git blob，按 LF 计，避免 Windows 检出时 CRLF 影响。其他 worktree、个人技能与 `.superpowers/` 中的本地头脑风暴预览属于独立工作区或生成材料。

## 根指令逐条归类

| 原条款 | 类别 | 依据和处理 |
| --- | --- | --- |
| 框架、版本和目录职责，组件、图片、文档入口 | 重复 | `package.json`、目录树、文件名和模块导入可定位。删除目录概览。 |
| 单测和 E2E 的存放路径及命名 | 可强制 | Vitest 与 Playwright 的 include、testDir、testMatch 决定测试发现。移出根指令。 |
| 单一主模块、最多两个关联模块、默认只读目标代码与规格、排除旧计划 | 判断候选 | 模块归属和依赖需要理解任务，固定数量与阅读上限无法作为可靠的代码检查。由 A 提供完整条款。 |
| 课程、练习、演示、成长、任务、复习、账号、云同步、布局的九行索引 | 重复及判断候选 | 路径和入口与文件树重复。模块所有权、先读设计、复用设计模式属于判断。完整索引参加 A，领域入口参加 B。 |
| `DESIGN.md`、功能设计与 `master` 回退引用 | 判断候选 | 具体布局取舍和视觉审核无法由编译器决定。设计参考在 A、B 可用。仓库主分支曾依赖本地分支中的文件。 |
| 功能 UI 归属、计奖规则的归属 | 可强制及判断候选 | Lint 拦截显示层直接导入底层计奖、账本、领取和提交写路径。功能 UI 文件放置与复用依赖上下文。 |
| 自由格式、规格提纲、实施步骤与历史分开 | 判断候选 | 文档格式属于编辑选择。A 评估额外文字。 |
| 涉及数据、权限或奖励时考虑兼容与回退 | 判断候选 | 测试保护已知格式，新增发布边界仍需判断。纳入 C 的唯一规则。 |
| dev、admin、test、coverage、build、start、e2e 命令及用途 | 重复 | `package.json` 与运维说明已有可执行定义。 |
| 使用支持的 Node、依赖变更后安装 | 可强制 | `engines` 加 `engine-strict` 拒绝不支持的 Node，CI 使用 `npm ci` 核对清单与锁文件。 |
| 严格 TS、大小写一致 | 可强制 | `tsconfig.app.json`、`tsconfig.server.json` 和构建检查。 |
| 两空格、函数组件、只读 props、PascalCase、描述性工具名 | 重复及判断候选 | 现有声明、调用与目录已体现惯例。兼容的只读契约由 TypeScript 检查。组件命名和格式没有新增全仓机械禁令。 |
| 语义化 HTML、可访问名称、复用 CSS 变量 | 可强制及判断候选 | 现有角色、键盘、名称、对比度、布局测试进 CI。新组件的语义和视觉复用需要审阅实际交互。 |
| 使用 `apply_patch` | 判断候选 | 这是编辑工具偏好。A 评估，产出本身无法判定使用了哪个编辑器。 |
| 禁止提交生成物、数据库、会话、凭据 | 可强制及判断候选 | `.gitignore` 加 Git 路径检查拦截已跟踪的已知文件名和目录。CI 使用 Gitleaks 扫描跟踪内容里的已知凭据模式。 |
| 行为变更必须补测试、优先按角色查询 | 可强制及判断候选 | 测试发现和执行可强制。测试是否覆盖新行为由改动及探针验证。 |
| PR 前测试、构建和桌面/390px 端到端检查，无固定覆盖率阈值 | 可强制及重复 | CI 执行检查，移动视口来自 Playwright 配置。移出根指令。 |
| Conventional Commits、集中提交、PR 验证说明及截图、保留无关改动 | 判断候选 | 提交类型前缀可以由正则校验，但改动是否集中、PR 内容和截图是否充分、改动归属需要审阅。A 评估。 |
| 生产变量、`.env` 载入方式、SQLite 备份 | 重复及判断候选 | 环境读取由配置实现，操作次序由运维说明提供。根指令无需重复。 |
| 仅已审核账号可写、修订冲突保护、离线只读 | 可强制 | 进度服务、路由与客户端隔离测试进 CI。新增待审、驳回、停用账号直接调用三条写路由的回归。 |
| E2E 清理仅触及专用数据库 | 可强制 | `prepare-e2e.ts` 固定路径并检查链接，既有测试验证生产文件保留。CI 执行该测试。 |

## 文件清单

“历史”表示该文件的命令、检查表和实施步骤只记录当时工作。它们随 A 出现，作为阅读干扰参与实验。运维、待办和产品用法按各自用途保留。

| Git 路径 | 字节 | 分类和关键内容 |
| --- | ---: | --- |
| `AGENTS.md` | 7,333 | 混合。逐条分类见上表。 |
| `master:DESIGN.md` | 30,834 | 判断候选是视觉方向及设计取舍。颜色值、CSS、组件和响应式示例大多可从实现核对。 |
| `README.md` | 2,711 | 产品用法和初次运行。可复制命令有读者用途，技术栈与脚本已有代码来源。 |
| `docs/self-hosting.md` | 3,123 | 操作判断是备份、恢复和部署顺序。变量名、默认值、测试目录与代码重复。 |
| `docs/ux-feature-backlog.md` | 2,870 | 待办与真实用户反馈。未实施的产品判断不能从代码推断。 |
| `docs/course-expansion-2026-10-08.md` | 2,255 | 历史交付。题量、样例、测试结果与课程和验收记录对应。 |
| `docs/superpowers/specs/2026-08-31-sql-click-learning-design.md` | 14,130 | 初始设计。教学取舍是判断候选，旧题库、路由、存储和验证步骤分别已实现或被后续版本替代。 |
| `docs/superpowers/specs/2026-09-02-visual-refresh-design.md` | 4,797 | 视觉层次和页面取舍是判断候选。样式值和自动验收对应 CSS 与浏览器测试。 |
| `docs/superpowers/specs/2026-09-03-sql-v2-rewards-design.md` | 20,708 | 产品节奏和迁移取舍是判断候选。XP、日期、账本、状态转换和失败处理可测试。 |
| `docs/superpowers/specs/2026-09-06-icon-motion-design.md` | 13,155 | 插图家族、图标用途、动效时机含视觉判断。资产、组件、时间、减弱动效和布局检查有现成实现或测试。 |
| `docs/superpowers/specs/2026-09-28-growth-status-layout-fix-design.md` | 1,908 | 视觉改版的历史问题与设计取舍。网格结构、动效约束、测试命令由当前实现和测试可证。 |
| `docs/superpowers/specs/2026-09-28-sql-v3-accounts-design.md` | 18,027 | 审核、显式导入和账号交接的产品取舍是判断候选。状态、API、模式、隔离和版本由运行时及测试强制。 |
| `docs/superpowers/specs/2026-10-08-daily-quests-design.md` | 2,414 | 功能设计。达标条件、金额、重复领取、云同步和只读可测试。卡片位置和视觉强调是判断候选，参加 B 对照。 |
| `docs/superpowers/specs/2026-10-08-difficulty-and-solutions-design.md` | 2,368 | 教学分级依据与参考答案意图是判断候选。等级、顺序、点击流程、可执行 SQL 和持久化已有测试。旧题量与现状重复且已过期。 |
| `docs/superpowers/specs/2026-10-08-query-demos-design.md` | 5,164 | 教学解释、示例数据来源、与真实执行计划的边界是判断候选。三题配置、解锁与可访问性可验证。 |
| `docs/superpowers/specs/2026-10-08-smart-review-design.md` | 3,604 | 推荐可解释性和学习路径优先级是判断候选。间隔、去重、日期、离线与推荐顺序由测试验证。 |
| `docs/superpowers/plans/2026-08-31-sql-click-learning-implementation.md` | 29,789 | 历史。首版建站步骤、样例代码与用例均对应已交付功能。 |
| `docs/superpowers/plans/2026-09-03-sql-v2-core.md` | 47,128 | 历史。旧账本实现及检查表，代码保存在 Git。 |
| `docs/superpowers/plans/2026-09-03-sql-v2-delivery.md` | 3,442 | 历史。V2 批次分工与当时工作区边界。 |
| `docs/superpowers/plans/2026-09-03-visual-refresh.md` | 7,479 | 历史。视觉改版执行与当时的 QA。 |
| `docs/superpowers/plans/2026-09-04-sql-v2-persistence.md` | 18,186 | 历史。迁移、事务和保存失败实现步骤。 |
| `docs/superpowers/plans/2026-09-05-sql-v2-growth-ui.md` | 9,101 | 历史。月历、成长卡和兑换实现步骤。 |
| `docs/superpowers/plans/2026-09-06-icon-motion-implementation.md` | 46,271 | 历史。插图、图标与动画实施批次。 |
| `docs/superpowers/plans/2026-09-28-growth-status-layout-fix.md` | 8,029 | 历史。布局修复步骤和旧截图验收。 |
| `docs/superpowers/plans/2026-09-28-sql-v3-accounts-implementation.md` | 71,660 | 历史。账号与云同步落地步骤和旧验收。 |
| `docs/superpowers/plans/2026-10-08-daily-quests.md` | 6,069 | 历史。每日任务分批实施和验收。 |
| `docs/superpowers/plans/2026-10-08-difficulty-and-solutions.md` | 6,259 | 历史。分级与参考答案实施。 |
| `docs/superpowers/plans/2026-10-08-query-demos.md` | 15,272 | 历史。条件解锁、演示数据和浏览器交付。 |
| `docs/superpowers/plans/2026-10-08-smart-review.md` | 7,736 | 历史。调度、错题本和验收记录。 |
| `docs/experiments/daily-quest-spec-ab/spec-a.md` | 8,530 | 历史实验稿。重复当前规则和校验，部分技能限制缺少依据。 |
| `docs/experiments/daily-quest-spec-ab/spec-b.md` | 8,043 | 历史实验稿。重复日初计划、流水与领取校验。 |
| `docs/experiments/daily-quest-spec-ab/results.md` | 4,816 | 历史实验结果及本次改价任务的出处。 |
| `grill-me-sessions/sql-duolingo.grill.md` | 8,893 | 历史访谈。产品和教学取舍的原始记录。 |
| `grill-me-sessions/sql-v2.grill.md` | 7,950 | 历史访谈。早期计奖取舍与原始决定。 |
