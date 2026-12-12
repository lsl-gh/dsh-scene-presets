# 06-场景闸门（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-12 · **作者**：lead

## 1. 现象

用户提出四条，都在「选了场景之后」这条主线上：

| # | 原话 | 现状 |
|---|---|---|
| A | 「用户在一级页面选择场景预设后要自动关闭页面」 | 点一行只应用场景，面板**不关**，得再点一次按钮 |
| B | 「保证用户在已选择预设的会话下面，dsh 重启之后仍然保持之前的预设，而不是显示选择预设」 | 重启后按钮显示「选择场景」，看不出这个会话用的哪套 |
| C | 「如果用户没有选择预设，就不要让用户发送会话，并提示用户选择预设」 | 没有场景也能直接发消息，静默按「全部工具」跑 |
| D | 「可以允许用户不选择预设，但是要二次确认用户是否知道不选择预设的后果」 | 没有任何「我要不用预设」的入口 |

### B 的根因（已用两个独立真相源定位）

先确认持久化没坏：

```
$ zstd -dc ~/.dsh/sessions/.../session.v4.jsonl.zstd | grep scene-presets
{"type":"plugin:scene-presets/selected","seq":4,"data":{"scene":"daily"},"ignorable":true}

~/.dsh/storages/session_projcache/sessions/session-e667c71a….json
  rows.scenePreset = {"ver":1,"seq":9047,"val":"daily"}
```

记录在、DSH 自己的投影缓存里也是 `"daily"`。**坏的是读取路径的时机**：

```
inventory():  current = sessions.get(sessionId)?.sceneId ?? readLoggedScene(sessionId)
readLoggedScene():  需要 ctx.agents.get(sessionId) 已经存在一个活 Agent
```

页面刚打开时宿主那边可能还没有这个会话的活 Agent，于是返回 `null` → 按钮显示
「选择场景」。而客户端**只在面板打开时重拉**（`useEffect` 依赖 `open`），
所以用户不开面板就一直看到「选择场景」。

结论：**不能再用一次性的 HTTP 快照去回答「我在哪个场景」**，那是一个会过期的
第二真相源。DSH 已经把会话投影传给客户端（`agentPreset` 就是这么显示的），
场景应该走同一条通道。

## 2. 目标

- 点一行应用场景后，面板自动关闭（一个动作只做一件事，不做二次点击）。
- 重启 DSH 后，已选场景的会话在按钮上仍然显示场景名；恢复过程不依赖「有没有活 Agent」。
- 没有场景、且用户没有明确放弃时，**发不出消息**，输入框直接提示要选场景。
- 用户可以放弃场景，但必须过一次二次确认，确认后该会话不再被打扰（重启后也不打扰）。
- 新装的 MCP 默认**不进**任何场景，但必须在勾选页有开关，让用户自己决定。

## 3. 方案与取舍

### A：应用后关面板

`ScenePanel` 增加一个 `onClose`，`onApply` 应用成功后调用。不新增状态。

### B：当前场景改读会话投影

DSH 的客户端会话对象上已经有投影面：

```js
sessions.binding(sessionId).session.projections.faceOf('scenePreset')  // getSnapshot / subscribe
```

`scenePreset` 是本插件 Host 半边注册的投影（`wire` 已声明），DSH 在恢复会话时
会自己把日志重放进投影 —— 和 `agentPreset` 完全同一条路径。所以客户端改成：

- **当前场景**：投影（响应式、重启安全），替代原来的 `data.currentScene`；
- **场景清单**：仍然走 HTTP（那是文件系统的事实，本来就该现读）。

`inventory` 里的 `currentScene` 保留作为回退（HTTP 先到、投影未就绪的空档）。

**为什么不改成「轮询 HTTP 直到拿到 sceneId」**：那是用重试掩盖一个错误的真相源，
而且违反「不引入轮询」。

### C：发送闸门复用 DSH 的 composer block

DSH 的 `conversation` 服务上有一个现成的阻塞登记（`ui-conversation` 自己用它，
`InputBar` 收到 `blocked` 后：主按钮 disabled、编辑器只读、**placeholder 直接显示
`block.reason`**）：

```js
ctx.get('conversation').blocks.set(sessionId, { reason: '请先选择场景预设…' })
ctx.get('conversation').blocks.set(sessionId, undefined)   // 解除
```

不自己画遮罩、不禁用按钮、不拦截 keydown —— 全部交给宿主已有的那条通道。

### D：放弃预设 = 一条会话记录 + 二次确认

放弃状态必须和场景一样能跨重启，所以同样用 plugin record：

- 记录类型 `plugin:scene-presets/opt-out`，data `{ optedOut: true }`
- 投影 key `sceneOptOut`，state 布尔，`wire` 声明后客户端直接读

**为什么用第二条投影而不是把 `scenePreset` 的 state 改成对象**：那要把
`stateVersion` 从 1 升到 2，已有机器的投影缓存里是裸字符串（`"daily"`），
升版等于把所有历史会话的场景清掉 —— 为了省一条记录不值得。

二次确认用面板里已有的 `ConfirmDialog`，文案说清后果（不选 = 全部 MCP 工具
与全部技能都开，工具面最大）。

### 新 MCP 的语义（不改代码，只锁行为）

当前实现已经是「白名单 ∩ 上游」：新装的 MCP 不在任何场景的白名单里 → 默认关；
但勾选页列出的是**全部** `data.servers` → 一定有它的开关。本轮只补一条回归断言
把这个行为钉住，**不改成排除式**（排除式会让新 MCP 默认进所有场景，与用户要求相反）。

## 4. 不做什么

- 不拦截 `/scene` 命令、不拦截会话恢复/继续（`auto-resume` 的继续消息不受闸门影响）。
- 不给「放弃」加全局默认值（只按会话记）。
- 不改 `InputBar`、不改 composer 布局。
- 不在闸门里做任何「猜用户想选哪个场景」的推荐。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| A 自动关闭 | `[G1]`：点一级页一行 → 面板节点消失、`aria-expanded` 为 false → PASS |
| B 重启后仍是场景名 | `[G2]`：HTTP 返回 `currentScene: null` 但投影为 `"daily"` 时，按钮文字是「日常」→ PASS |
| C 未选场景发不出消息 | `[G3]`：无场景 → `blocks.set` 被调用且 `reason` 含「场景」；有场景 → 解除（`set(undefined)`）→ PASS |
| D 放弃需二次确认 | `[G4]`：点「不设置」先出确认框；确认后才写入 opt-out 记录，且闸门解除 → PASS |
| 新 MCP 默认关且有开关 | `[G5]`：注入一个上游新增的服务器 → 勾选页有它的开关且为「关」；打开后写回白名单 → PASS |
| 无回归 | 全部既有反馈循环 PASS；插件重载 `applied`；DSH 重启后本文档 B 项实测 |
