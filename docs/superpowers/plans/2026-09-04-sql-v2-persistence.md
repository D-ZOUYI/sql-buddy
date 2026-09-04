# SQL V2 Persistence and Actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将已经验证的成长规则接入完整进度状态、旧存档迁移、原子动作和 React Provider，使真实答题与挑战返回并保存唯一奖励收据。

**Architecture:** `ProgressState` 升级到版本 2，并把 `GrowthState` 作为唯一 XP/连续状态来源；原题目、错题与解锁规则仍由 `rules.ts` 负责。存储层每次事务重新读取并校验最新快照，协调器串行化同标签动作并在默认浏览器存储上使用 Web Lock；Provider 只发布事务结果，不在 React updater 内写存储。

**Tech Stack:** React 19、TypeScript 5.9、Vitest/jsdom、localStorage、Web Locks API；不新增依赖。

---

## 执行边界

执行状态（2026-09-04）：Task 1–2 已实现；规则与迁移定向测试及生产构建通过。Task 3 的事务协调器为下一步。

- 工作目录固定为 `D:/阿里云hadoop/SQL练习网站/.worktrees/sql-learning-mvp`，沿用 `feature/sql-learning-mvp`。
- 前置规则内核及 184 项测试已经通过：`src/progress/growth/`。
- 本批改变真实状态和动作，但只做最小文字反馈；状态条、今日卡、日历和商店的完整页面属于第三批。
- 保留用户已有的视觉计划、`playwright.config.ts` 和 `e2e/visual-refresh.spec.ts` 改动，不进行整批暂存。
- 所有新行为先写失败测试；每个任务提交自身明确文件。

## Task 1: 合并版本 2 状态与动作结果

**Files:** Modify `src/progress/types.ts`, `src/progress/rules.ts`, `src/progress/rules.test.ts`.

- [ ] **Step 1: 在 `rules.test.ts` 添加失败用例。** 覆盖：`createInitialProgress('2026-09-04')` 返回 version 2、欢迎冻结；首次正确返回 15 XP/10 宝石收据；错误答案只记录尝试并结算日期；挑战首通 20 XP、次日复习 5 XP；未知或未解锁项目返回 rejected 且不改状态。
- [ ] **Step 2: 运行 `npm test -- src/progress/rules.test.ts`。** Expected: 类型或断言失败，因为现有规则仍返回 V1 状态且没有收据。
- [ ] **Step 3: 在 `types.ts` 保留现有题目类型，并新增以下接口。**

```ts
import type { GrowthState, PurchaseResult, RewardReceipt } from './growth/types'

export interface LegacyProgressStateV1 {
  readonly version: 1
  readonly xp: number
  readonly streak: number
  readonly lastLearningDate: LocalDate | null
  readonly questions: Readonly<Record<string, QuestionProgress>>
  readonly challenges: Readonly<Record<string, ChallengeProgress>>
  readonly mistakes: Readonly<Record<string, MistakeProgress>>
  readonly lastRoute: string | null
}

export interface ProgressState extends GrowthState {
  readonly version: 2
  readonly revision: number
  readonly questions: Readonly<Record<string, QuestionProgress>>
  readonly challenges: Readonly<Record<string, ChallengeProgress>>
  readonly mistakes: Readonly<Record<string, MistakeProgress>>
  readonly lastRoute: string | null
}

export type ProgressActionResult =
  | { readonly accepted: true; readonly state: ProgressState; readonly receipt: RewardReceipt | null }
  | { readonly accepted: false; readonly state: ProgressState; readonly reason: 'invalid-action' | 'clock-backward' }

export interface PurchaseActionResult extends PurchaseResult {
  readonly state: ProgressState
}
```

- [ ] **Step 4: 在 `rules.ts` 删除旧日期/连续算法，改用成长模块。** 使用这些内部辅助函数，保证成长字段覆盖旧规则临时计算出的 XP/连续字段：

```ts
const growth = (state: ProgressState): GrowthState => state
const mergeGrowth = (state: ProgressState, next: GrowthState): ProgressState => ({ ...state, ...next })

export const createInitialProgress = (today: LocalDate): ProgressState => ({
  version: 2,
  revision: 0,
  questions: {}, challenges: {}, mistakes: {}, lastRoute: null,
  ...createGrowthState(today),
})

export const submitProgress = (state: ProgressState, event: SubmissionEvent): ProgressActionResult => {
  if (!knownQuestionIds.has(event.questionId) || !isDate(event.localDate)) {
    return { accepted: false, state, reason: 'invalid-action' }
  }
  try {
    const settled = mergeGrowth(state, settleStreak(growth(state), event.localDate))
    const previous = settled.questions[event.questionId] ?? INITIAL_QUESTION
    const base = updateQuestionAndMistake(settled, previous, event)
    if (!event.correct) return { accepted: true, state: base, receipt: null }
    const result = completeLearning(growth(base), {
      subject: { kind: 'lesson', id: event.questionId }, date: event.localDate,
      firstCompletedOn: previous.firstCompletedOn, firstTry: previous.attempts === 0,
    })
    return { accepted: true, state: mergeGrowth(base, result.state), receipt: result.receipt }
  } catch (error) {
    if (error instanceof Error && error.message === 'clock-backward') return { accepted: false, state, reason: 'clock-backward' }
    throw error
  }
}

export const finishChallenge = (state: ProgressState, chapterId: string, date: LocalDate): ProgressActionResult => {
  if (!isDate(date) || !isChallengeUnlocked(state, chapterId)) return { accepted: false, state, reason: 'invalid-action' }
  try {
    const previous = state.challenges[chapterId]
    const challenge = previous ?? { completed: true as const, completedOn: date }
    const base = { ...state, challenges: { ...state.challenges, [chapterId]: challenge } }
    const result = completeLearning(growth(base), {
      subject: { kind: 'challenge', id: chapterId }, date,
      firstCompletedOn: previous?.completedOn ?? null, firstTry: false,
    })
    return { accepted: true, state: mergeGrowth(base, result.state), receipt: result.receipt }
  } catch (error) {
    if (error instanceof Error && error.message === 'clock-backward') return { accepted: false, state, reason: 'clock-backward' }
    throw error
  }
}
```

将当前 `recordSubmission` 改成兼容测试/fixture 的薄封装：调用 `submitProgress` 后返回 `.state`；`completeChallenge` 同理调用 `finishChallenge`。`recordHint` 先 `settleStreak`，再保留当前 `pendingMistake` 语义。拆出 `updateQuestionAndMistake` 时原有 `attempts`、`earnedXp`、`submissionsByDate` 和隔日首次答对掌握规则必须原样保留；`earnedXp` 只在首次完成时写 10/15，不写复习 XP。

- [ ] **Step 5: 运行 `npm test -- src/progress/rules.test.ts src/progress/growth`。** Expected: 新旧规则用例通过。
- [ ] **Step 6: 提交。**

```powershell
git add -- src/progress/types.ts src/progress/rules.ts src/progress/rules.test.ts
git commit -m "feat: integrate growth receipts with progress rules"
```

## Task 2: V0/V1 到 V2 的安全迁移与完整校验

**Files:** Create `src/progress/migrations.ts`; Modify `src/progress/storage.ts`, `src/progress/storage.test.ts`.

- [ ] **Step 1: 先添加存储失败测试。** 固定 `today = '2026-09-04'`，覆盖：空存档初始化 V2；合法 V1 保留题目/错题/挑战/XP 且只赠送一次冻结；V1 最近学习为今天/昨天保留 streak，更早归零；V0 的 `1970-01-01` 占位不进入日历；历史挑战不补 20 XP；再次加载 V2 不重新迁移；版本 3 原文不删除且返回非持久化警告；损坏数据仅在备份成功后删除；V2 余额、账本键、课程身份、游标或挑战链不一致时拒绝。
- [ ] **Step 2: 运行 `npm test -- src/progress/storage.test.ts`。** Expected: 当前 V1 断言或新字段断言失败。
- [ ] **Step 3: 在 `migrations.ts` 导出下列边界。**

```ts
export interface MigrationResult {
  readonly state: ProgressState
  readonly migrated: boolean
}

export const migrateProgress = (value: unknown, today: LocalDate): MigrationResult | null
export const isProgressStateV2 = (value: unknown): value is ProgressState
```

实现要求：先复用/搬移现有 V0 修复和无 `earnedXp` 的 V1 修复；得到合法 `LegacyProgressStateV1` 后，用已完成题的 `firstCompletedOn`、挑战 `completedOn` 和 `lastLearningDate` 构造去重的 `provenLearnedDates`。V0 没有真实日期且 fallback 为 `1970-01-01` 时不加入；然后调用 `createGrowthState(today, seed)` 并组合为 version 2。V2 校验先检查所有字段结构，再调用 `assertBalances`，并验证：`revision` 非负；活动日期合法且不晚于 `lastObservedDate`；冻结活动对应 `freeze:<date>`；挑战满足题目和前置章完成链；当前 streak 为零时 `cycleId` 必须为空；游标等于 `lastObservedDate` 前一天或更早的合法日期。

- [ ] **Step 4: 修改 `storage.ts` API，让日期显式进入读取。**

```ts
export interface ProgressStorage {
  load(today: LocalDate, fresh?: boolean): ProgressPersistence
  save(state: ProgressState): ProgressPersistence
  reset(today: LocalDate): ProgressPersistence
}
```

`load(today, true)` 必须重新读取适配器，不能返回实例缓存；迁移成功前把原始字符串写入 `${PROGRESS_STORAGE_KEY}-v1-${now()}`，备份或保存失败则保留原文并返回内存状态/`persistent:false`。未知更新版本不得调用 `removeItem`。空存档返回新 V2 状态；首次真实保存或成功迁移时写完整 JSON。`reset(today)` 直接保存 `createInitialProgress(today)`，不删除主键后等待下次加载重新赠礼。

- [ ] **Step 5: 运行 `npm test -- src/progress/storage.test.ts src/progress/rules.test.ts`。** Expected: 迁移、校验、备份和失败降级全部通过。
- [ ] **Step 6: 提交。**

```powershell
git add -- src/progress/migrations.ts src/progress/storage.ts src/progress/storage.test.ts
git commit -m "feat: migrate and validate version two progress snapshots"
```

## Task 3: 串行事务和同源互斥

**Files:** Create `src/progress/transactions.ts`, `src/progress/transactions.test.ts`.

- [ ] **Step 1: 添加失败测试。** 使用两个 coordinator 指向同一个 MemoryStorage，覆盖：第二个动作在第一个完成后重新读取最新 revision；两个不同题完成后 XP/宝石均不丢失；相同 `actionId` 兑换只扣一次；锁请求异常时进入内存模式而不写共享存档；保存失败返回计算后的内存状态与 `persistent:false`；时钟倒退拒绝且不写。
- [ ] **Step 2: 运行 `npm test -- src/progress/transactions.test.ts`。** Expected: 缺少事务模块。
- [ ] **Step 3: 实现以下明确接口。**

```ts
export interface LockLike {
  request<T>(name: string, callback: () => Promise<T> | T): Promise<T>
}

export interface TransactionOutcome<T> extends ProgressPersistence {
  readonly result: T
}

export interface ProgressCoordinator {
  run<T>(today: LocalDate, reduce: (latest: ProgressState) => { state: ProgressState; result: T }): Promise<TransactionOutcome<T>>
  reset(today: LocalDate): Promise<ProgressPersistence>
  reload(today: LocalDate): Promise<ProgressPersistence>
}

export const createProgressCoordinator = (
  storage: ProgressStorage,
  lock: LockLike | null,
  requireSharedLock: boolean,
): ProgressCoordinator
```

同一实例用 Promise tail 排队且失败后仍释放队列；实际临界区使用锁名 `sql-buddy-progress-v2`。临界区调用 `storage.load(today, true)`，把最新状态传给 reducer，将 `revision` 设置为 `latest.revision + 1` 后只保存一次。`requireSharedLock` 为真但无锁或锁失败时，不写共享适配器，返回当前内存结果和 `persistent:false`；测试传入隔离 Storage 时设为 false。`reset` 与 `reload` 走同一队列/锁。

- [ ] **Step 4: 运行 `npm test -- src/progress/transactions.test.ts src/progress/storage.test.ts`。** Expected: 事务及存储用例通过。
- [ ] **Step 5: 提交。**

```powershell
git add -- src/progress/transactions.ts src/progress/transactions.test.ts
git commit -m "feat: serialize progress transactions across browser tabs"
```

## Task 4: Provider 发布统一异步动作

**Files:** Modify `src/progress/ProgressProvider.tsx`, `src/progress/ProgressProvider.test.tsx`.

- [ ] **Step 1: 添加失败测试。** 覆盖：`submit`/`completeChallenge` Promise 返回收据；快速并行点击不丢更新；提示与错误答案不发奖励；`purchaseFreeze(actionId)` 返回兑换原因；初始化/visibility/focus/午夜 tick 只结算到昨天；storage 事件触发 reload；倒退时设置 `clockWarning`；保存失败后 `persistenceWarning` 在状态中保持；StrictMode 不做双写；卸载移除监听和定时器。
- [ ] **Step 2: 运行 `npm test -- src/progress/ProgressProvider.test.tsx`。** Expected: 动作返回值和新增上下文字段失败。
- [ ] **Step 3: 将动作接口改为以下签名。**

```ts
export interface ProgressActions {
  submit(questionId: string, correct: boolean): Promise<ProgressActionResult>
  hint(questionId: string): Promise<ProgressActionResult>
  completeChallenge(chapterId: string): Promise<ProgressActionResult>
  purchaseFreeze(actionId: string): Promise<PurchaseActionResult>
  setLastRoute(route: string | null): Promise<ProgressActionResult>
  settle(): Promise<ProgressActionResult>
}

export interface ProgressContextValue {
  readonly state: ProgressState
  readonly actions: ProgressActions
  readonly reset: () => Promise<void>
  readonly persistent: boolean
  readonly persistencePending: boolean
  readonly persistenceWarning: boolean
  readonly clockWarning: boolean
}
```

Provider 初始化一次 coordinator；默认浏览器存储使用 `navigator.locks` 且 `requireSharedLock:true`，显式测试 storage 使用隔离模式。所有动作先用 `beijingDate(clock())` 捕获日期，再 `coordinator.run`；只在 Promise 完成后 `setPersistence`。`recordHint`、错误答案、route 和 settle 返回 `receipt:null`。用 `millisecondsToMidnight(clock()) + 25` 安排下一次午夜检查；监听 `visibilitychange`、`focus`、`storage`，回调只调用 `settle/reload`，cleanup 清除 timeout 与 listener。异步操作计数大于零时 `persistencePending:true`。捕获 `clock-backward` 后保持旧状态并设置 `clockWarning:true`；日期恢复且一次操作成功后清除。

- [ ] **Step 4: 运行 `npm test -- src/progress/ProgressProvider.test.tsx`。** Expected: 全部通过，无未包装的 React 更新警告。
- [ ] **Step 5: 提交。**

```powershell
git add -- src/progress/ProgressProvider.tsx src/progress/ProgressProvider.test.tsx
git commit -m "feat: publish transactional progress actions"
```

## Task 5: 练习页消费真实收据

**Files:** Modify `src/pages/ExercisePage.tsx`, `src/exercise/ExercisePage.test.tsx`, `src/exercise/ChallengeFlow.test.tsx`.

- [ ] **Step 1: 更新失败测试。** 首次题显示 15 XP + 10 宝石；同日复习解释“今日奖励已获得”；隔日复习显示 5 XP；挑战首通显示 20 XP，隔日再次挑战显示 5 XP；等待动作完成期间禁用检查与外链；保存失败说明“仅本页有效，尚未保存”；倒退时恢复可编辑并显示系统日期警告。原 SQL 子句纠错与外部牛客链接断言保留。
- [ ] **Step 2: 运行两个 exercise 测试文件。** Expected: 当前页面仍自行猜 XP，挑战仍显示 0，测试失败。
- [ ] **Step 3: 修改提交逻辑。** 删除 `submissionXp` 的本地计算和 `challengeCompletionSent`；添加 `submitting` 与 `receipt` state。正确答案时先保持验证结果，再 `await actions.submit(...)` 或 `await actions.completeChallenge(...)`；只有 accepted 后进入 correct 并保存 receipt，rejected 则回到可编辑 phase。完成区域从 receipt 展示 XP、每日宝石和里程碑；`receipt.xp === 0` 时按 `zeroXpReason` 解释。挑战外链仍等待 `!persistencePending`，保存失败后仍可用并展示可复制 URL。
- [ ] **Step 4: 运行 `npm test -- src/exercise/ExercisePage.test.tsx src/exercise/ChallengeFlow.test.tsx`。** Expected: 全部通过。
- [ ] **Step 5: 提交。**

```powershell
git add -- src/pages/ExercisePage.tsx src/exercise/ExercisePage.test.tsx src/exercise/ChallengeFlow.test.tsx
git commit -m "feat: show persisted reward receipts after exercises"
```

## Task 6: 第二批完整验证

**Files:** Update this plan with actual results only.

- [ ] Run `npm test`。Expected: 原有与新增测试全部通过。
- [ ] Run `npm run coverage`。Expected: 无失败；不可排除新存储、事务和 Provider 文件。
- [ ] Run `npm run build`。Expected: TypeScript 与 Vite 成功。
- [ ] Run `git diff --check`，确认无空白错误；`git status --short` 确认没有暂存用户原视觉文件。
- [ ] 手动用两个 coordinator 共享 MemoryStorage 的测试证明无丢更新；不使用真实浏览器点击代替自动测试。
- [ ] 将 `docs/superpowers/plans/2026-09-03-sql-v2-delivery.md` 第二批状态改为“已验证”，记录测试总数、覆盖率和构建证据并单独提交。
- [ ] 明确交接：此时积分已真实入账和保存，但完整状态条、日历、商店入口仍属第三批，不能宣称 V2 UI 完成。

## 自审

- [x] 覆盖规格中的版本 2 状态、V0/V1 迁移、不追溯奖励、欢迎赠品、余额一致性和未知版本保留。
- [x] 覆盖正确题/挑战的统一收据，错误/提示不发奖，日期倒退、跨日 tick 与事后购买不能补签。
- [x] 覆盖同标签排队、同源 Web Lock、最新快照读取、revision、幂等 actionId、保存失败和跨标签 reload。
- [x] Provider 不在 React updater 内读写存储；页面不再自行计算奖励。
- [x] 登录、服务端、防篡改和第三批完整视觉没有混入本批。
- [x] 类型名在规则、存储、事务、Provider 和页面任务中一致；第二批接口不维护重复 XP/连续真值。
- [x] 搜索过占位措辞；本计划不存在未分配的技术要求。

当前状态：计划完成并自审，第二批实现尚未开始。用户已在交付路线阶段选择当前对话顺序执行，因此无需再次询问执行方式；下一步直接按 Task 1 开始 TDD。
