# 11-闸门不能依赖「服务早就在」和「数据早就有」（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-15 · **作者**：lead

## 1. 现象

用户原话（第二轮报障，说明 10 的修法没解决）：

> 「实测新建对话还是可以不选场景预设，也不设置本会话不使用场景预设一样可以输入。且重启之后每个工作区的会话要多切换几次才会显示预设名称，不多切换几次的话有概率还是省略号」

拆成两条可验证的事实：

| # | 观察 | 判定 |
|---|---|---|
| A | 新建对话：按钮显示「选择场景」，但输入框可编辑、可发送 | 状态算对了（`null`），**锁没写进去** |
| B | 重启后旧会话按钮是 `…`，要来回切几次才显示场景名 | 状态一直是「不知道」，**没有任何东西把它叫醒** |

### 根因（两条独立的时序假设，都写死在代码里）

**A 的两条假设**

1. `composerBlocks = get('conversation')?.blocks` 在 `apply(ctx)` 里**只取一次**。
   `conversation` 是别的插件提供的服务，注册顺序不保证；本插件先就绪时这里就是
   `undefined`，而 `useEffect` 的第一句是 `if (composerBlocks === undefined) return`
   —— 闸门**永久失效**，连报错都没有。
2. 闸门 effect 里还有一句 `if (store.data === undefined) return`（清单没拉回来先别锁）。
   投影已经明确说「没选」时，这句话仍然会把锁吞掉 —— 一次没返回的清单请求
   就能让闸门整个关掉。

**B 的假设**

3. `createSceneStateSource.read()` 只在**订阅回调**里重新读；而 `subscribe()` 在
   投影面还没就绪时返回的是空函数（`() => {}`）。会话恢复后投影面出现了，
   但**没有人再调用过订阅**，于是 `view.known` 永远是 false，按钮永远 `…`。
   用户「切几次会话」之所以能好，是因为切会话会重新挂载组件、重跑一次 `read()`。

| # | 假设 | 预测（若成立） |
|---|---|---|
| H1 | `conversation` 服务在本插件之后注册，一次性 `get` 拿到 undefined | 给一个「迟到注册」的假服务，闸门应当仍能生效 —— 现行代码不会 |
| H2 | `store.data` 早退吞掉了本已确定的锁 | 清单永远不返回 + 投影说没选 → 现行代码不锁 |
| H3 | 投影面迟到时没有订阅者被唤醒 | 会话清单变化后按钮仍 `…`，除非重新挂载 |
| H4 | `sessions.list` 不是响应式的 | 订阅它拿不到变化（若是，B 无解） |

结论：**H1 / H2 / H3 成立，H4 证伪**。
H4 证伪依据：DSH 自己的 `dsh-client-ui-session` 就用
`sessions.list.subscribe(() => this.publishMain())` 来驱动主视图重算
（`lib/client.js`）—— 它本来就是响应式的，我们只是没用。

## 2. 目标

- 闸门只依赖「**当下拿得到的东西**」，不依赖任何服务的注册顺序、也不依赖某次请求是否成功。
- 状态一旦确定（投影说「没选」），锁就必须落地，不管清单有没有回来。
- 会话恢复后，按钮**自己**从 `…` 变成场景名，不需要用户切会话。
- 不引入轮询、不引入超时猜测。

## 3. 方案与取舍

### A-1：用 `ctx.inject` 等 `conversation` 就绪

```js
ctx.inject(['conversation'], scope => {
  setComposerBlocks(scope.conversation?.blocks)
  return () => setComposerBlocks(undefined)
})
```

和本仓 `index.js` 里等 `connection` 是**同一个写法**（不重复造第二套等待机制）。
`setComposerBlocks` 会通知已挂载的按钮重算（服务迟到时组件已经渲染过了）。

### A-2：早退只在「状态也不知道」时生效

```js
if (store.data === undefined && sceneKnown !== true) return
```

状态已知就不用等清单 —— 锁和清单无关。

### B：订阅 DSH 自己的会话清单

```js
useEffect(() => {
  if (sessionList?.subscribe === undefined) return undefined
  return sessionList.subscribe(() => { void store.refresh() })
}, [sessionList, store.refresh])
```

会话清单变化 = 有会话被创建/恢复/移除，正是宿主「知不知道场景」发生变化的时刻。
用它当信号重拉一次清单，是**事件驱动**，不是轮询（B-5 仍然成立）。

### 为什么不做的方案

- 不在客户端加 `setTimeout` 重试 —— 拿时间猜状态，慢机器会长时间误锁或长时间不锁。
- 不把 `…` 直接当成「没选」去锁 —— 那就是 09 之前的老毛病（冷启动误报「选择场景」）。

## 4. 不做什么

- 不改 `scenePreset` 投影、不改会话日志格式、不改宿主 `/api/scene-presets` 的字段。
- 不改 `switchScene`、不改面板的读写路径。
- 不为测试在 production 代码里加 `typeof ctx.inject === 'function'` 之类兜底 ——
  测试脚手架缺能力就补脚手架（`panel-refresh.mjs` 的 ctx 桩已补 `inject`）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 服务迟到 | `[K5]` 先不给 `conversation` → 不锁；`provide` 之后 → 立刻锁 |
| 清单不返回 | `[K7]` `inventory` 永远 `undefined` + 投影说没选 → 必须锁 |
| 会话迟到恢复 | `[K6]` 会话清单变化 + 投影出现 → 按钮从「…」变「通配场景」，不重新挂载 |
| 反向验证 | 分别撤掉三处改动 → 只有对应的 `[K5]`/`[K6]`/`[K7]` 变红，其余仍绿 |
| 无回归 | `panel-refresh` / `counts-consistent` / `scene-behavior`（28 项）/ `scene-state-known`（4 项）全绿 |
