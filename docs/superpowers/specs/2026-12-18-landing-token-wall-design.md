# 落地页重做：斜向令牌墙动态演示

日期：2026-12-18

## 目标

重新设计落地页（不沿用旧版 `src/landing/` 的视觉与组件），首屏以一段"斜着的 SQL 令牌墙 + 假鼠标随机点击 + 查询正确打绿勾"的循环动画为主角，传播交互式 SQL 练习的核心体验。视觉完全遵循 [DESIGN.md](../../../DESIGN.md) 的 Loom 设计语言。

## 页面结构

自上而下：

1. **顶部导航**：左「SQL搭子」品牌标识，右胶囊按钮「进入学习路径 →」（`button-primary`）。
2. **Hero 上半栏（居中）**：eyebrow「交互式 SQL 练习」、大标题、一句副文案、两个胶囊按钮（主：「去网站练 SQL」，路由沿用现有 `hash-route` 生成方式；次：「看看练什么」，页内锚点滚动到卖点区）。
3. **Hero 下半栏**：整幅斜放令牌墙演示，占满内容容器宽度，是首屏视觉主角。
4. **卖点区 3 段**：① 点选拼 SQL，不用背语法；② 错了即时反馈与智能复习；③ 成长进度与每日任务。每段标题 + 一两句说明，白底，配柔和 pastel 卡（`blue-soft` / `accent-purple-soft`、`rounded.xl`）。
5. **底部 CTA 带**：钴蓝 `feature-band-blue` 风格，一条标题 + 「开始练习」按钮；下方轻量 footer。

视觉规则：白底、钴蓝 `#1868db` 唯一行动色、pill 按钮、Plus Jakarta Sans（项目已有）、大圆角、少阴影（仅 Elevation 1 与 Hero 卡片 Elevation 2）。

## 令牌墙组件

### 结构与令牌

- 竖向令牌流按列排布：桌面端约 6 列，移动端（≤767px）3 列。
- 整面墙套 CSS 3D 倾斜：`perspective` + `rotateX` 让墙向后仰 + 少量 `rotateZ` 斜切。
- 每列令牌无缝纵向循环、从上往下滑，各列速度略有差异，造成层次。
- 令牌取自真实令牌库词汇：`SELECT` `FROM` `WHERE` `AND` `OR` `ORDER BY` `GROUP BY` `HAVING` `JOIN` `ON` `LIMIT` `AS` `DISTINCT` `COUNT(*)` `SUM(...)` `OVER()` `PARTITION BY` 等。
- 令牌外观：白色/浅蓝胶囊按钮、Elevation 1 轻阴影、关键字等宽感字体，少量用 `blue-soft`、`accent-purple-soft` 点缀。

### 着色器

- 墙后铺一层自写轻量 WebGL fragment shader（思路参考 paper-shaders 的 MeshGradient + 颗粒），不新增运行时依赖。
- 色板取自 Loom：`blue-soft`、`accent-purple-soft`、淡钴蓝；缓慢流动 + 细噪点，压低对比度，不抢按钮文字可读性。
- WebGL 上下文不可用时回退为静态 CSS 渐变，画面结构不缺失。

### 三段动画（一轮约 10~12 秒，循环）

由 GSAP timeline 串联，暴露 `data-phase` 便于测试与样式切换：

1. **滑动**：墙持续下滑，光标停在画面上沿。
2. **乱点**：光标从上方一路向下做 6~8 次随机跳点；每次点击有按下缩放 + 蓝色点击涟漪，被点中的令牌压下并亮一圈钴蓝。点击随机、无 SQL 逻辑含义，纯视觉表演。
3. **收束打勾**：乱点痕迹淡出，墙中央浮出一行完整正确 SQL 令牌（如 `SELECT name FROM students WHERE score > 90`），随后大号绿色圆形对勾弹出并停留约 1.8 秒，整体淡出重置，进入下一轮。

### 运行控制与无障碍

- 演示离屏或页面切后台时暂停，重新可见后继续。
- `prefers-reduced-motion: reduce` 时不播放动画，停在静态画面：斜墙 + 正确 SQL 行 + 绿勾。
- 整块演示 `aria-hidden`，不进入读屏与 Tab 顺序；真实标题、文案、CTA 保持可访问。
- 不做高频率闪烁；点击反馈与对勾为单次缓动。

## 文件边界

重写 `src/landing/`：

- `LandingPage.tsx`：新页面结构。
- `TokenWall.tsx`：墙、令牌、光标与 GSAP 动画编排。
- `TokenWallShader.tsx`：WebGL shader 层及回退。
- `token-wall.ts`：令牌数据与节奏参数。
- `landing.css`：重写样式。
- 删除旧 `WelcomeShowcase.tsx`、`ShowcaseLight.tsx`。

## 验证

- `LandingPage.test.tsx`：标题、CTA 链接、令牌墙渲染、reduced-motion 静态状态。
- `e2e/landing-page.spec.ts`：适配新结构，桌面与 390px 移动端项目均通过。
- 运行 `npm test`、`npm run build`、落地页相关 E2E。
- 人工检查：动画节奏、shader 在无 WebGL 下回退、移动端 3 列布局与文字可读性。

## 兼容与回退

纯前端展示改动，不改动存储数据、权限、进度或奖励规则；无迁移需求。如动效或性能不达标，可仅移除 shader 层或降级为静态斜墙，页面内容与路由不受影响。
