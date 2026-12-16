# 每日任务模块 Spec（当前实现）

本文记录当前代码已经稳定实现的每日任务行为，供后续开发和回归测试使用；不描述未在指定实现与测试中出现的产品规划。

## 1. 范围与公共契约

每日任务的领域规则位于 `src/progress/quests/daily-quests.ts`：

- 奖励常量为 `DAILY_QUEST_GEMS = 5`。
- `buildDailyQuests(state, today)` 只推导计划，不保存计数、不发奖励、不改变复习状态；`today` 必须是合法日期字符串，否则抛出 `invalid-date`。
- 计划包含 `date`、`reviewMode`（`review` 或 `new`）、两个任务、当日确认正确的题目 ID、`ready`、`claimed` 和奖励宝石数。
- `claimDailyQuests(state, today)` 返回新状态及原因：`claimed`、`already-claimed`、`not-ready`、`clock-backward` 或 `invalid-date`。成功时 `gems` 为 5，其余原因均为 0。

领取记录使用成长账本中的 `quest:<date>` 项（`kind: 'quest'`、`xp: 0`、`gems: 5`、`freezes: 0`）。账本键已存在时不会再次发放；正常渲染或推导计划不会自动领取。

## 2. 计划推导规则

### 可用题目与复习模式

- 题目来自课程章节，章节顺序由 `course` 决定。
- 某章题目可用的条件是所有前置章节挑战都已完成，且挑战完成日期不晚于 `today`。第一章没有前置挑战要求。
- 复习集合只看“当天开始前已可用”的题目，并满足以下任一条件：题目已在更早日期首次完成，或该题的错误记录首次发生在更早日期。错误记录即使尚未完成复习也可进入集合。
- 复习集合非空时为 `reviewMode: 'review'`，否则为 `new`。模式由历史事实决定，不由当前是否已经完成任务决定。

### 成功事实

当日成功只来自账本中日期等于 `today`、类型为 `first` 或 `review`、主题为普通 lesson 且通过 `validEntry` 校验的记录；对应题目还必须已完成：

- `first` 记录要求题目的 `firstCompletedOn === today`；
- `review` 记录要求题目的 `firstCompletedOn < today`。

随后只保留当前可用题目，并按课程题目顺序得到去重的 `correctQuestionIds`。因此错误提交、提示、查看参考答案、未知题目、锁定题目、未来日期历史，以及章节挑战记录都不会制造普通题成功事实；同一题重复提交也只计一次。

### 两个任务与达成条件

1. `practice`：标签为“正确完成 2 道不同题”，`count = min(2, correctQuestionIds.length)`，目标为 2。
2. `review`：目标为 1。
   - `reviewMode: 'review'` 时标签为“复习 1 道已学题或错题”，计数是当日成功题中属于复习集合的题目数，最多记 1；
   - `reviewMode: 'new'` 时标签为“完成 1 道新题”，计数是当日成功题中 `firstCompletedOn === today` 的题目数，最多记 1。

`ready` 要求第一项至少 2 道不同题，且第二项至少 1 道题。复习题可以同时满足两项；在没有历史复习内容的当天，第一道新题也可以同时满足两项。已完成的任务没有推荐入口。

推荐题只用于导航，不改变状态：新题模式优先选择尚未完成的可用题；复习模式优先在复习池中匹配 `buildReviewPlan` 返回的到期题，找不到时回退到复习池第一题。第一项未完成时优先给新题，否则给复习池题；没有可推荐题目时为 `null`。

## 3. 领取与状态校验

`claimDailyQuests` 按以下顺序检查：日期格式、设备日期是否早于 `state.lastObservedDate`、是否已有 `quest:<today>`、计划是否 `ready`。前置检查失败返回原状态，不写账本。成功时通过 `appendEntry` 增加 5 宝石账本项；学习题目、错误、活动、XP、连续学习等事实不被改写。

`validDailyQuestClaims`（位于 `src/progress/quests/daily-quests.ts`）要求每个 quest 账本项：

- 通过 `validEntry`（价格固定为 5 宝石，键与日期匹配）；
- 日期不晚于 `lastObservedDate`；
- 对该账本日期重新计算时确实 `ready`。

因此仅伪造一条余额相符的 quest 记录不能成为合法 V2 状态；已合法领取的历史记录在之后学习或掌握变化后仍按其日期重新验证。`src/progress/growth/ledger.ts` 负责账本键冲突、余额一致性和 quest 项格式校验。

## 4. 客户端事务与云端持久化

- `src/progress/ProgressProvider.tsx` 暴露 `actions.claimDailyQuests()`。离线只读资源在进入协调器前直接拒绝 `offline_readonly`，不写云端也不写缓存。
- 可写资源通过 `src/progress/remote/coordinator.ts` 串行执行。候选奖励只有在保存成功、响应 revision 正常递增后才发布到界面和缓存；保存失败保留原状态，允许重试。
- 并发领取会在同一队列中重放：第一笔成功后，后续笔看到同一日期账本并返回 `already-claimed`，不会产生第二笔奖励。一次云端 revision 冲突只重放一次；重放时若另一设备已领取，则直接收敛到权威状态。
- 协调器被释放时，旧账号的飞行中结果不得发布。账号确认的 `lastObservedDate` 晚于设备日期时，领域规则返回 `clock-backward`，界面也禁止领取并显示校时提示。

`server/progress/service.ts` 不自行计算或发放任务奖励，而是对待保存的 V2 快照执行严格校验、事务写入和 revision 防覆盖：账号必须已批准，`isProgressStateV2`（其中包含 `validDailyQuestClaims`）必须通过，服务器按当前快照 revision 加一并使用 guarded write。伪造缺少成功题目事实的 quest 或篡改奖励价格均返回 `invalid_progress_state`，且不污染已有快照；载荷上限为 1 MiB。`server/progress/service.test.ts` 覆盖了成功保存、重复领取、伪造/改价拒绝和 stale revision 冲突。

`src/progress/migrations.ts` 将旧状态迁移为 V2 并纳入每日任务声明校验。V0 中已完成的历史题可形成复习内容，但迁移不会凭空生成当天的成功记录。

## 5. 界面行为

`src/pages/LearnPage.tsx` 在今日学习卡片之后挂载 `src/ui/DailyQuests.tsx`。卡片当前行为为：

- 显示北京时间日期、两个进度条和任务推荐链接；复习模式说明复习题可计入上面的两道题，新题模式说明同一道题可计入两项。
- 状态由 `data-quest-state` 标记为 `pending`、`ready` 或 `claimed`。领取按钮在未达成、已领取、只读、领取中、持久化进行中或设备时钟落后时禁用。
- 可领取时按钮文案为“领取 5 宝石”；成功后为“今日奖励已领取”并显示“已领取 5 宝石”。已领取状态从快照恢复时不会再次写入。
- 保存失败显示“奖励未确认，请重试”，不宣布未确认的宝石；重试遵循账本幂等性。只读模式仍展示已同步任务，但提示连接后才能领取。
- 日期变化到北京时间午夜后，计划和领取状态按新日期重新计算；展示重置本身不触发离线写入。

## 6. 已验证的边界

`src/progress/quests/daily-quests.test.ts`、`src/progress/quests/claim-provider.test.tsx`、`src/ui/DailyQuests.test.tsx` 与 `e2e/daily-quests.spec.ts` 共同确认：真实点击完成两道不同题后才可手动领取；有历史内容时必须再完成一项复习；错误提交和查看答案不填充目标；刷新、失败重试、双标签页、云端冲突和离线只读不会造成重复奖励。

## 7. 资料未定义的部分

- 到期复习题的具体计算与排序由外部 `buildReviewPlan` 提供，本模块只在复习池内优先匹配其返回 ID；本 Spec 不扩展该算法。
- 北京日期转换、课程题目清单及账号登录/路由细节不在本次指定资料范围内；本模块只依赖传入的合法日期、课程顺序和已批准的进度服务。
- `lastObservedDate` 的完整更新生命周期由成长/进度流程负责；每日任务只执行日期比较和领取门禁。
