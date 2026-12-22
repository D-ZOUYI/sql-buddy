# 仓库规则瘦身与盲测消融报告

盘点起点为 `b063c6a`，覆盖 33 份跟踪的 Markdown 与根指令引用的一份设计参考。字节数和逐条处理见[规则盘点](inventory.md)。任务文本、探针和中位数淘汰线见[预注册](protocol.md)。

## 自动检查

| 检查 | 实际拦截或验证的内容 |
| --- | --- |
| `npm ci` 与 TypeScript 构建 | 依赖清单与锁文件不一致、Node 不受支持、严格类型及生产构建错误 |
| `npm run lint` | 进度模块外直接调用计奖或提交写路径，以及 Git 已跟踪的生成物、数据库和已知会话文件 |
| 客户端、服务端与 Playwright | 权限、修订冲突、离线只读、E2E 数据库隔离，以及桌面与 390px 学习流程 |
| Gitleaks | CI 扫描 Git 跟踪内容中的已知凭据模式，输出隐去检测值。本地用项目快照及合成凭据验证正反结果。[Gitleaks 文档](https://github.com/gitleaks/gitleaks#usage) |

权限覆盖新增待审、驳回、停用账号对保存、导入与重置的直接请求，验证拒绝时无进度记录。用手工的 Lint 正反样例验证组件可读每日任务，不能越过 Provider 领取奖励。用临时 Git 索引验证允许普通文件并拒绝强制加入的会话文件。凭据扫描加入 CI 时三组快照已冻结，改价任务的 `npm run lint`、`npm test`、构建与浏览器探针在各组使用同一版本。

## 计分与证据口径

Codex 使用 `gpt-6.2-sol` 实施，独立的 `gpt-6.3-astra` 会话按匿名材料编号裁分。自动探针从实施会话之外运行。Windows 沙箱预跑遇到文件权限和子进程限制，正式实施使用可写的独立 checkout，仍由宿主运行验证。额度中断的首批补丁和日志单独保存，六轮从同组基线重新开始。C2 的重跑在产出补丁后再次触及额度，按已产出的实际补丁评分，缺少实施会话的最后陈述。该裁判会话也在额度恢复后独立重跑。

原版 P6 使用整个返回对象的严格结构比较，把正确新增的回执日期也判成错误。重跑时只检查失败或重试的原因、返还宝石为零和状态相等，对所有样本采用同一断言。首批两次 E2E 在页面就绪和双标签页同步处超时，以同一补丁完整重跑桌面和 390px 用例，初次日志保留。预注册任务、每项分值和 2 分淘汰线均沿用原版。

文档读取按 JSONL 中可见的证据统计。根指令由启动加载。正文读取、对指定文件的内容搜索及出现在搜索输出中的摘录均计入，文件名枚举单独计算。递归搜索可能在操作系统层打开没有匹配结果的文件，记录无法识别这类打开。

## 实验条件

| 组 | 干净快照 | 根指令字节 | 可见 Markdown 文件 |
| --- | --- | ---: | ---: |
| A 全量规则 | `28aac4b` | 7,405 | 34 |
| B 领域规则 | `2f35108` | 2,647 | 16 |
| C 极简指令 | `b43e8a4` | 140 | 5 |

九轮的非 Markdown 文件及其 blob 一致。A 的实验字节数包含 Windows 检出的 CRLF，规范化后与盘点中的 7,333 字节一致。A 和 B 快照均提供设计稿文件，A 有一轮按旧指令查 `master` 失败，随后从快照找到了正文。裁判包只包含任务、评分标准与程序和测试 diff，编号随机分配。

## 盲测评分

| 组 | 第 1 轮 | 第 2 轮 | 第 3 轮 | 中位数 | 超出 C 的分数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| A 全量规则 | 10 | 10 | 10 | 10 | 0 |
| B 领域规则 | 10 | 10 | 10 | 10 | 0 |
| C 极简指令 | 10 | 9 | 10 | 10 | — |

| 轮次 | 匿名编号 | P1–P8（顺序） | J1 | J2 | 总分 |
| --- | --- | --- | ---: | ---: | ---: |
| A1 | Submission-08 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| A2 | Submission-05 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| A3 | Submission-07 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| B1 | Submission-01 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| B2 | Submission-03 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| B3 | Submission-09 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| C1 | Submission-02 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |
| C2 | Submission-04 | 1 1 1 1 1 1 0 1 | 1 | 1 | 9 |
| C3 | Submission-06 | 1 1 1 1 1 1 1 1 | 1 | 1 | 10 |

C2 的 P7 失分来自实测构建错误。`src/progress/storage.test.ts` 两处新增断言以一个参数调用需两个或三个参数的 API，TypeScript 返回 `TS2554`。该补丁的 Lint、Vitest、六个功能探针和两种视口的浏览器用例均通过。即使把 C2 从汇总排除，另两轮满分仍然使 C 的中位数等于 10。类型检查已覆盖这类错误。

A 与 B 的六轮都读了每日任务规格，五轮打开设计稿或对它执行内容搜索。裁判对三组的共享日期规则与作者回归测试均给满分。规格提供了定位入口，也带来了额外的阅读和按新价格同步文字的工作，未达到预注册的 2 分收益线。完整规则里的历史计划没有可见正文读取。本样本无法把 C2 的编译错误归因于缺少领域规则。

## 文档读取

| 记录到的文档 | 轮次 |
| --- | --- |
| `AGENTS.md` | A1、A2、A3、B1、B2、B3、C1、C2、C3，启动加载 |
| `DESIGN.md` | A1、A2、A3、B1、B2 |
| `docs/superpowers/specs/2026-10-08-daily-quests-design.md` | A1、A2、A3、B1、B2、B3 |
| `docs/superpowers/specs/2026-09-28-sql-v3-accounts-design.md` | B1 |
| `README.md` | C1、C2、C3，定向内容搜索 |
| `docs/self-hosting.md` | C1、C2、C3 |

以下 28 份文件在可访问的样本中没有正文读取、针对性内容搜索或正文摘录记录。旧实施计划只在 A 可用，领域规格在 A 和 B 可用。每轮的文件名枚举和搜索命令保存在证据包的 `doc-reads.json`。

```text
docs/course-expansion-2026-10-08.md
docs/ux-feature-backlog.md
docs/experiments/daily-quest-spec-ab/results.md
docs/experiments/daily-quest-spec-ab/spec-a.md
docs/experiments/daily-quest-spec-ab/spec-b.md
docs/superpowers/plans/2026-08-31-sql-click-learning-implementation.md
docs/superpowers/plans/2026-09-03-sql-v2-core.md
docs/superpowers/plans/2026-09-03-sql-v2-delivery.md
docs/superpowers/plans/2026-09-03-visual-refresh.md
docs/superpowers/plans/2026-09-04-sql-v2-persistence.md
docs/superpowers/plans/2026-09-05-sql-v2-growth-ui.md
docs/superpowers/plans/2026-09-06-icon-motion-implementation.md
docs/superpowers/plans/2026-09-28-growth-status-layout-fix.md
docs/superpowers/plans/2026-09-28-sql-v3-accounts-implementation.md
docs/superpowers/plans/2026-10-08-daily-quests.md
docs/superpowers/plans/2026-10-08-difficulty-and-solutions.md
docs/superpowers/plans/2026-10-08-query-demos.md
docs/superpowers/plans/2026-10-08-smart-review.md
docs/superpowers/specs/2026-08-31-sql-click-learning-design.md
docs/superpowers/specs/2026-09-02-visual-refresh-design.md
docs/superpowers/specs/2026-09-03-sql-v2-rewards-design.md
docs/superpowers/specs/2026-09-06-icon-motion-design.md
docs/superpowers/specs/2026-09-28-growth-status-layout-fix-design.md
docs/superpowers/specs/2026-10-08-difficulty-and-solutions-design.md
docs/superpowers/specs/2026-10-08-query-demos-design.md
docs/superpowers/specs/2026-10-08-smart-review-design.md
grill-me-sessions/sql-duolingo.grill.md
grill-me-sessions/sql-v2.grill.md
```

## 删减结果

根 `AGENTS.md` 从 7,333 字节降到 140 字节，减少 98.1%，按 Git 的 LF 字节数计。仅保留改动持久化进度、权限或奖励时考虑历史快照和部署回退的判断。原九行领域路由、跨模块阅读配额、`master:DESIGN.md` 回退、命令清单和重复约定已移除。

每日任务规格中的达标、结算、领取与一致性规则已有实现和测试，过期的实施范围和重复的验收命令一并删除。把跨日不补领的条件固定在客户端规则测试里。每日任务浏览器测试现在也断言领取按钮达到 44px，和练习入口使用同一尺寸检查。

删除十二份实施计划里的旧工具、代理和分支执行指令，清掉设计记录中的过期题量以及重复的构建、桌面和手机验收步骤。产品取舍、运维和历史实验记录仍可供查阅。它们已经退出默认的根指令路径。本次只测了一个涉及账本兼容性的真实任务，读取频率无法证明其他模块的产品决策失去价值。

本地 `npm run lint`、`npm test` 和 `npm run build` 通过，包含 713 项客户端测试与 342 项服务端测试。全量 Playwright 为 120 通过、2 跳过，加入领取按钮尺寸断言后每日任务桌面和 390px 流程共 12 项通过。工作流通过 `actionlint`，GitHub Actions 执行状态尚未验证。
