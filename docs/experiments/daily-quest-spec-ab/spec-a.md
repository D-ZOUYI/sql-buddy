# 每日任务模块 Spec（稳定合同）

## 1. 模块目标与非目标

### 目标

每日任务模块根据一个 `ProgressState` 和日期推导当天的两个学习目标，并在用户手动完成目标后发放一次 5 宝石奖励。目标事实必须来自当天已确认成功的普通题记录；奖励必须可持久化、可重试且不会重复发放。学习页展示目标、推荐入口、进度和领取结果。

### 非目标

本模块不负责题目评分、提示/参考答案行为、复习到期算法、课程内容、章节挑战、连续学习结算、账号审批或 HTTP 路由。它只读取这些流程产出的状态，并把每日奖励作为成长账本的一条记录写回。未由指定资料定义的日期转换细节和到期题排序属于未知。

## 2. 负责的路径、数据对象和接口

- 规则入口：`src/progress/quests/daily-quests.ts`。
  - `DAILY_QUEST_GEMS` 固定为 `5`。
  - `buildDailyQuests(state, today)` 返回 `DailyQuestPlan`，包含日期、`reviewMode`、两个 `DailyQuestTask`、`correctQuestionIds`、`ready`、`claimed` 和 `rewardGems`。
  - 任务 ID 固定为 `practice`、`review`；第一项目标是“正确完成 2 道不同题”，第二项目标是复习模式下“复习 1 道已学题或错题”，否则“完成 1 道新题”。
  - `claimDailyQuests(state, today)` 返回 `{ state, reason, gems }`；`reason` 为 `claimed`、`already-claimed`、`not-ready`、`clock-backward` 或 `invalid-date`。
  - `validDailyQuestClaims(state)` 是 V2 快照的每日奖励声明校验。
- 账本合同：`src/progress/growth/ledger.ts`。成功领取追加 `quest:<date>`：`kind: 'quest'`、`xp: 0`、`gems: 5`、`freezes: 0`。
- 客户端写入口：`src/progress/ProgressProvider.tsx` 的 `ProgressActions.claimDailyQuests()`；串行/云端保存由 `src/progress/remote/coordinator.ts` 承担。
- 快照兼容与服务端边界：`src/progress/migrations.ts`、`server/progress/service.ts`。
- 展示入口：`src/ui/DailyQuests.tsx`；`src/pages/LearnPage.tsx` 将其放在今日学习卡片之后。

`DailyQuestTask` 的 `count` 不超过目标，`complete` 表示该项已达成；未完成项可带 `QuestRecommendation`（章节 ID、题目 ID、标题），仅用于导航。

## 3. 上下游依赖与跨模块边界

上游输入包括：课程章节/题目顺序、`ProgressState.questions`、`mistakes`、`challenges`、`ledger` 和 `lastObservedDate`；复习推荐还读取 `buildReviewPlan` 的到期题 ID。客户端日期由现有北京时间日期流程传入；规则本身只验证日期格式并按日期字符串计算。

规则侧的稳定边界如下：

- 题目可用性要求所有前置章节挑战已完成；当天开始前已可用且更早完成或更早首次出错的题进入复习集合。
- 当天成功只接受合法 `first`/`review` lesson 账本项，并核对题目的首次完成日期；按题目 ID 去重，章节挑战不算普通题。
- `reviewMode` 由复习集合是否非空决定。第一项目标需要两道不同题；第二项最多计一题。复习题可以同时完成两项；无历史复习内容时，当天新题可同时完成两项。
- `buildDailyQuests` 是纯推导，不保存计数、不发奖励、不改变复习状态。领取规则通过成长账本追加奖励，不改写学习事实。

下游是学习页卡片和进度持久化：UI 只消费计划并调用 Provider；服务端不重新发奖，而是验证并保存完整 V2 快照。确切的复习排期算法、课程内容、账号登录流程和日期换算不在本模块边界内。

## 4. 必须保持的权限、幂等性、审计或兼容约束

- 领取必须是手动操作；渲染、刷新或仅达到目标不能自动发奖。
- 客户端 `writable: false` 时在进入协调器前拒绝 `offline_readonly`，不写云端、不写缓存；服务端进度服务只接受已批准账号。
- 每个日期最多一个 `quest:<date>` 账本项。重复调用返回 `already-claimed`、奖励为 0；键冲突或改价必须被账本校验拒绝。
- 成功奖励严格为 5 宝石、0 XP、0 freezes；领取不得改变题目、错误、活动、XP 或连续学习事实。账本保留奖励审计记录。
- 只有云端保存成功且 revision 正常递增后，Provider 才发布奖励状态；保存失败保留原状态并允许重试。协调器串行化并发操作，冲突最多重放一次，另一设备先领取时收敛到已领取状态。
- 设备日期早于 `lastObservedDate` 时拒绝领取并返回 `clock-backward`。释放协调器后，旧账号的飞行中结果不得发布。
- `validDailyQuestClaims` 要求账本项格式正确、日期不晚于 `lastObservedDate`，且按该日期重新计算确实 `ready`；因此余额相符的伪造奖励不能通过 `isProgressStateV2`。服务端同时执行严格快照键、余额、revision 和 1 MiB 载荷校验。
- 每日奖励沿用 V2 快照，不新增 schema 版本。旧 V0/V1 状态通过 `migrations.ts` 迁移；历史已完成题可产生复习内容，但迁移不凭空生成当天成功记录。合法历史领取在后续学习变化后仍须保持可验证。

## 5. 入口代码和关键测试

- 规则入口与边界：`src/progress/quests/daily-quests.ts`；覆盖见 `src/progress/quests/daily-quests.test.ts`（新题/复习、去重、锁定和未来历史、错误/提示/答案、挑战排除、迁移、伪造奖励和跨日行为）。
- Provider/事务入口：`src/progress/ProgressProvider.tsx` 与 `src/progress/remote/coordinator.ts`；覆盖见 `src/progress/quests/claim-provider.test.tsx`（保存后发布、并发、离线、保存失败、冲突重放、释放和时钟回退）。
- 快照服务入口：`server/progress/service.ts`；覆盖见 `server/progress/service.test.ts`（奖励保存/读取、伪造或改价拒绝、revision 冲突及账号边界）。
- 展示入口：`src/ui/DailyQuests.tsx`，由 `src/pages/LearnPage.tsx` 挂载；覆盖见 `src/ui/DailyQuests.test.tsx`（可访问文本、推荐链接、手动领取、失败重试、只读和午夜重算）。
- 浏览器验收：`e2e/daily-quests.spec.ts`（真实点击完成题目、复习门槛、错误/查看答案、断线重试、双标签页收敛和离线只读）。

## 6. 验收标准、失败状态和回退方式

### 验收标准

1. 新用户看到 `0/2` 与 `0/1`，并得到第一道可用题推荐；完成两道不同题后 `ready === true`。
2. 存在当天开始时可用的历史完成或错误内容时，第二项变为复习要求；错误提交、提示、查看答案、未知/锁定/未来题和章节挑战不能填充成功计数。
3. 仅点击领取才产生一条 5 宝石 quest 账本项；重复领取不增加宝石，刷新后保持已领取状态。
4. 奖励只有在保存确认后出现在 Provider/UI；客户端失败、服务端拒绝或冲突不能发布未确认奖励。
5. 离线卡片仍可读，但领取被禁用；北京时间日期变化后计划和领取状态按新日期重新计算。

### 失败状态与回退

- 非法日期：规则推导抛出 `invalid-date`；领取返回 `invalid-date`。
- 未达成：返回原状态和 `not-ready`，推荐仍指向下一道可练题；无题可推荐时显示“暂无可练题目”。
- 时钟回退：返回原状态和 `clock-backward`，UI 禁止领取并提示校准设备时间。
- 已领取：返回原状态和 `already-claimed`，不追加账本项。
- 离线只读：Provider 抛出 `offline_readonly`，不触发协调器或缓存操作。
- 保存失败或协调器释放：原状态不发布；UI 提示“奖励未确认，请重试”，重试可继续。若另一设备已经成功，冲突重放读取权威状态并回退为已领取，不重复付奖。
- 服务端快照无效、奖励改价、事实不足或 revision 过期：分别以 `invalid_progress_state` 或 `progress_conflict` 拒绝写入，已有快照保持不变。

## 7. 本模块允许使用的少量 Skill

本模块没有运行时 Skill 依赖。后续维护仅允许按任务需要使用：

- `verification-before-completion`：在规则、事务或 UI 改动后执行相关测试、构建/差异检查并确认结果。
- `systematic-debugging`：仅用于定位现有规则、持久化或端到端测试失败，不以诊断为由扩大模块边界。

上述 Skill 只能辅助验证和排错，不能改变本 Spec 中的奖励金额、成功事实、幂等键、权限门禁或 V2 兼容合同。
