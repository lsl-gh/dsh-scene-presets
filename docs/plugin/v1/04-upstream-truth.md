# 04-清单以上游为准（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度勾选、过程记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-10 · **作者**：lead（workbuddy-ai）

## 1. 现象

上一轮（`03-counts-consistent.md`）修的是**一级页行尾数字**。用户刷新后确认一级页对了，
但打开「日常」的勾选页，同一件事出现了第二个数：

> 「一级页面改过来了，但是二级页面计数还是有问题。已经在上游删除或者关闭的，插件不应该
> 再读取到，真实可控制的 mcp 和技能应该以上游为准，daily.yaml 应该以上游为准，而不是
> 硬编码在 daily.yaml 里面，把 yuantoutao 清理干净，playwright 也是」

截图对照：

| 位置 | 显示 |
|---|---|
| 一级页「日常」行尾 | `6 个 MCP · 8 个技能` |
| 二级页分组标题 | `MCP 服务器（9 / 18）` |
| 二级页里真的亮着的开关 | 6 个 |

用 `scene_presets` 工具取 Host 的实时清单（独立真相源）交叉核对：

```
daily.mcp          = 9 条：context7, scrapling, codebase-memory-mcp, github,
                           gitee, playwright, shopping, yuantoutao, anysearch
daily.linkedServers= 6 条：context7, scrapling, codebase-memory-mcp, github,
                           gitee, anysearch
availableServers   = 18 条，其中没有 playwright、没有 yuantoutao
```

三个缺陷：

| # | 缺陷 | 根因 |
|---|---|---|
| E | 二级页标题拿**白名单原文长度**（9）当「已选」 | `text` 用 `mcpSet.size`，而**同一个** `GroupTitle` 的 `selected` 用的是 `servers.filter(mcpOn).length`（6）—— 一个组件里两个数，各算各的 |
| F | 幽灵条目**永远清不掉** | `toggleMcp` / `setAllMcp` 以 `scene.mcp` 原文为基准，关掉一个只从原文里减一个，`playwright` / `yuantoutao` 原样留在文件里，下一轮又变成 9 |
| G | 场景文件承载了上游已经不存在的名字 | `daily.yaml` 写死 9 条、`miniapp.yaml` 写死 11 条；profile 变了，文件不会跟着变 |

## 2. 目标

- 同一件事只有一个数：**一级页行尾 = 二级页标题 = 真的亮着的开关数**，三者必须相等。
- 「上游不存在的名字」不参与计数、不出现开关、不参与写回。
- 场景文件里不留上游已经不存在的残留：第一次勾选就按上游对账写回。
- 计数表达式只写一次 —— 同一个数在 `text` 和 `selected` 里各算一遍，就是缺陷 E 的来源。

## 3. 方案与取舍

### E：标题与全选状态共用一个数

`GroupTitle` 同时收 `text`（给人看）与 `selected`/`total`（判「全选 / 取消全选」）。
现在前者读白名单长度、后者读真实开关数，于是同一个组件内部自相矛盾。
把「已选几个」算成一个变量，`text` 与 `selected` 都读它：

```js
const mcpPicked = servers.filter(server => mcpOn(server.name)).length
```

技能侧同理。**不是把两个表达式改成一样，而是只留一个表达式。**

### F：MCP 开关判定改用 `linkedServers`

与一级页同源，也与技能侧用 `linkedSkills` 判定对称 —— Host 已经算好了交集，
客户端只负责显示，不重算。

### G：写回按上游对账

`toggleMcp` / `setAllMcp` 的基准从 `scene.mcp` 原文换成 `scene.linkedServers`：

```js
const base = scene.mcp === undefined || scene.mcp === null
  ? (data?.servers ?? []).map(server => server.name)   // 未设置 = 全部
  : (scene.linkedServers ?? scene.mcp)                  // 已设置 = 上游真实存在的那些
```

效果：用户点任何一次开关，写回的文件里就只剩上游存在的名字，幽灵条目自然消失。

**取舍：上游「暂时」看不到的服务器会被一起清掉。** 这是本轮实测到的事实——
`mcpManager.list()` 是 DSH **启动时**的快照，profile 改完不重启不反映：

```
profile 磁盘文件（10:21:30 修改）里 shopping 在
DSH 进程（10:21:07 启动）的 availableServers 里没有 shopping
```

结论：仍然以上游为准（用户明确要求），代价是**改完 profile 要重启 DSH 才生效**，
写进 README 与 BOUNDARY。`shopping` 本轮**不删**——它在 profile 里真实存在，
只是运行时还没加载；等重启后它会自己回来。

### 场景文件清理

`daily.yaml` 删 `playwright` / `yuantoutao`，`miniapp.yaml` 删 `playwright`。
上一轮把「不删幽灵条目」写进了 §4，理由是「那是用户数据」。本轮用户明确授权
（「把 yuantoutao 清理干净，playwright 也是」），口径变更登记进 `BOUNDARY.md`。

## 4. 不做什么

- **不改白名单语义**。仍是「允许这些」；不改成排除式（`exclude:`）。排除式是另一种
  产品决策——它会让上游新增的服务器自动进入场景，需要单独拍板，本轮不顺手改。
- **不给技能加 `!name` 排除语法**。本轮发现一个相邻缺陷：`pinnote-*` 这类通配命中的
  技能，开关显示「开」，点一下会把名字**追加**进白名单（`base.includes(name)` 为假），
  结果仍然命中通配，开关关不掉。修它需要给文件格式加排除语法，另开需求文档。
- 不动折叠阈值、搜索、布局、滚动。
- 不改 Host 的 `denyFor` 语义（幽灵名字本来就没有对应工具，deny 与否无差别）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| E：二级页标题 = 一级页 = 开关数 | 反馈循环 `[E]` 从 `FAIL` 变 `PASS`，且三个数逐个打印相等 |
| F：写回按上游对账 | 反馈循环 `[F]`：把带幽灵条目的 `scene.mcp` 喂给 `toggleMcp`，写回的数组里不含幽灵名字 |
| G：场景文件已清理 | `grep -n "playwright\|yuantoutao" ~/.dsh/scene-presets/*.yaml` 无输出 |
| 不重复实现 | `client.js` 的二级页里，「已选几个」只算一次；`grep -c "mcpSet.size" client.js` 为 0 |
| 无回归 | `node test/panel-refresh.mjs` 仍 PASS；三文件 `node --check` 全过；插件重载 `applied` |
