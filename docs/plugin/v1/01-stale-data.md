# 01-面板数据不随上游变化刷新（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度勾选、过程记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-10 · **作者**：lead（workbuddy-ai）

## 1. 现象

用户报告：**场景预设面板的数据不随上游变化更新**。具体三种可复现场景：

1. 面板关掉再打开，MCP 服务器 / 技能列表与关闭前完全一致 —— 哪怕这期间
   profile 里的 `mcp-server-*` 行已经增删。
2. 在插件页禁用或移除一个提供技能的插件，回到对话再开面板，「由插件提供的
   技能」那一组仍然列着已经消失的技能。
3. 上游（`mcp-hub` 上的某个服务器）被移除后，面板里的 MCP 清单不变。

已用探针复现（`/tmp/loop-stale.mjs`，最小钩子运行时渲染真实组件）：

```
首次挂载请求数: 1
开关三次后总请求数: 1      ← 三次开合没有产生任何一次新请求
FAIL 重开面板不重新拉清单
```

同时用另一个探针确认 **Host 侧没有缓存**（`/tmp/loop-host-fresh.mjs`）：

```
删之前: context7, deveco
删之后: deveco
PASS Host 清单随上游实时变化
```

也就是说：数据源是活的，问题在于**界面从来不去重新取**。

## 2. 目标

- 面板每次打开都反映当下的上游状态：MCP 服务器集合、技能库、插件提供的技能。
- 面板开着的时候切走（去插件页改配置）再回来，数据同样要跟上。
- 不得引入轮询、定时器或写死的刷新间隔。
- 不得为「刷新」这件事新写一套机制 —— 复用已有的 `refresh` 与 HTTP 清单接口。

## 3. 方案与取舍

**根因**：`useInventory(sessionId)` 挂在**常驻**的触发按钮上（`ScenePresetButton`），
内部只有两处会发请求：

- `useEffect(() => { void refresh() }, [refresh])` —— 依赖只有 `sessionId`，
  等于「按钮挂载时拉一次」；
- `mutate(action, body)` —— 写操作之后。

面板开合不在这两处里，所以关掉再开不会重拉。按钮是常驻的，也就永远不会重挂载。

**方案**：把「面板打开」这个显式事件接进刷新，而不是让它靠副作用偶然发生。

```js
// 面板每次打开都重新拉一次清单。
useEffect(() => {
  if (open) void store.refresh()
}, [open, store.refresh])

// 面板开着的时候切走再回来，也要重拉。
useEffect(() => {
  if (!open) return undefined
  const onVisible = () => {
    if (document.visibilityState === 'visible') void store.refresh()
  }
  document.addEventListener('visibilitychange', onVisible)
  return () => document.removeEventListener('visibilitychange', onVisible)
}, [open, store.refresh])
```

`useInventory` 把已有的 `refresh` 一并返回，两处刷新用的是同一个函数。

**为什么不用别的办法**：

| 备选 | 不选的理由 |
|---|---|
| 定时轮询 | 引入写死的间隔，空闲时也发请求；与「禁止硬编码」冲突 |
| 让 `ScenePanel` 自己拉数据 | 与常驻按钮各持一份清单，两份会不一致；重复既有实现 |
| 监听 Host 的 `tools/change` 推到客户端 | 客户端没有对应的推送通道，需要新造一条总线，成本远大于收益 |
| 每次渲染都拉 | 无限请求 |

**为什么 `store.refresh` 放进依赖是安全的**：它是 `useCallback(..., [sessionId])`，
引用在 `sessionId` 不变时保持稳定，不会让 effect 自激。

## 4. 不做什么

- 不改 Host 侧 `inventory` —— 已用探针证明它每次读实时状态，没有缓存。
- 不加推送通道、不加 WebSocket、不做增量 diff。
- 不动面板的布局、定位、高度、滚动。
- 不重构 `useInventory` 的其余职责（写操作、错误态）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 重开面板会重拉 | `/tmp/loop-stale.mjs` 输出 `PASS 重开面板会重新拉清单`（修复前为 `FAIL`，请求数 1） |
| Host 清单实时 | `/tmp/loop-host-fresh.mjs` 输出 `PASS Host 清单随上游实时变化` |
| 无硬编码间隔 | 代码里不出现 `setInterval` / 毫秒常量 |
| 无回归 | `node --check` 三个文件全过；插件重载 `application: applied` 且无 warning |
