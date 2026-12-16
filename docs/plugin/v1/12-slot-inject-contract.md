# 12-槽位注入契约与 sessions 依赖（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-16 · **作者**：lead

## 1. 现象

用户原话（第三轮报障）：

> 「实测仍然存在部分会话打开之后插件的位置显示的是省略号，你可以使用 cua-driver 操作一下，自己去看看，包括抓取日志复现，总之要修复这个 bug」

真实 UI 复现（截图 + 探针，2026-12-16）：

- 从侧栏打开旧会话「Pinnote 重构推进与验收」（`session-b30930fb-3fbd-4cff-b97f-70e697286d6c`，场景应为 `miniapp`）：
  输入框左侧按钮停在 `…`，等待数秒不恢复；切回其它会话再切回来仍可能停在 `…`。
- 同一会话的投影缓存里 `scenePreset` 明确为 `"miniapp"`，并非「没有场景」。
- 插件重载（组件重新挂载）后按钮显示「小程序开发」——说明宿主数据存在，坏的是客户端拿到它的路径。
- 临时探针把 `inject` 返回值放到按钮文字里：组件收到的 `debug` 为 `undefined`；把 `debug` 放进
  `inject` 返回的 `props` 里也拿不到——组件收到的是一个名为 `props` 的对象，不是 `sceneState` / `sessionList`。

### 根因（DSH 0.3.0 槽位注入契约 + 服务依赖时序）

1. **槽位 `inject` 返回值必须直接就是组件 props。**
   DSH 0.3.0 的 `dsh-client-ui-renderer/scoped-slots.tsx`：
   `runInject` → `bindInjectSources(inject(sessionId))`，除 `hooks` / `keyedHooks` 外，
   返回对象的字段直接展开给组件（`<Comp {...kit} {...injected} {...slotInjected.props} {...ownerProps}>`）。
   本插件一直返回 `{ props: { sceneState, sessionList } }`，组件因此只收到一个名为 `props` 的 prop；
   `sceneState` 与 `sessionList` 永远是 `undefined`。
   后果：`useSceneState(undefined)` 永远 `known:false`；`sessionList` 永远 `undefined`，
   会话清单订阅从不挂上；只剩 `useInventory` 的 HTTP `currentSceneKnown` 兜底。
   打开旧会话时宿主第一次 `inventory()` 可能还没登记/Agent 未就绪 → `currentSceneKnown:false`，
   之后再没有刷新或订阅 → 按钮永远 `…`；重挂载会再拉一次 HTTP，于是看起来「切几次就好了」。
2. **客户端插件没有把 `sessions` 列入 `inject`。**
   `apply(ctx)` 里用一次性 `ctx.get('sessions')` 拿服务；Cordis 只保证 `inject` 声明的服务在
   `apply` 时已激活。服务迟到时 `sessions` 为 `undefined`，投影源与清单订阅会一起失效。
   与上一轮（11）`conversation` 的时序假设同源，按 `BOUNDARY.md` B-18 必须一并修掉。
3. **DSH 0.3.0 的投影面存在 ≠ 值已到达。**
   `ProjectionValueStore.faceOf()` 只要会话绑定存在就返回一个面（恒定义）；
   投影还没 seed 时 `getSnapshot()` 返回 `undefined`。旧代码把「面存在」直接当
   `known: true`，于是投影未到时把 `undefined` 读成「确认没选」——先显示「选择场景」并锁输入框，
   随后基线到达才跳回场景名（违反 B-15 的三态约定）。判 `known` 必须看快照值本身。

### 与上一轮的关系

P11 修的 `ctx.inject(['conversation'])`、`store.data` 早退、`sessions.list` 订阅逻辑本身仍成立；
但 `sceneState` / `sessionList` 这两个 prop 从未送达组件，导致前两条修正根本没有生效的入口。
本轮把「入口」修通。

## 2. 目标

- 打开任何有场景的会话，按钮**直接**显示场景名，不依赖切会话或重挂载。
- 打开没有场景的会话，按钮显示「选择场景」（不是 `…`），闸门正常锁输入框。
- 客户端插件声明的依赖（`slots`、`sessions`）由 Cordis 保证就绪，不再靠一次性 `get` 碰运气。
- 测试脚手架按 DSH 0.3.0 的真实槽位契约拼 props，不再用错误的 `injected.props` 掩盖缺陷。

## 3. 方案与取舍

### A：槽位 `inject` 直接返回 props

```js
inject: sessionId => {
  ...
  return { sceneState: source, sessionList: sessions?.list }
}
```

与 DSH 官方插件一致（`dsh-client-ui-agent-preset` 的 `composerSeatInjected` 直接返回
`{ hooks, load, select, ... }`）。不引入兼容层、不在组件里猜 `props` 包装。

### B：把 `sessions` 加进客户端插件的 `inject`

```js
return {
  inject: ['slots', 'sessions'],
  apply(ctx) { ... }
}
```

Cordis 在 `sessions` 服务激活前不会调用 `apply`，`ctx.sessions` 必然可用；
与 `dsh-client-ui-agent-preset` / `dsh-client-ui-reference` 等官方客户端插件同一写法。

### C：测试脚手架对齐真实契约

`test/harness.mjs` 的 `mountFor` 改成：`inject(sessionId)` 的返回值（除 `hooks`/`keyedHooks` 外）
直接展开为组件 props；`hooks` 按 DSH 规则绑定为 `use<Name>`。
并把 `fakes.sessions` 同步到 `ctx.sessions`，让 `inject: ['slots', 'sessions']` 的写法在测试里也成立。

### D：投影「已知」以快照值是否到达为准

`createSceneStateSource.read()` 只在 `surface.getSnapshot() !== undefined` 时置 `known = true`；
`null` 仍是确认没选，`undefined` 仍是不知道（显示 `…`、不锁输入框）。

### 为什么不做的方案

- 不在组件里同时兼容 `props.sceneState` 与 `sceneState`——两套读法会让错误的契约继续存在。
- 不靠定时刷新/轮询去「碰」宿主状态（违反 B-5）。
- 不把 `…` 直接当「没选」去锁——那是 09 之前的老毛病（冷启动误报）。
- 不改宿主 `/api/scene-presets` 与 `scenePreset` 投影——本轮坏的是客户端 prop 送达路径。

## 4. 不做什么

- 不改 `index.js` 的宿主逻辑、不改场景文件格式、不改会话日志记录类型。
- 不改面板读写路径、不改 `switchScene`。
- 不重写 `createSceneStateSource`（它仍是读取会话投影的现有实现）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 槽位契约 | 修复前（旧 `{ props: ... }` 返回）更新后的 `scene-behavior` 场景状态断言变红；修复后全绿 |
| 服务依赖 | 客户端插件 `inject` 含 `sessions`；`ctx.sessions` 注入路径可用 |
| 投影未 seed | `[K9]` 绑定存在但快照 `undefined` + HTTP 不知道 → 按钮 `…`、不锁；修复前输出「选择场景」 |
| 有场景会话 | 真实 UI：打开 `session-b30930fb-…` 按钮直接显示「小程序开发」，不用切换 |
| 无场景会话 | 真实 UI：打开未选场景的会话显示「选择场景」，不是 `…` |
| 无回归 | `panel-refresh` / `counts-consistent` / `scene-behavior` / `scene-state-known` 全绿；插件重载 `applied` |
