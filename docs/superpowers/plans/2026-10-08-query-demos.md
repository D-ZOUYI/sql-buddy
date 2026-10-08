# Query Demos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为三道普通题提供答对并保存后解锁的手动查询过程演示，不改变学习或积分数据。

**Architecture:** 独立纯函数从题内示例表生成演示数据；独立 React 组件负责展开和步骤导航；ExercisePage 仅传入已持久化的完成标记。运行时不执行 SQL，服务端测试使用内存 SQLite 核对最终结果集合。

**Tech Stack:** React 19、TypeScript、现有 CSS tokens、Vitest、Testing Library、Node 内存 SQLite、Playwright。

---

## 工作区与执行方式

- 在现有 `D:/阿里云hadoop/SQL练习网站/.worktrees/sql-learning-mvp` 的 `codex/learning-enhancements` 分支执行，不创建嵌套 worktree，不改 master。
- 设计依据：`docs/superpowers/specs/2026-10-08-query-demos-design.md`，用户已经确认 A 并批准继续。
- 采用本线程逐项执行及内联审查：用户此前指定的 5.6 Luna max 不在当前可调度子代理模型列表中，不擅自换模型。
- 基线：`npm test`，582 客户端 + 227 服务端测试通过。
- 原数据库 `data/sql-buddy.sqlite`：57344 字节，最后写入 2026-09-29 15:33:03；测试期间不重新初始化该文件。

## 文件职责

- 新增 `src/course/query-demo/types.ts`：演示步骤、表格、行及查找结果类型。
- 新增 `src/course/query-demo/build-query-demo.ts`：字段/行校验，以及 WHERE、GROUP BY、JOIN 演示的纯数据生成。
- 新增 `src/course/query-demo/build-query-demo.test.ts`：每步数据、最终结果、不修改输入、配置失效。
- 新增 `server/course/query-demos.test.ts`：用参考 SQL 与内存 SQLite 独立核对演示结果。
- 新增 `src/exercise/QueryDemo.tsx` 与 `QueryDemo.test.tsx`：展示组件及可访问交互测试。
- 新增 `src/exercise/QueryDemoFlow.test.tsx`：通过真实 ProgressProvider 验证页面解锁、持久化与只读边界。
- 修改 `src/pages/ExercisePage.tsx`：普通题接入演示，不改变提交函数。
- 修改 `src/styles/global.css`：只追加 `.query-demo*` 局部样式。
- 新增 `e2e/query-demos.spec.ts`，修改 `playwright.v3.config.ts`：桌面和 390px 手机浏览器验收。
- 修改 `README.md`：记录已交付题目、解锁规则及预置数据限制。

## Task 1: 演示数据与独立结果核对

- [x] **1. 写数据测试并观察 RED。** 先断言筛选的中间行状态和最终输出；逐步补齐另外两题与错误配置。不存在的模块只加返回 unsupported 的占位接口以便观察行为断言失败，不在 RED 前实现算法。

```ts
const question = course.chapters[0].questions.find(q => q.id === 'filter-1')!
const result = buildQueryDemo(question)
expect(result.kind).toBe('ready')
if (result.kind !== 'ready') throw new Error('Expected a ready demo')
expect(result.demo.steps.map(step => step.clause)).toEqual(['FROM', 'WHERE', 'SELECT'])
expect(result.demo.steps[1].tables[0].rows.map(row => row.kind)).toEqual(['kept', 'removed', 'kept'])
expect(result.demo.steps[2].tables[0].rows.map(row => row.cells)).toEqual([['林墨'], ['许言']])
```

Run: `npx vitest run src/course/query-demo/build-query-demo.test.ts`。预期初次筛选演示断言失败；实现后全部通过。

- [x] **2. 定义只读类型并实现三条小型预置数据流程。** 类型约定如下，后续组件与测试使用同一名称。

```ts
export interface DemoRow {
  readonly cells: readonly string[]
  readonly kind?: 'kept' | 'removed' | 'matched'
  readonly note?: string
}
export interface DemoTable {
  readonly label: string
  readonly columns: readonly string[]
  readonly rows: readonly DemoRow[]
}
export interface DemoStep {
  readonly clause: 'FROM' | 'WHERE' | 'GROUP BY' | 'JOIN' | 'SELECT'
  readonly title: string
  readonly description: string
  readonly tables: readonly DemoTable[]
}
export interface QueryDemo {
  readonly questionId: string
  readonly steps: readonly DemoStep[]
}
export type QueryDemoResult =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'ready'; readonly demo: QueryDemo }
```

`buildQueryDemo(question: SqlQuestion): QueryDemoResult` 仅处理 filter-1/group-1/join-1。要求必需表唯一、列名不重复、必需字段存在、行宽正确、单元格为字符串；salary 必须是有限有效数字。失效返回 unavailable，未知题返回 unsupported。复制行和列数组，不修改题目。

WHERE 读取 employees 后标注每行 `Number(salary) > 8000` 是否保留，最终只输出姓名。GROUP BY 按 department_id 构造 Map；中间步骤一组一张表展示成员；最终输出部门和组内行数。JOIN 先展示 customers/orders；中间表按 customers.id 与 orders.customer_id 相等配对并标记来源；最终输出客户姓名和订单金额。不实现通用 SQL 解释器。

- [x] **3. 写并运行 SQLite 核对测试。** 为三题逐一创建 `new DatabaseSync(':memory:')`，依据 schema 用带引号的表名和列名建表，数值列按全部非 NULL 单元格识别。用参数化 INSERT 填入示例值，`referenceSolution(question).sql` 生成 SQL，`statement.setReturnArrays(true)` 后执行。字符串化每个单元格并按整行排序，与演示最后一张表的行集合比较；finally 关闭数据库。

```ts
const statement = database.prepare(referenceSolution(question).sql)
statement.setReturnArrays(true)
const actual = (statement.all() as unknown as (string | number | null)[][])
  .map(row => JSON.stringify(row.map(String))).sort()
const expected = demo.steps.at(-1)!.tables[0].rows
  .map(row => JSON.stringify(row.cells)).sort()
expect(actual).toEqual(expected)
```

Run: `npx vitest run --config vitest.server.config.ts server/course/query-demos.test.ts`。预期三题均通过。不接触文件数据库。

## Task 2: 展示组件与可访问交互

- [x] **1. 写组件测试，使用空组件观察 RED。** 测试 locked 无结果泄露；ready 默认收起；键盘展开；首步上一步禁用、末步下一步禁用；重播和重新打开回到首步；unsupported 无区域；unavailable 明确说明；状态通知与带标题的表格。

```tsx
render(<QueryDemo question={question} unlocked />)
const trigger = screen.getByRole('button', { name: '查看查询过程' })
expect(trigger).toHaveAttribute('aria-expanded', 'false')
await user.click(trigger)
expect(screen.getByRole('button', { name: '上一步' })).toBeDisabled()
await user.click(screen.getByRole('button', { name: '下一步' }))
expect(screen.getByRole('heading', { name: '筛选符合条件的员工' })).toBeInTheDocument()
expect(screen.getByRole('status')).toHaveTextContent('第 2 / 3 步')
```

Run: `npx vitest run src/exercise/QueryDemo.test.tsx`。预期入口断言初次失败，实现后通过。

- [x] **2. 实现 `QueryDemo`。** Props 为 readonly question: SqlQuestion、readonly unlocked: boolean。锁定时只展示 AppIcon lock 和解锁说明；不生成结果 DOM。unsupported 返回 null；已解锁但 unavailable 提供静态说明。展开控制使用 PressableButton、aria-expanded、aria-controls、唯一 useId；步骤为局部 state，手动切换，不发请求。

```tsx
const toggle = () => { setStepIndex(0); setExpanded(current => !current) }
const previous = () => setStepIndex(current => Math.max(0, current - 1))
const next = () => setStepIndex(current => Math.min(demo.steps.length - 1, current + 1))
const restart = () => setStepIndex(0)
```

每一步使用 heading、描述、caption、scope=col 和表格滚动区域。有 row.kind/note 时增加“处理说明”列，用图标和文字区分保留、排除与配对；结果显示准确行数。aria-live polite 只播报简短步骤文字，不把整张表作为 live 内容。切换不移动焦点，按钮稳定挂载。底部说明逻辑顺序和无 ORDER BY 的展示顺序限制。

- [x] **3. 重跑组件和数据测试。** Run: `npx vitest run src/exercise/QueryDemo.test.tsx src/course/query-demo/build-query-demo.test.ts`。所有案例通过才进入页面接入。

## Task 3: 页面解锁与不变性

- [x] **1. 先写真实 Provider 的页面流程测试并观察 RED。** 初始持久化未完成 → 正确答案提交挂起仍锁定 → 完成保存才可展开；写入失败仍锁定；成功但 persistent=false 仍锁定；已保存完成重新打开及 readonly 可阅读；挑战隐藏；没有配置的题隐藏；把代表题 difficulty 改为 medium 后查看答案仍不解锁。

测试使用现有 `ProgressCoordinator` 契约注入延迟或失败的保存边界，不 mock useProgress/提交规则。成功状态通过现有 `recordSubmission` 生成。展开、步进、重播和收起前后比较已保存快照和保存调用次数，确保没有学习变更。

Run: `npx vitest run src/exercise/QueryDemoFlow.test.tsx`。预期已完成题缺少入口，接入后通过。

- [x] **2. 只改页面接入。** 在 FeedbackPanel 后添加下列 JSX，不重写提交函数和奖励逻辑。

```tsx
{!challenge && <QueryDemo key={question.id} question={question}
  unlocked={persistent && state.questions[question.id]?.completed === true} />}
```

已完成题即使另一次提交等待中仍可阅读，因为既有完成记录已经保存；不能把 persistencePending 一律作为禁用条件。组件以题目 ID 为 key，路由切题时不会遗留上一题播放位置。

- [x] **3. 运行页面与参考答案回归。** Run: `npx vitest run src/exercise/QueryDemoFlow.test.tsx src/exercise/ExercisePage.test.tsx src/exercise/ReferenceAnswer.test.tsx src/pages/RemoteLearning.test.tsx`。保存失败无解锁/无奖励，旧功能全部通过。

## Task 4: 局部视觉与浏览器验收

- [x] **1. 写桌面/手机流程并运行 RED。** 在两个项目 testMatch 加入 query-demos。使用现有 fixtures 的新审批测试账号，先从首页实际拼好 filter-1；确认保存前锁定、保存后手动展开、步骤结果、无额外 PUT 和快照变动、刷新仍可展开。通过现有合法进度规则在专用测试账号解锁 grouping/joins，再核对另外两题。补充失败保存、离线已完成阅读、挑战无入口和无配置题。

```ts
await expect(page.getByText('答对并保存后解锁查询演示', { exact: true })).toBeVisible()
for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
  await page.getByRole('button', { name: `添加 ${label}`, exact: true }).click()
}
await page.getByRole('button', { name: '检查答案', exact: true }).click()
await page.getByRole('button', { name: '查看查询过程', exact: true }).click()
await page.getByRole('button', { name: '下一步', exact: true }).click()
await expect(page.getByRole('heading', { name: '筛选符合条件的员工', exact: true })).toBeVisible()
```

- [x] **2. 按现有 tokens 添加 CSS。** 配色使用 brand #2f6fed、brand-soft #edf3ff、mint #c9f2df、mint-text #0d7068、ink #20283a、muted-strong #626c80；标题和正文沿用 font-body，字段与子句用 font-mono。签名为行级“保留/排除/配对”标签及一组一表的分组视图，不新增吉祥物或背景装饰。

布局为控制栏 → 三步实际逻辑标签 → 当前步骤标题/解释 → 内部滚动表格 → 上一步/下一步/重播。步骤标签是状态显示，不是绕过步骤的跳转按钮。按钮 min-height:44px；数字独立不叠加图标；卡片 min-width:0。手机收窄间距与导航布局。数据变化短淡入，减少动态效果时关闭。

```css
.query-demo__scroll { min-width: 0; max-width: 100%; overflow-x: auto; }
.query-demo__controls .pressable-button { min-height: 44px; }
@media (prefers-reduced-motion: reduce) {
  .query-demo__stage { animation: none; }
}
```

- [x] **3. 隔离运行 E2E。** 先停止已知当前开发服务，再 `npm run e2e -- query-demos`；Playwright 仅重新准备 `test-results/sql-buddy-e2e.sqlite`。检查桌面/390px 三种过程截图、表格内部滚动、页面无横向溢出、按钮至少 44px、键盘焦点以及 reduced motion。测试结束按原 data/sql-buddy.sqlite 重启开发服务。

## Task 5: 全量验证、说明与提交

- [x] **1. 更新 README。** 新增“查询过程演示”小节，列出三题；解释答对且保存后、离线完成记录可读、参考答案不会解锁、预置数据非实时执行以及不增加奖励。
- [x] **2. 运行全量测试和构建。** Run: `npm test`、`npm run build`、`npm run e2e`。预期全部通过（现有明确桌面 skip 保留）；有失败先定位原因，不带失败宣称完成。
- [x] **3. 对照设计逐项内联审查。** 检查数据与参考 SQL 一致、保存后开放、只读可读、不修改进度、键盘/移动端、失败配置及 reduced motion。运行 `git diff --check`，核对原数据库大小/最后修改时间，恢复开发服务并检查 /api/health 和页面 HTTP 200。
- [x] **4. 记录验证结果并提交指定源文件和文档。** 不提交数据库、凭据、node_modules、dist、截图或 test-results；用 `feat: add saved-lesson query demos` 等聚焦提交。保留开发分支，不自行推送、合并、删除 worktree。

## 实现补充与验证记录

- 数据模块先以 unsupported 接口观察 21 个数据断言及 3 个 SQLite 断言失败，再实现流程转绿；组件以空组件观察入口/导航断言失败；页面接入前观察已完成题缺少入口；浏览器样式检查先在桌面/手机捕获 overflowX 为 visible 而非 auto 的失败。
- 内联审查补充了 NULL 关联键：先通过单元测试和真实 SQLite 核对观察错误配对，再排除 NULL 等值配对。补充手机可见滑动提示，以及已有完成记录在重复提交等待期间仍可阅读的回归。
- 最终 npm test：629 客户端 + 231 服务端，共 860 项通过。npm run build：客户端/服务端类型检查和打包通过。
- 演示专项浏览器流程 10 项通过；最终 npm run e2e：79 项通过、1 个原有桌面条件跳过（共 80 项），覆盖审批、登录、旧题、奖励、每日任务、复习、演示、只读缓存、冲突与响应式界面。
- 检查了桌面和 390px 的筛选、分组、配对截图；宽表格内部滚动、44px 操作目标、键盘焦点、手机滑动提示与减少动态效果均有浏览器断言。
- 演示只接收题目和已持久化完成标记，不调用进度操作；账号协议、SQLite 模式、课程 ID 与奖励算法没有改动。运行时没有新增 SQL 执行器或依赖。
- git diff --check 通过。测试仅重新初始化专用测试数据库；原 data/sql-buddy.sqlite 仍为 57344 字节，最后写入时间 2026-09-29 15:33:03。
- 已恢复原数据库的开发服务：http://127.0.0.1:5173/，页面 HTTP 200，/api/health 返回 ok:true。保留开发分支和工作区，未推送或合并。
- 实现提交：`da4f9cf feat: add saved-lesson query demos`；13 个指定源文件/测试/文档，未包含数据库、凭据或生成文件。
