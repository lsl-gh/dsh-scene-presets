# 03-数字与开关一致（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度勾选、过程记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-10 · **作者**：lead（workbuddy-ai）

## 1. 现象

用户报告：**面板行尾的数字，和打开后能数出来的开关对不上。**

> 「我数了一下日常只有 6 个 mcp，为什么显示有 9 个？skill 我只数出来 3 个，但是还是显示 8 个，
> 还有 4 个无法开关的，加一起也跟插件显示到 9 个 mcp 8 个 skill 对不上啊」

用探针复现（`/tmp/loop-counts.mjs`，拿真实 profile 与真实技能库跑 `inventory`）：

```
=== 日常场景
  mcp 白名单: 9 → context7, scrapling, codebase-memory-mcp, github, gitee,
                   playwright, shopping, yuantoutao, anysearch
  技能白名单: 4 条模式 → pinnote-*, code-review, writing-guidelines, mermaid-skill
  Host 实际链进来的技能: 8

=== 行尾显示: 9 个 MCP · 8 个技能

[A] 行尾技能数 = Host 命中数 → PASS
[B] 勾选页显示为「开」的技能数
    精确匹配白名单（当前实现）: 3 → code-review, mermaid-skill, writing-guidelines
    按 Host 命中集（应为）: 8
    与行尾 8 一致？→ FAIL 差 5 个
[C] 行尾 MCP 数 9 = 面板可见开关 7 → FAIL 差 2 个
    白名单里 profile 没有的: playwright, yuantoutao
[D] 技能库共 136 个；折叠后首屏 10 个
    首屏里显示为「开」的: 0 → (一个都没有)
    FAIL 行尾说 8 个技能开着，首屏只看得到 0 个
```

三个独立缺陷：

| # | 缺陷 | 用户看到的现象 |
|---|---|---|
| B | 勾选页的技能开关按**精确匹配**白名单，不认 `*` 通配 | `pinnote-*` 命中的 5 个技能显示为「关」，实际是生效的。这就是他数出的 3 |
| C | 行尾 MCP 数按**白名单条数**算，不管 profile 里有没有这个服务器 | 白名单 9 条，`playwright` / `yuantoutao` 在 profile 里根本不存在，面板只显示 7 个开关 |
| D | 技能库 136 个，折叠到首屏 10 个，**已选中的散落在字母序后面** | 首屏一个「开」的都看不到，没法确认这个场景到底带了什么 |

## 2. 目标

- 行尾数字 = 打开后**真的能操作**的开关数量，逐个对得上。
- 勾选页里「开」的判定，与 Host 实际生效的技能集合**完全一致** —— 不允许出现
  「显示关、实际开」。
- 不在客户端重新实现一遍通配符匹配逻辑（那会与 Host 的 `materializeSkills` 分叉）。
- 打开一个场景，**立刻能看出它带了哪些技能**，不用翻页找。

## 3. 方案与取舍

### B：开关判定改用 Host 算好的命中集

Host 的 `materializeSkills` 已经把白名单（含 `*` 通配）解析成**真实链进来的技能名**，
并随清单一起返回（`linkedSkills`）。客户端拿它判定开关状态即可：

```js
// 「未设置」= 全开；否则以 Host 实际链进来的集合为准 ——
// 客户端不再重实现通配符逻辑，否则两边的匹配规则会分叉。
const skillOn = name => {
  if (skillSet === undefined) return true
  return scene.linkedSkills === undefined ? skillSet.has(name) : scene.linkedSkills.includes(name)
}
```

**为什么不把 Host 的 `match()` 抽成共享模块**：Host 与 Client 是两个独立的 bundle
（Client 走 `window.__ModuleLoader__`，只能 require 声明过的 external），没有共享
模块通道。而 Host 已经算出了结果，传结果比传规则更省、也不可能分叉。

### C：行尾 MCP 数改用「profile 里真实存在的」

Host 在 `inventory` 里本来就枚举了 `mcpManager.list()`，顺手把白名单与它求交集：

```js
linkedServers: scene.mcp === undefined
  ? undefined
  : scene.mcp.filter(name => available.has(name)),
```

行尾据此显示。`linkedServers` 与 `linkedSkills` 命名对称，客户端只做显示。

**为什么不直接把幽灵条目从场景文件里删掉**：那是用户的数据，插件不该悄悄改写；
但可以在勾选页把「白名单里有、profile 里没有」的名字标出来（见 §4 不做什么，
本轮先只保证数字不撒谎）。

### D：已选中的排前面

在勾选页里，把当前生效的技能排到列表前面（其余保持原有字母序），折叠与搜索逻辑
一律不动。这样首屏必然包含已选项，「展开其余 N 项」仍然只影响未选的那批。

**为什么不是「默认全部展开」**：136 个技能全展开会把面板变成一个无底洞，与上一轮
刚定的限高 + 滚动冲突。

**为什么不是「分成已选/未选两组」**：会新增分组标题、改变视觉层级，属于界面改版，
超出「修数字对不上」的范围。

## 4. 不做什么

- 不改场景文件内容（不删幽灵条目，那是用户数据）。
- 不改折叠阈值（`LIST_PREVIEW_COUNT`）与搜索行为。
- 不改面板布局、高度、滚动。
- 不给 MCP 白名单加通配符支持（Host 的 `recompute` 也是精确匹配，两边一致，
  不是缺陷）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| B：开关与 Host 一致 | `loop-counts.mjs` 的 `[B]` 从 `FAIL 差 5 个` 变 `PASS`（显示为开的数量 = 8） |
| C：行尾数 = 可见开关数 | `[C]` 从 `FAIL 差 2 个` 变 `PASS`（9 → 7） |
| D：首屏能看到已选项 | `[D]` 首屏里显示为「开」的数量 > 0，且等于 `min(已选数, 首屏容量)` |
| 不重复实现 | `client.js` 里不出现 `endsWith('*')` 之类的通配符判断 |
| 无回归 | `node test/panel-refresh.mjs` 仍 PASS；三文件 `node --check` 全过；插件重载 `applied` |
