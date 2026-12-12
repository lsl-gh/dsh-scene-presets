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
