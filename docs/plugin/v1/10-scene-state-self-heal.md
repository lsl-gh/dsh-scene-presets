# 10-场景状态自愈（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-15 · **作者**：lead

## 1. 现象

用户原话：

> 「大部分绘画（会话）不手动选择的话都是三个点且不会自动恢复，除非我手动选择。而且新建会话插件并没有拦截输入，直接就可以输入内容发送。另外我新添加了1个mcp：cua-driver，插件并没有识别到。」

三条，前两条是同一处缺陷的两种表现，第三条是环境配置问题：

| # | 观察 | 实况 |
|---|---|---|
| A | 大部分会话按钮是 `…`，永远不会自己变成场景名，只有手动选过才正常 | 09 引入三态后，`currentSceneKnown` 长期为 `false` |
| B | 新建会话不锁输入框，可以直接发 | 同上：unknown 不锁，而它本该是「确认没选」→ 锁 |
| C | 新加的 MCP `cua-driver` 没出现在面板里 | DSH profile 里没有这一条 MCP 声明 |

### A/B 的根因（先列候选，再逐个证伪）

代码事实：

- `sessions`（本插件的会话表）**只**在 `agent/created` 事件里填充（`index.js:1047`）
- 而 `inventory()` 读 `sessions.get(sessionId)`，取不到就去 `readLoggedScene()`（`index.js:805-830`）
- `readLoggedScene()` 底层是 `sceneProjection.stateOf(agent.session)`

| # | 假设 | 预测（若成立） |
|---|---|---|
| H1 | 插件热重载会 `sessions.clear()`，而重载前已存在的 Agent 不会重新发 `agent/created`，这些会话永远不登记 | 手动选一次就好（`switchScene` 里有「没有就现建」的兜底）；且只在重载过的进程里出问题 |
| H2 | `sceneProjection.stateOf()` 对「还没 fold 到该 Session」的会话返回 `undefined`，被当成「不知道」 | 所有活着的会话都停在 `…`，与是否选过无关（选过的走了 `sessions` 分支） |
| H3 | 客户端拿不到 `sessionId`，请求没带参数 | 宿主 `currentSceneKnown` 恒 `false`，且手动选完也恢复不了 |
| H4 | `agent.id` 与 `sessionId` 不是同一个值 | 手动选也登记不上 |

结论：**H1 成立且 H2 是同一处缺陷的另一半**，H3/H4 证伪。

- 证伪 H3：用户说「除非我手动选择」——手动选完按钮就正常了，说明 `sessionId` 传得通。
- 证伪 H4：DSH 的 `agents.enter()` 里有一条硬断言
  `if (id !== agent.session.id) throw new Error(...)`（`dsh-agent/lib/index.js:691`），两者必然相等。
- H1 的证据：`switchScene` 有一句注释和兜底 ——「界面可能在 `agent/created` 之前就点了应用……
  所以切换场景时也走同一条登记路径：没有就现建」。**`inventory()` 漏掉了同一条兜底**，
  这就是不对称的地方。
- H2 的证据：`dsh-session-projection` 的 `stateOf` 在「未 fold」时返回 `undefined`
  （`getState(key)` 无值），这只表示**投影没数据**，不表示**日志没记录**。
  09 用它判「未知」，于是活着的会话也被判成「不知道」。

**A 和 B 是同一个洞的两面**：`sessions` 没条目 → 回读投影 → 投影说 `undefined` →
known=false → 按钮 `…`、输入框不锁。新建会话最容易踩到（它连日志都没有）。

## 2. 目标

- 会话**活着**（`ctx.agents.get(sessionId)` 有值）就等于「已知」：
  日志里没记录 → 确认没选 → 提示「选择场景」并锁输入框。
- 会话**没活**（还没恢复）才是「不知道」→ 按钮 `…`、不锁。
- 不需要用户手动选一次来「唤醒」状态。
- `cua-driver` 这类新加的 MCP 能出现在面板里 —— 前提是它真的在 DSH 的 MCP 清单里。

## 3. 方案与取舍

### A/B：`inventory()` 补上和 `switchScene` 同一条「按需登记」

```js
let registered = sessions.get(sessionId)
if (registered === undefined && safe(() => ctx.agents.get(sessionId)) !== undefined) {
  registered = registerSession(sessionId)
}
```

- 会话活着但没登记 → 现场登记，走 `registerSession` 已有的恢复逻辑（读日志、重算工具面）。
- 登记后 `currentSceneKnown = true`，`currentScene = state.sceneId ?? null`。
- 这是**补齐既有实现**，不是新造一套：`switchScene` 早就是这么做的，只是 `inventory()` 漏了。

**为什么不改 `loggedSceneState`**：第一版改过（把「agent 活着」直接判成 `known: true`），
但反向验证发现它被按需登记完全遮住 —— 撤掉它测试仍全绿，属于**空断**。
按「精准修改」原则回退，只留按需登记这一处真起作用的改动。

### C：`cua-driver` 不是插件 bug

`mcpManager.list()` 读的是 `config.servers.get()` 的**实时引用**（`dsh-mcp-manager:222-233`），
不是启动快照 —— 所以插件这边没有缓存问题。核对结果：

```
profile（~/.dsh/profiles/desktop/cordis.patch.yml）20 条 MCP
hub   （/home/lsl/dev/mcp-hub/config.json）        20 个 server
hub 有而 profile 没有：cua-driver、shopping
profile 有而 hub 没有：yuantoutao
```

`cua-driver` 只加在了 mcp-hub，没在 DSH profile 里声明，DSH 根本不知道这个服务器存在。
**插件显示的是「DSH 里有哪些 MCP」，绕过 DSH 去读 hub 配置会让界面列出用不了的服务器。**

修法：在 profile 里补一条声明（与现有 20 条同格式），重启 DSH 生效。

## 4. 不做什么

- 不让插件去读 mcp-hub 的配置 —— DSH 的 MCP 清单才是权威，越过它只会显示勾了也用不了的名字。
- 不给「未知」加超时兜底（等 N 秒就当没选）—— 那是拿时间猜状态。
- 不改 `scenePreset` 投影的 `init/apply`，不改会话日志格式。
- 不动其他会话状态判定（`[G2]/[G3a]/[G3b]/[G4c]` 全部保持）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 会话活着就算已知 | `[K1]` 会话活着 + 投影未 fold → `currentSceneKnown: true`、`currentScene: null` |
| 日志里有场景能读回 | `[K2]` → `currentScene: 'wild'`、`known: true` |
| 会话没恢复才叫不知道 | `[K3]` 没有活 Agent → `known: false` |
| 按需登记幂等 | `[K4]` 连问两次都 `known: true` |
| 反向验证 | 撤掉按需登记 → `[K1]`/`[K4]` 变红，`[K2]`/`[K3]` 仍绿（有判别力） |
| 无回归 | `panel-refresh` / `counts-consistent` / `scene-behavior`（25 项）/ `scene-state-known`（4 项）全绿 |
| C | profile 里 20 → 21 条，`parseEntryYaml` 解析通过；重启后面板出现 `cua-driver` |
