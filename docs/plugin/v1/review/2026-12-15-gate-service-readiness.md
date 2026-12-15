# 评审记录：闸门不依赖服务/数据的到达时序（需求 11）

- **日期**：2026-12-15 · **评审人**：lead（自评 + 三处反向验证）
- **对应需求**：`11-gate-service-readiness.md`
- **对应计划**：`plan.md` P11
- **对应提交**：见本次 commit（`fix：闸门等 conversation 就绪，并订阅会话清单自愈`）

## 1. 结论

✅ 通过。三条独立根因各有一条断言盯住，三处改动分别撤回时**只有对应断言变红**；
四条反馈循环全绿。**这一轮推翻了自己上一轮（P10）的结论**：P10 只改宿主，没查客户端时序。

## 2. 证据

### 2.1 绿

```
[K5] PASS — 服务到位前=null 到位后={"reason":"请先选择场景预设…"}
[K6] PASS — 恢复前「…」恢复后「通配场景」
[K7] PASS — {"reason":"请先选择场景预设…"}
PASS（共 28 项）
```

```
node test/panel-refresh.mjs                                 → PASS 重开面板会重新拉清单
test/counts-consistent.mjs                                  → PASS 两级页面的数字与开关全部一致
test/scene-state-known.mjs                                  → PASS 全部通过（4 项）
```

### 2.2 反向验证（三处，逐个撤回）

| 撤掉的改动 | 结果 | 结论 |
|---|---|---|
| `ctx.inject` → 改回一次性 `get('conversation')` | `[K5] FAIL — 服务到位前=null 到位后=null`，其余绿 | A-1 是唯一让闸门在服务迟到时生效的原因 |
| 订阅 `sessions.list` → 改回空实现 | `[K6] FAIL — 恢复前「…」恢复后「…」`，其余绿 | B 是唯一让按钮自愈的原因 |
| 早退 → 改回 `store.data === undefined` | `[K7] FAIL — null`，其余绿 | A-2 是唯一让「清单不返回也照锁」成立的原因 |

### 2.3 本轮暴露的一个测试脚手架缺陷

改完 `ctx.inject` 后 `panel-refresh` 报 `TypeError: ctx.inject is not a function` ——
它的 ctx 桩只有 `slots`。**处理方式是补桩，不是在 production 代码里加 `typeof` 兜底**：
兜底会让「服务迟到」这条真实路径在测试里永远走不到（等于自造空断）。

## 3. 与上一轮（P10）的关系

P10 修的是「宿主不知道会话状态」（`sessions` 未登记、`stateOf` 未 fold），
那部分仍然有效（`scene-state-known` 4 项仍绿）。P11 修的是**客户端拿不到/不更新**
那半截。两轮加起来才闭环：

```
宿主:  会话活着 → 登记 → currentSceneKnown=true
客户端: conversation 就绪 → 有地方写锁
        会话清单变化 → 重拉 → 值到得了按钮
```

## 4. 遗留

- 真实 UI 验证仍需重启 DSH 后由用户确认（三处都是客户端改动，必须真实渲染才看得见）。
- P10 里提到的 `shopping` 仍只在 mcp-hub、不在 profile，本次不动。
- npm 发布仍受 72 小时安全冻结阻塞（P8 追加），与本需求无关。
