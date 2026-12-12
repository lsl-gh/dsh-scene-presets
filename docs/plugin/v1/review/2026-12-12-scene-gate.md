# review — 技能排除语法 + 场景闸门（2026-12-12）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容。
> 纪律：评审只放 review/ 目录，禁止散落；结论回灌必须走「需求文档 → plan 条目 → 执行」。

- **评审人**: lead（机器 cachyos-x8664）
- **日期**: 2026-12-12
- **对象**: P5（`05-skill-negation.md`）、P6（`06-scene-gate.md`）
- **结论**: 通过；有一条**只能由用户验证**（重启 DSH 后的按钮显示），已单列

## 1. 评审范围与方法

- 先取事实再改码：查两台独立真相源（会话日志里的 plugin record、DSH 自己的投影缓存
  `~/.dsh/storages/session_projcache`），确认「场景丢失」不是持久化问题。
- 反馈循环：`test/scene-behavior.mjs` 共 18 项断言，全部驱动**真实 `client.js`**
  与**真实 Host `index.js`**（临时场景目录 + 真实技能库）。
- 反向验证：四条关键修复逐个退回，确认对应断言各自变红（见 §3）。
- 回归：`counts-consistent.mjs`、`panel-refresh.mjs`、三文件 `node --check`、插件重载。
- 顺手把测试脚手架抽成 `test/harness.mjs`，三条测试共用 —— 之前每加一条测试就要
  抄一遍 React-lite，抄三份就会开始各自漂移。

## 2. 结论与证据

| 结论 | 证据 |
|---|---|
| 技能开关「点不动」的根因是写回基准错 | 退回旧实现后 `[N1a] FAIL — ["pinnote-*","pinnote-prototype"]`：把名字**追加**进白名单，仍然命中 `pinnote-*`，所以开关不变 |
| 排除语法生效且不误伤 | `[N1a]` 写回 `["pinnote-*","!pinnote-prototype"]`；`[N1b]` 落盘后 `linkedSkills` 不含它；`[N2]` 同族 4/4 一个不少 |
| 关掉能再打开 | `[N3b]` 写回无任何 `!` 项；`[N3c]` 重新生效 |
| 「不设置 = 全部」也能关单个 | `[N4b]` 落盘 `["!ai-model-nodejs"]`；`[N4c]` 136 → 135 且不含它 |
| 选完自动关面板 | `[G1]` 打开=true 应用后=false；退回（删 `onClose`）→ `FAIL 应用后=true` |
| 重启后仍显示场景名 | `[G2]` HTTP 报 `currentScene: null` 时按钮仍显示「通配场景」；退回（只用 HTTP）→ `FAIL「选择场景」`。**依据**：投影缓存实测 `scenePreset.val = "daily"`，与我的代码无关 |
| 未选场景发不出消息 | `[G3a]` `blocks.set` 收到 `reason` 含「场景」；`[G3b]` 有场景时 `undefined` 解除；退回（`need=false`）→ `FAIL null` |
| 放弃必须二次确认 | `[G4a]` 先出确认框（文案含「不使用场景预设」）；`[G4b]` 确认后才 POST `/optout` |
| 新 MCP 默认关但有开关 | `[G5a]` 有开关且 `checked=false`；`[G5b]` 打开后写回白名单 |
| 没有重复既有实现 | 发送闸门用宿主 `conversation.blocks`（`InputBar` 自己会禁用+改 placeholder）；当前场景用宿主会话投影（和 `agentPreset` 同一条通道）；图标/开关/菜单仍来自 primitives |
| 没有新增硬编码 | 排除只有 `!` 前缀一个概念；不引入轮询、不写死毫秒 |
| 无回归 | 三条测试退出码 0；`node --check` 三文件全过；`plugin_manager set_plugin` → `application: applied`、`warnings: []` |

## 3. 反向验证（防「空断」）

| 退回什么 | 变红的断言 | 说明 |
|---|---|---|
| `toggleSkill` 用 `base.includes` 判定 | `[N1a]` | 正是用户报的「点不动」 |
| 去掉 composer 闸门 | `[G3a]` | 闸门不再是永真 |
| 当前场景只用 HTTP 快照 | `[G2]` | 重启场景真的会退化成「选择场景」 |
| 去掉 `onClose` | `[G1]` | 自动关闭不是恒成立 |

## 4. 遗留（需用户确认或另立项）

| 项 | 说明 |
|---|---|
| 重启后按钮显示 | 本机无法在不打断当前会话的前提下重启 DSH 实测。请用户重启后看按钮是否仍显示场景名 —— 若仍显示「选择场景」，说明宿主没把 `scenePreset` 投影送到客户端，需要回来查 `wire` 通道 |
| `mcp.yaml`（「全部mcp」） | 用户手写的「所有服务器」清单，新装的 MCP 不会自动进去，与场景名不符。可以让它改成「不写 `mcp`」（= 全部）—— 这是用户的文件，等其拍板 |
| 放弃预设后的提示 | 目前只在面板尾行写「本项目已选择不使用预设」，输入框不再提示。若用户希望常驻提示，需要再定文案与位置 |

## 5. 回灌

- 无新问题回灌；两条口径变更已登记 `BOUNDARY.md` B-10（`!` 排除语法）、B-11（状态走投影）。
