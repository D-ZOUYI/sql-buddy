# SQL V2 Growth UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在已验证的 V2 存档与动作之上，完成用户可见的 XP、宝石、连续打卡、月历和冻结兑换界面，并在桌面与手机端保持 SQL搭子的钴蓝薄荷风格。

**Architecture:** 新增纯函数月历模型，把日期分类与 React/CSS 分离；成长状态条、今日学习卡、活动日历和冻结兑换各自为小组件，只读取 `ProgressState` 或调用现有异步动作。`AppShell` 负责全局可见状态，`LearnPage` 负责今日入口，`StatsPage` 组合月历、商店与重置说明。

**Tech Stack:** React 19、TypeScript 5.9、Vitest/Testing Library、现有 CSS token、Playwright；不新增依赖。

**Status:** 已完成并于 2026-09-05 通过完整验收；第三版登录尚未开始。

---

## 设计基线

- 色彩：钴蓝 `#2f6fed`（主要动作）、深蓝 `#1e4fb7`（文字/按压边）、薄荷 `#c9f2df`（已学习）、琥珀 `#fbbf24`（连续火花）、紫晶 `#7c3aed`（宝石）、冷白 `#f7f8fc`（画布）。
- 字体：中文正文沿用已经调整过的 `Microsoft YaHei UI / PingFang SC / HarmonyOS Sans SC`；XP、日期和库存使用 `Cascadia Code` 等宽字体，形成“查询结果”感。
- 布局：全局状态是三枚紧凑“查询指标”；学习页今日卡像一次待执行查询；统计页月历像数据库结果集，但日期语义仍通过文字和图标表达。
- 记忆点：月历使用 SQL 结果表的行列节奏和字段标签，不使用通用热力图；这是本轮唯一明显的主题化风险，其余装饰保持克制。
- 自审修正：不引入新的绿色主品牌、不使用大渐变数字卡，也不把每个状态都做成彩色徽章；这样既保留多邻国式即时反馈，又不会看起来像复制品或通用仪表盘。

## Task 1: 纯月历模型

**Files:** Create `src/progress/calendar.ts`, `src/progress/calendar.test.ts`.

- [x] **Step 1: 写失败测试。** 覆盖星期一开头的 6×7 网格、闰年与跨月、learned/frozen/missed/today/future/unknown 七种状态、不能前进到未来月份，以及最早可查看月份取 `activatedOn` 与历史 activity 中较早者。
- [x] **Step 2: 运行 `npm test -- src/progress/calendar.test.ts`。** Expected: FAIL，模块不存在。
- [x] **Step 3: 实现明确接口。**

```ts
export type CalendarDayStatus = 'learned' | 'frozen' | 'missed' | 'today-learned' | 'today-pending' | 'future' | 'unknown'
export interface CalendarCell { date: string; day: number; inMonth: boolean; status: CalendarDayStatus }
export interface CalendarMonth { id: string; label: string; cells: readonly CalendarCell[]; canPrevious: boolean; canNext: boolean }
export const monthId = (date: string): string => date.slice(0, 7)
export const shiftMonth = (month: string, delta: -1 | 1): string
export const buildCalendarMonth = (state: ProgressState, month: string, today: string): CalendarMonth
```

状态顺序必须先判断非本月格，再判断 activity；过去且早于 `activatedOn`、又没有可靠 activity 的日期为 unknown，启用后已经结束且无记录才是 missed。今天不能显示 missed，未来不能操作。

- [x] **Step 4: 运行测试并提交。**

```powershell
npm test -- src/progress/calendar.test.ts
git add -- src/progress/calendar.ts src/progress/calendar.test.ts
git commit -m "feat: derive auditable monthly learning calendars"
```

## Task 2: 全局状态与今日学习卡

**Files:** Create `src/ui/GrowthStatus.tsx`, `src/ui/TodayLearningCard.tsx`, `src/ui/GrowthUi.test.tsx`; Modify `src/layout/AppShell.tsx`, `src/layout/AppShell.test.tsx`, `src/pages/LearnPage.tsx`, `src/styles/global.css`, `src/styles/tokens.css`.

- [x] **Step 1: 写失败组件测试。** 状态条必须同时显示 XP、宝石、连续天数和冻结数量；保存失败与时钟异常在普通页及专注模式可见。今日卡区分“今天已打卡/还差一次正确完成”，展示到下个 7 天里程碑的进度，并在题目全完成时提供可复习入口。
- [x] **Step 2: 运行 `npm test -- src/ui/GrowthUi.test.tsx src/layout/AppShell.test.tsx`。** Expected: FAIL，新组件或新文案不存在。
- [x] **Step 3: 实现组件。** `GrowthStatus` 只接收 Provider 上下文并输出带可访问名称的四项指标；宝石/冻结链接指向 `#/stats#freeze-shop`。`TodayLearningCard` 接收 `state` 和练习 URL，里程碑总量为 7，进度为 `state.streak % 7`，7 的整数倍按 7/7 展示到下一次学习前。
- [x] **Step 4: 接入页面与响应式布局。** 桌面右栏使用完整状态卡；主内容顶部保留一个 `.growth-status--compact`，在 ≤900px 与专注模式显示。学习页把今日卡置于主标题和章节路径之间；不增加主导航栏目。
- [x] **Step 5: 运行测试、构建并提交。**

```powershell
npm test -- src/ui/GrowthUi.test.tsx src/layout/AppShell.test.tsx src/app/App.test.tsx
npm run build
git add -- src/ui/GrowthStatus.tsx src/ui/TodayLearningCard.tsx src/ui/GrowthUi.test.tsx src/layout/AppShell.tsx src/layout/AppShell.test.tsx src/pages/LearnPage.tsx src/styles/global.css src/styles/tokens.css
git commit -m "feat: surface daily growth across learning views"
```

## Task 3: 结果集月历与冻结兑换

**Files:** Create `src/ui/ActivityCalendar.tsx`, `src/ui/FreezeShop.tsx`, `src/pages/StatsPage.test.tsx`; Modify `src/pages/StatsPage.tsx`, `src/styles/global.css`.

- [x] **Step 1: 写失败页面测试。** 覆盖统计卡新增宝石/冻结；月历七种图例、上月/下月边界和 42 格；兑换成功扣 50 宝石加 1 冻结；余额不足、库存已满和同 actionId 重试显示明确原因；处理中禁用按钮；重置说明列出 XP、宝石、连续、日历与道具且重置后恢复 0/0/1。
- [x] **Step 2: 运行 `npm test -- src/pages/StatsPage.test.tsx`。** Expected: FAIL，统计页尚无月历和商店。
- [x] **Step 3: 实现 `ActivityCalendar`。** 初始月份为 `state.lastObservedDate` 所在月；月份切换按钮最小 44px、未来月份禁用；每格输出日期、图标和屏幕可读状态，非本月补位格 `aria-hidden`。
- [x] **Step 4: 实现 `FreezeShop`。** 单价固定展示 50 宝石、库存 `n/2`；每次明确点击生成新的 actionId，同一次 Promise 不可重复点击；根据 `PurchaseReason` 映射“兑换成功 / 已处理 / 宝石不足 / 库存已满”。动作完成后以 Provider 返回状态为准。
- [x] **Step 5: 扩展统计页。** 六项统计为 XP、宝石、连续、冻结、完成题目、一次通过；月历和商店各为独立有标题 section；更新重置对话框说明。
- [x] **Step 6: 运行测试、构建并提交。**

```powershell
npm test -- src/pages/StatsPage.test.tsx src/progress/ProgressProvider.test.tsx
npm run build
git add -- src/ui/ActivityCalendar.tsx src/ui/FreezeShop.tsx src/pages/StatsPage.tsx src/pages/StatsPage.test.tsx src/styles/global.css
git commit -m "feat: add learning calendar and freeze exchange"
```

## Task 4: 第二版视觉与完整验收

**Files:** Modify `e2e/visual-refresh.spec.ts` only where it is already user-owned and compatible; Update `docs/superpowers/plans/2026-09-03-sql-v2-delivery.md`, this plan.

- [x] **Step 1: 扩展现有 E2E 而不覆盖用户内容。** 新增独立的桌面与手机成长流程，不改写已有视觉用例；验证统计月历、商店、专注状态、44px 按钮和无横向溢出。
- [x] **Step 2: 运行 `npm test`、`npm run coverage`、`npm run build`、`npm run e2e`。** 最终 214/214 单测通过；覆盖率 Statements 94.40%、Branches 88.88%、Functions 96.73%、Lines 97.41%；生产构建通过。
- [x] **Step 3: 在当前预览检查 `#/learn`、`#/stats` 和一道练习。** 已检查 1280px 与 390px 截图，月历、状态卡和商店无横向溢出。
- [x] **Step 4: 运行 `git diff --check` 与 `git status --short`。** 与本批无关的视觉计划、Playwright 配置及视觉用例保持为用户工作区改动。
- [x] **Step 5: 更新交付路线为第二版已验证并提交。** 第三版登录仍未开始。

```powershell
git add -- docs/superpowers/plans/2026-09-05-sql-v2-growth-ui.md docs/superpowers/plans/2026-09-03-sql-v2-delivery.md
git commit -m "docs: record complete v2 growth interface verification"
```

## 自审

- [x] 规格第 7 节的桌面/手机状态、今日卡、统计月历、冻结兑换、完成反馈均有明确任务；完成反馈已由上一批实现并在 Task 4 回归。
- [x] 保存失败、时钟异常、专注模式、重置说明、复习入口、月份边界、文字图例和 390px 均有验证位置。
- [x] 所有组件消费现有 Provider/ProgressState；没有重复实现奖励或余额算法。
- [x] 没有加入登录、服务端、排行榜、每日任务或其他第三版/范围外功能。
