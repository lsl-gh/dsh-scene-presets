# 评审记录：场景状态「未知」≠「没选」（需求 09）

- **日期**：2026-12-12 · **评审人**：lead（自评 + 反向验证）
- **对应需求**：`09-scene-state-unknown.md`
- **对应计划**：`plan.md` P9
- **对应提交**：见本次 commit（`feat：场景状态三态化，冷启动不再误报「选择场景」`）

## 1. 结论

✅ 通过。红循环 → 修 → 绿 → 反向验证，四步都有产物；无回归；插件重载 `applied`、无 warning。

## 2. 证据

### 2.1 红（修复前，与用户报障逐字对应）

```
[G7a] FAIL — 按钮文字「选择场景」
[G7b] FAIL — {"reason":"请先选择场景预设：这个会话用哪些 MCP 与技能，定下来再发消息"}
FAIL 2 项（共 25 项）
```

### 2.2 绿（修复后）

```
[G1] PASS  [G2] PASS  [G3a] PASS  [G3b] PASS
[G4a] PASS [G4b] PASS [G4c] PASS  [G4d] PASS
[G5a] PASS [G5b] PASS [G7a] PASS  [G7b] PASS
[G6a] PASS [G6b] PASS [G6c] PASS
PASS（共 25 项）
```

宿主三态（走真实 GET `/api/scene-presets`）：

```
PASS 冷启动        → currentScene=null   known=false
PASS 已恢复·没选   → currentScene=null   known=true
PASS 已恢复·选了   → currentScene="wild" known=true
```

其余两条反馈循环：

```
node test/panel-refresh.mjs                                 → PASS 重开面板会重新拉清单
test/counts-consistent.mjs                                  → PASS 两级页面的数字与开关全部一致
```

### 2.3 反向验证（证明断言打在根因上，且有判别力）

把客户端三态判定退回 `fromScene ?? fromHttp ?? null`：

```
[G4c] PASS — 之前锁着=true 现在=null      ← 保持绿（不是被这条断言抓的）
[G7a] FAIL — 按钮文字「选择场景」
[G7b] FAIL — {"reason":"请先选择场景预设…"}
FAIL 2 项（共 25 项）
```

只有 `[G7*]` 变红 → 断言精确指向「未知被当成没选」这一个原因，不误伤 07 的
「先到先得」（`[G4c]`）。

### 2.4 插件重载

```
plugin_manager set_plugin include:scene-presets →
{"stage":"enable","application":"applied","warnings":[]}
```

## 3. 评审时被自己抓住的一处（记录在案）

第一版修法把取值改成「投影已知就用投影」，结果 `[G4c]/[G4d]` 变红 —— 刚切完场景那一瞬
投影还是旧值 `null`，必须让 HTTP 顶上。已改回「投影优先、HTTP 兜底、先到先得」，
只把「两个都不知道」这一档新增出来。

**教训**：修「未知 vs 没有」时，很容易顺手把「先到先得」的优先级也改掉；
这条优先级是 07 专门修过的，改它等于回滚上一轮结论。

## 4. 遗留

- 无功能遗留。
- 观察项：未知期间按钮显示 `…`。若用户觉得这个占位不明显，可换成灰色骨架，
  但会引入动画，本版不做。
- npm 发布仍受 72 小时安全冻结阻塞（见 worklog 的 P8 追加），与本需求无关。
