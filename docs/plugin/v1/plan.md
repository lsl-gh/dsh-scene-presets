# 插件 执行计划（v1）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容。
> 纪律：做一个勾一个，禁止做完补勾、禁止伪勾（未做保持 `[ ]` 并注明原因）；checkbox 四态 `[ ]`未开工 / `[~]`进行中 / `[x]`完成 / `[!]`受阻，与 worklog 状态 🔄/✅/⛔ 一一对应；本文件只管执行——论证回需求文档、过程回 worklog、评审回 review/；写完立即提交，合并先拉新。

## P0 — 修「面板数据不随上游刷新」（`01-stale-data.md`）

- [x] 建能变红的反馈循环：最小钩子运行时渲染真实组件，开关面板三次数请求数 —— 验收：修复前输出 `FAIL`、请求数 1
- [x] 断言 Host 无缓存：改 `mcpManager.list()` 后重调 `/api/scene-presets` —— 验收：输出 `PASS Host 清单随上游实时变化`
- [x] `useInventory` 把已有的 `refresh` 一并返回 —— 验收：`node --check client.js` 通过
- [x] 面板打开时刷新（`useEffect` 依赖 `open`）—— 验收：反馈循环转 `PASS`，请求数随开合递增
- [x] 面板开着时页面重新可见也刷新（`visibilitychange`）—— 验收：effect 在 `open` 为假时不挂监听
- [x] 无硬编码：不引入 `setInterval` 与毫秒常量 —— 验收：`grep -n "setInterval" client.js` 无输出
- [x] 插件重载无 warning —— 验收：`plugin_manager set_plugin` 返回 `application: applied`
- [x] 把反馈循环落成仓库内的回归测试 `test/panel-refresh.mjs`（纯 node 可跑，零依赖）—— 验收：`node test/panel-refresh.mjs` 退出码 0；把刷新 effect 去掉后退出码 1

## P1 — 开源到 GitHub（`02-open-source.md`）

- [x] 写 `.gitignore`（排除 `node_modules`、生成的技能目录、`*.bak-*`、本机 profile 副本）—— 验收：`git status` 里不出现上述文件
- [x] 写 `LICENSE`（MIT，署名 `lsl-gh`）—— 验收：文件首行为 `MIT License`
- [x] 写 `README.md`（安装、字段、三套示例场景、排障）—— 验收：含「安装」「字段」「示例」「排障」四节
- [x] 全仓扫描凭据（GitHub / Gitee / 微信开发者工具 Token）—— 验收：扫描无命中
- [x] `git init` + 首次提交 —— 验收：`git log --oneline` 至少一条
- [x] 用 GitHub API 建公开仓库 `lsl-gh/dsh-scene-presets` —— 验收：`GET /repos/...` 返回 `private: false`
- [x] `git push` 推 `main` —— 验收：`GET /repos/.../commits` 能看到该提交
- [x] 从仓库重新 clone 到临时目录复验 —— 验收：`node --check` 三个 JS 文件全过

## P2 — 阶段评审

- [x] 写 `review/` 评审记录并回填证据 —— 验收：`review/` 下文件含探针输出与提交号

## P3 — 数字与开关一致（`03-counts-consistent.md`）

- [x] 建能变红的反馈循环 `loop-counts.mjs`：用真实 profile + 真实技能库跑 inventory，断言行尾数字 = 可见开关数、开关数 = Host 命中数 —— 验收：B/C/D 三项均 `FAIL`
- [x] Host：`inventory` 增加 `linkedServers`（白名单 ∩ `mcpManager.list()`）—— 验收：日常场景 9 → 7
- [x] 客户端：技能开关改用 `linkedSkills` 判定，不在客户端重实现通配符 —— 验收：`grep "endsWith('\\*')" client.js` 无输出；显示为开的数量 = 8
- [x] 客户端：行尾 MCP 数改用 `linkedServers.length` —— 验收：行尾 7 = 面板可见 7
- [x] 客户端：勾选页把已生效的技能排到前面，折叠与搜索逻辑不动 —— 验收：首屏能看到已选项
- [x] 重跑 `loop-counts.mjs` 三项全 `PASS`，且 `node test/panel-refresh.mjs` 无回归 —— 验收：命令退出码 0
- [x] 插件重载无 warning —— 验收：`plugin_manager set_plugin` 返回 `application: applied`

## P4 — 清单以上游为准（`04-upstream-truth.md`）

- [x] 建能变红的反馈循环：往清单里注入一个上游不存在的名字，断言一级页/二级页/开关三个数相等 —— 验收：修复前 `[E1] 一级页 7 == 二级页标题 10 → FAIL`、`[F]` 写回数组里仍带幽灵
- [x] 客户端：二级页 `mcpOn` 改用 `linkedServers` 判定，与一级页、与技能侧同源 —— 验收：`grep -c "mcpSet.has" client.js` 为 0（只余 `linkedServers` 分支）
- [x] 客户端：分组标题的文字与 `selected` 共用一个 `mcpPicked` / `skillPicked` 表达式 —— 验收：`grep -c "mcpSet.size" client.js` 为 0
- [x] 客户端：`toggleMcp` / `setAllMcp` 的写回基准改为 `scene.linkedServers` —— 验收：`[F]` 写回数组不含幽灵
- [x] 清理场景文件：`daily.yaml` 删 `playwright` / `yuantoutao`，`miniapp.yaml` 删 `playwright` —— 验收：`grep -n "playwright\|yuantoutao" ~/.dsh/scene-presets/*.yaml` 无输出
- [x] 反馈循环四项全 `PASS`，`node test/panel-refresh.mjs` 无回归 —— 验收：命令退出码 0
- [x] 文档与边界回填：`DETAIL.md` 去掉写死数量、`README.md` 示例同步、`BOUNDARY.md` 登记 B-8 / B-9 —— 验收：`grep -n "playwright" README.md docs/DETAIL.md` 无输出

## P5 — 技能排除语法（`05-skill-negation.md`）

- [x] 建能变红的反馈循环 `test/scene-behavior.mjs`：用临时场景目录 + 真实技能库，关掉 `pinnote-*` 命中的技能 —— 验收：修复前 `[N1a] FAIL — ["pinnote-*","pinnote-prototype"]`（即用户报的「点不动」）
- [x] Host：`makeSkillMatcher` 支持 `!` 前缀；空正模式 + 有排除 = 全部减排除 —— 验收：`[N4b]` 落盘 `["!ai-model-nodejs"]`、`[N4c]` 135/136
- [x] 客户端：`toggleSkill` / `setAllSkill` 按**实际生效状态**决定动哪一边，不再用 `base.includes` —— 验收：`[N1a]` 写回含 `!pinnote-prototype`
- [x] 不误伤同族 + 关掉再打开回到原状 —— 验收：`[N2]` 4/4、`[N3c]` 重新生效
- [x] 三条既有反馈循环全绿 —— 验收：`counts-consistent` / `panel-refresh` / `scene-behavior` 退出码 0

## P6 — 场景闸门（`06-scene-gate.md`）

- [x] 抽取共用测试脚手架 `test/harness.mjs`（真实 Host + React-lite），三条测试不再各抄一份 —— 验收：`counts-consistent` 改用后仍全 PASS
- [x] 一级页点一行应用后自动关面板 —— 验收：`[G1]` 打开=true 应用后=false（反向验证去掉 `onClose` → FAIL）
- [x] 当前场景改读会话投影 `scenePreset`，HTTP 的 `currentScene` 只做空档回退 —— 验收：`[G2]` HTTP 为 null 时按钮仍显示「通配场景」（反向验证退回归 HTTP → FAIL）
- [x] 没有场景时用 DSH 的 `conversation.blocks` 锁住 composer 并给出提示 —— 验收：`[G3a]` reason 含「场景」；有场景 `[G3b]` 解除（反向验证 → FAIL）
- [x] 「不设置预设」入口 + 二次确认；确认后写 `plugin:scene-presets/opt-out` 记录（新投影 `sceneOptOut`）—— 验收：`[G4a]` 出确认框、`[G4b]` 写 `/optout`
- [x] 上游新增的 MCP 默认关、但面板必须有开关 —— 验收：`[G5a]` 有开关且为关、`[G5b]` 打开后写进白名单
- [x] README 补 `!` 排除语法与四条踩坑 —— 验收：`grep -n '"!pinnote-prototype"' README.md` 有输出
- [x] 插件重载无 warning —— 验收：`plugin_manager set_plugin` 返回 `application: applied`

## P7 — 无预设与即时切换（`07-no-preset.md`）

- [x] 反馈循环先红：`[G4c]` 复现「确认放弃后仍锁着」—— 把 `currentId` 退回只信投影，输出 `FAIL 现在={"reason":"请先选择场景预设…"}`、按钮「选择场景」，与用户报障一致
- [x] 内置 `all` 改名「无」，描述改为「屏蔽不生效」 —— 验收：`[G4d]` 按钮文字「无」
- [x] 放弃预设改走 `mutate('switch', {id: 内置 id})`，删掉 opt-out 写入与 `optout` 路由；旧 opt-out 记录只读兼容读成 `all` —— 验收：`[G4b]` 请求是 `/switch` 且 `id=all`
- [x] 闸门判定改 `currentId === null`，并把 `store.data` 纳入依赖；解锁前先读当前值，避免 `undefined === undefined` 早退 —— 验收：`[G4c]` 之前锁着=true 现在=null
- [x] 移除 `turnBoundaryOf` 回合拦截 —— 验收：`[G6c]` 回合开着时不再返回「等它结束」（加回去则变红）
- [x] 删掉写死全量清单的 `mcp.yaml`（移到 `.removed-mcp.yaml.bak`，不被场景扫描）—— 验收：`grep -n "^mcp:" ~/.dsh/scene-presets/*.yaml` 对 mcp 场景无输出
- [x] 测试脚手架补：`commands` 捕获、`agent`/`boundary` 覆写、`inventory` 可为函数、`onWrite` 观察；汇总移到所有断言之后（否则新断言不计入退出码）—— 验收：`scene-behavior` 23 项、退出码 0
- [x] 文档同步：「全部」→「无」（README / DETAIL）、README 补「没选预设时输入框是锁的」—— 验收：`grep -n "内置「全部」" README.md docs/DETAIL.md` 无输出

## P8 — 开源与上架准备（`08-market-prep.md`）

- [x] 调研市场规则：索引/提交入口/收录要求/审核高频退回项 —— 验收：`08-market-prep.md` §3 五条事实各有出处
- [x] 核实「本机接口认证」一项不适用 —— 验收：`cordis_inspect` 查 `connection` 服务只有 `admit`/`authentication`，无 `requestRejection`；`WebServer.authorize` 对未声明 `auth` 的路由默认 `required`
- [x] `package.json` 补齐可发布元数据（去 `private`、repository/homepage/bugs/keywords/author、`engines.dsh: ^0.2.3-alpha.4`、version 1.0.0）—— 验收：`npm pkg get license engines version` 三项正确，`private` 为空
- [x] `npm pack --dry-run` 校验发布包 —— 验收：40 项内清单含 index/client/scene-file/patch/locale/DETAIL/icon/LICENSE/README，且不含 `test/`
- [x] README 补「从插件市场安装」与版本要求 —— 验收：README「安装」节含 Discover 步骤与 `dsh plugin add`
- [x] 写可直接粘贴的收录申请 `docs/plugin/v1/market-submission.md` —— 验收：含插件地址、中英说明、engines、许可证、认证说明
- [x] 三条测试 + `node --check` 无回归 —— 验收：退出码 0
- [x] 发布：npm 公开发布 —— 2026-12-17 16:35 用 granular bypass-2FA token 发布 `dsh-scene-presets@1.0.0`；`npm view` 已见 `1.0.0`、`dist-tags.latest = 1.0.0`（先出现 `0.0.0-stage` 占位版，属正常）
- [x] 提交插件市场收录申请 —— 2026-12-17 16:40 以 lsl-gh 提交 `polang233/dsh-plugin-index#1170`（npm 包名 `dsh-scene-presets`，附 1.0.0 / MIT / engines）

## P9 — 场景状态「未知」不等于「没选」（`09-scene-state-unknown.md`）

- [x] 建能变红的反馈循环：`[G7a]/[G7b]` —— 投影绑定未就绪 + 宿主 `currentSceneKnown:false` 时，按钮**不得**显示「选择场景」、`blocks` **不得**锁该会话 —— 验收：修复前输出 `FAIL`
- [x] 宿主 `/api/scene-presets` 增 `currentSceneKnown`：`sessions` 有条目或能 `readLoggedScene` 出值 → 已知；否则 unknown —— 验收：探针里无活 Agent 时返回 `false`，登记后返回 `true`
- [x] 客户端 `currentId` 三态化（`undefined`=unknown / `null`=没选 / id=已选），闸门只认 `=== null`；unknown 期间按钮不落「选择场景」—— 验收：`[G7a]/[G7b]` 转绿、`[G3a]`/`[G2]`/`[G3b]` 不变
- [x] 反向验证：把客户端三态判定退回 `fromScene ?? fromHttp ?? null` → 只有 `[G7a]/[G7b]` 变红、`[G4c]` 仍绿（证明断言打在根因上且有判别力）
- [x] 三条反馈循环全绿 + 插件重载 `applied` —— 验收：`panel-refresh` / `counts-consistent` / `scene-behavior` 退出码 0

## P10 — 场景状态自愈（`10-scene-state-self-heal.md`）

- [x] 建能变红的反馈循环：`[K1]`～`[K4]` 走真实 GET 路由断言三态 —— 验收：撤掉按需登记后 `[K1]/[K4]` 输出 `FAIL`、`[K2]/[K3]` 仍 `PASS`
- [x] `inventory()` 补「按需登记」：`sessions` 无条目但 `ctx.agents.get(sessionId)` 有值 → `registerSession(sessionId)`，与 `switchScene` 同一条路径 —— 验收：`[K1]` 由 `known=false` 转 `true`
- [x] 反向验证并回退多余改动：第一版改的 `loggedSceneState` 被按需登记完全遮住（撤掉它测试仍全绿 = 空断），按精准修改原则回退 —— 验收：只留一处改动，反向撤掉它 `[K1]/[K4]` 变红
- [x] `test/harness.mjs` 的假投影改成真实语义：`stateOf()` 原样返回 `loggedScene`（`undefined` = 未 fold，不是「没记录」）—— 验收：改前 `[K1]` 假绿，改后先红再转绿
- [x] 核实 `cua-driver` 未识别的原因：对比 profile 20 条与 hub 20 个 server，hub 有而 profile 没有的是 `cua-driver`、`shopping` —— 验收：`comm -13` 输出这两个名字
- [x] 在 profile 补 `mcp-server-cua-driver` 声明（改前备份 `cordis.patch.yml.bak-20261215-182058`，md5 核对一致）—— 验收：`parseEntryYaml` 解析通过、文件 19713 → 20055 字节
- [x] 四条反馈循环全绿 + 插件重载 —— 验收：`panel-refresh` / `counts-consistent` / `scene-behavior` / `scene-state-known` 退出码 0

## P11 — 闸门不依赖服务/数据的到达时序（`11-gate-service-readiness.md`）

- [x] 反馈循环先红：`[K5]` 迟到注册的 `conversation` 服务、`[K6]` 会话迟到恢复、`[K7]` 清单不返回 —— 验收：三处改动分别撤回后对应断言变红
- [x] `composerBlocks` 改 `ctx.inject(['conversation'], …)` 等就绪，并用监听集合唤醒已挂载组件（与 `index.js` 等 `connection` 同一写法）—— 验收：`[K5]` 服务到位后立刻锁
- [x] 闸门早退条件改为 `store.data === undefined && sceneKnown !== true` —— 状态一旦确定就不再被清单拖住 —— 验收：`[K7]` 锁落地
- [x] 订阅 `sessions.list`（DSH 自己的响应式会话清单）触发 `store.refresh()`，让会话恢复后按钮自己从「…」恢复 —— 验收：`[K6]` 不重新挂载也能显示场景名
- [x] `test/harness.mjs` 补 `ctx.inject` / `provide()` / `createSnapshotStore`；`panel-refresh.mjs` 的 ctx 桩补 `inject` —— 验收：四条反馈循环全绿
- [x] 反向验证：分别撤掉 A-1 / A-2 / B 三处改动 → 只有对应断言变红（`[K5]` / `[K7]` / `[K6]`），其余仍绿

## P12 — 槽位注入契约与 sessions 依赖（`12-slot-inject-contract.md`）

- [x] 建能变红的反馈循环：`test/harness.mjs` 的 `mountFor` 按 DSH 0.3.0 槽位契约直接展开 `inject` 返回值 —— 验收：修复前 `scene-behavior` 4 项变红（G2 / G3b / K6 / K7）
- [x] `client.js` 槽位 `inject` 改为直接返回 `{ sceneState, sessionList }` —— 验收：反馈循环转绿
- [x] `client.js` 声明 `inject: ['slots', 'sessions']`，用注入的 `ctx.sessions` —— 验收：测试桩同步 `ctx.sessions`，`[K8]` PASS
- [x] 投影 `known` 只在快照值到达（`!== undefined`）时成立 —— 验收：`[K9]` 修复前「选择场景」、修复后 `…` 且不锁
- [x] 反向验证：把槽位 `inject` 改回 `{ props: ... }` → 对应断言变红，其余绿 —— 验收：G2 / G3b / K6 / K7 变红，共 4 项
- [x] 真实 UI 验证：打开旧会话直接显示「小程序开发」/「日常」；无场景会话显示「选择场景」—— 验收：截图 + 探针
- [x] 四条反馈循环全绿 + 插件重载 `applied` + 文档/边界/评审回填 —— 验收：退出码 0
