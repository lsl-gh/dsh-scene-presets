# 05-技能排除语法（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-12 · **作者**：lead

## 1. 现象

用户：「通配命中的技能，开关点不动肯定得修啊。」

复现路径（`daily` 场景，`skills: [pinnote-*, …]`）：

1. 打开「日常」勾选页 → `pinnote-prototype` 的开关显示**开**（Host 的 `pinnote-*` 命中了它）
2. 点一下 → 期望关掉 → 实际**毫无变化**，开关还是开

根因在 `toggleSkill` 的写回基准：

```js
const base = scene.skills ?? []
const next = base.includes(name) ? base.filter(e => e !== name) : [...base, name]
```

`pinnote-prototype` 在生效，但它**不在** `base` 里（命中的是模式 `pinnote-*`），
所以 `base.includes(name)` 为假 → 走 `append` 分支 → 把 `pinnote-prototype`
追加进白名单 → 仍然命中 `pinnote-*` → 开关依旧开。

**这不是显示问题，是语义缺口**：允许式白名单能「用模式一次开一片」，
却没有「把其中某一个关掉」的表达方式。`unset = 全部` 时同理：
用户想把 136 个技能里的某一个关掉，也无处可写。

## 2. 目标

- 任何在面板上显示为「开」的技能，都能被关掉；关掉之后再打开，回到原状。
- 关掉一个由模式命中的技能，**不能**削弱同一模式下其他技能。
- 不新增文件格式之外的概念；`skills:` 仍然是一个字符串列表。

## 3. 方案与取舍

### 格式：在同一个 `skills:` 列表里用 `!` 前缀表示排除

```yaml
skills:
  - pinnote-*
  - "!pinnote-prototype"   # 命中 pinnote-* 但排除它
```

语义（Host 的 `makeSkillMatcher` 一处定义，客户端不重实现）：

| positives | negatives | 结果 |
|---|---|---|
| 有 | 无 | 命中任一 positive |
| 有 | 有 | 命中任一 positive **且**不命中任何 negative |
| 无 | 有 | **全部技能减去 negative**（等价于「未设置」+ 少量排除） |
| 无 | 无 | 一个都不要（`skills: []` 的原义，保持不变） |

- **为什么不用 `exclude:` 顶层键**：会多一个键、多一套校验与文档，而 `!` 在同一个
  列表里就把「哪些要、哪些不要」放在一处，读文件的人一眼能对上。
- **为什么空 positives + 有 negatives = 全部**：否则「未设置（=全部）时想关掉一个」
  就得先把 136 个名字全枚举出来，那正是用户反对的「硬编码」。
- YAML 里 `!` 开头会被当成标签，`scene-file.js` 的 `scalar()` 已经会加引号
  （`!/^[-?:,[\]{}#&*!|>'"%@`]/` 这条规则），不需要改写入器。

### 写回：client 只需要三条规则

`skillOn(name)` 仍然只读 Host 算好的 `linkedSkills`（**不重实现通配符**）。
写回时按「当前这个技能是开还是关」决定动哪一边，而不是按「名字在不在数组里」：

```js
// 关：已精确列出 → 删掉那一条；否则（模式命中 / 未设置=全部）→ 追加 !name
// 开：先删掉 !name；若仍不在白名单里（原本就没命中任何模式）→ 追加 name
```

批量开关沿用同一组规则逐个处理 —— 不再有「`base.includes` 决定分支」这种
不看实际生效状态的判断。

## 4. 不做什么

- 不改 `mcp:` 的语义（MCP 名是精确名，没有通配，不存在这个问题）。
- 不引入正则、不支持中间 `*`、不支持 `!` 以外的操作符 —— 保持「尾部 `*` + `!` 前缀」两个概念。
- 不给技能排序、分组、打标签。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 关掉模式命中的技能 | 反馈循环 `[N1]`：`pinnote-*` 场景里关掉 `pinnote-prototype` → 落盘出现 `!pinnote-prototype`，重载后 `linkedSkills` 不含它 → PASS |
| 不误伤同族 | `[N2]`：同一轮 `linkedSkills` 里其余 `pinnote-*` 一个不少 → PASS |
| 关掉再打开回到原状 | `[N3]`：再点一次 → 数组里没有 `!pinnote-prototype`，`linkedSkills` 重新含它 → PASS |
| 未设置=全部时也能关单个 | `[N4]`：`skills` 未设置的场景关掉一个 → 落盘是 `["!那个名字"]`，`linkedSkills` = 全部减一 → PASS |
| 不重复实现 | `client.js` 里不出现 `endsWith('*')`；通配只在 `index.js` 的 `makeSkillMatcher` 一处 → PASS |
| 无回归 | `test/counts-consistent.mjs`、`test/panel-refresh.mjs` 仍 PASS；插件重载 `applied` |
