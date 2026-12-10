# review — 清单以上游为准（2026-12-10）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容。
> 纪律：评审只放 review/ 目录，禁止散落；结论回灌必须走「需求文档 → plan 条目 → 执行」，禁止从评审直接改码。

- **评审人**: lead（workbuddy-ai，机器 cachyos-x8664）
- **日期**: 2026-12-10
- **对象**: P4 修复（`04-upstream-truth.md` → `plan.md` P4）
- **结论**: 通过（有一项相邻缺陷**未修**，已单列，需用户拍板）

## 1. 评审范围与方法

- 独立真相源：`scene_presets { action: "list" }` 取 Host 实时清单，不拿探针自己算的数当期望值。
- 复现：扩展 `test/counts-consistent.mjs`，注入一个上游不存在的名字后重新渲染真实 `client.js`。
- 反向验证：修复前先跑一遍，确认断言能变红且红的正是用户截图里的那两个数。
- 回归：`node test/panel-refresh.mjs`、三文件 `node --check`、插件重载 warning。

## 2. 结论与证据

| 结论 | 证据 |
|---|---|
| 缺陷可复现，且与用户截图同形 | 修复前：`一级页行尾: 7 个 MCP` / `二级页标题: MCP 服务器（10 / 19）` / `亮着的 MCP 开关: 7 个` → `[E1] FAIL`、`[E2] FAIL`。用户截图是 `6` 与 `9 / 18`，分岔形态一致（差 = 白名单里上游不存在的条数） |
| 根因是「一个组件里两个数」，不是两个组件不同步 | `SceneOptions` 的 `GroupTitle`：`text` 读 `mcpSet.size`（白名单原文），`selected` 读 `servers.filter(mcpOn).length`（真实开关数）。同一处渲染，两个来源 |
| 修法没有重复实现 | 「已选几个」只留一个表达式 `mcpPicked` / `skillPicked`，`text` 与 `selected` 同读；`grep -c "mcpSet.size" client.js` = 0 |
| 开关判定与一级页同源 | `mcpOn` 改用 `scene.linkedServers`，与技能侧 `linkedSkills` 对称；客户端不重实现交集 |
| 写回按上游对账 | 修复后 `[F]` 写回数组 `["context7","scrapling","github","gitee","shopping","anysearch"]` —— `playwright` / `yuantoutao` / 注入的幽灵全部消失，`shopping`（profile 里真实存在）保留 |
| 场景文件已清理 | `grep -n "playwright\|yuantoutao" ~/.dsh/scene-presets/*.yaml` → 无输出；`grep` 同款检查 `README.md` / `docs/DETAIL.md` 亦无输出 |
| 测试不是空断 | 幽灵名字由测试**注入**，不依赖用户 yaml 里恰好有没有残留 —— 清完文件后依赖真实文件的断言会永远绿 |
| 无回归 | `node test/panel-refresh.mjs` → `PASS 重开面板会重新拉清单`；`node --check` 三文件全过；`plugin_manager set_plugin` → `application: applied`、`warnings: []` |

修复后完整输出：

```
[B] 技能：行尾 8，显示为开 8 → PASS
[C] MCP：行尾 7，显示为开 7 → PASS
[D] 技能首屏 10 条里，开着的 8 个（应为 8）→ PASS
[E1] 一级页 7 == 二级页标题 7 → PASS
[E2] 二级页标题 7 == 亮着的开关 7 → PASS
[E3] 上游不存在的名字没有开关 → PASS
[F] 写回的 mcp 数组：["context7","scrapling","github","gitee","shopping","anysearch"]
    不含幽灵 → PASS
PASS 两级页面的数字与开关全部一致
```

## 3. 遗留（未修，需拍板）

| 项 | 说明 | 为什么本轮不修 |
|---|---|---|
| 通配命中的技能**关不掉** | `pinnote-*` 命中的技能开关显示「开」，点一下走 `toggleSkill`：`base.includes('pinnote-debug-discipline')` 为假 → 名字被**追加**进白名单，仍然命中通配，开关还是开。用户点不动 | 修它要给场景文件加排除语法（`!name`），是格式扩展，需要单独立项；本轮只保证「数字不撒谎」 |
| `shopping` 当前不可见 | profile 里有、`mcpManager.list()` 里没有（DSH 启动早于 profile 修改）。此刻在「日常」里点任何开关，`shopping` 会被按上游对账写掉 | 这是「以上游为准」的既定代价，已登记 B-9 并写进 `DETAIL.md`。建议先重启 DSH 再操作 |
| 白名单仍是允许式 | 上游**新增**的服务器不会自动进入任何场景，要手动勾 | 排除式（`exclude:`）是另一种产品决策，会让上游新增自动进场景，需单独拍板 |

## 4. 回灌

- 相邻缺陷「通配技能关不掉」→ 下一份需求文档（`05-skill-negation.md`），不直接改码。
- 口径变更（场景文件里的幽灵条目可以删）→ 已登记 `BOUNDARY.md` B-8。
- 上游快照语义 → 已登记 `BOUNDARY.md` B-9。
