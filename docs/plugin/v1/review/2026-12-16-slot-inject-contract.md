# 评审记录：槽位注入契约与 sessions 依赖（需求 12）

- **日期**：2026-12-16 · **评审人**：lead（自评 + 反向验证 + 真实 UI 验证）
- **对应需求**：`12-slot-inject-contract.md`
- **对应计划**：`plan.md` P12
- **对应提交**：见本次 commit（`fix：槽位 inject 直接返回 props，补 sessions 依赖`）

## 1. 结论

✅ 通过。真实 UI 复现「旧会话按钮停在 `…`」后，定位到三条同源缺陷并逐条有断言盯住；
四条反馈循环全绿，真实界面在插件重载后验证通过。

## 2. 证据

### 2.1 修复前（红）

把 `test/harness.mjs` 的 `mountFor` 改成 DSH 0.3.0 的真实槽位契约
（`inject` 返回值直接展开为组件 props）后：

```
[G2]  FAIL — 按钮文字「选择场景」
[G3b] FAIL — {"reason":"请先选择场景预设…"}
[K6]  FAIL — 恢复前「…」恢复后「…」
[K7]  FAIL — null
FAIL 4 项（共 28 项）
```

再补 `[K9]`（绑定存在但投影快照 `undefined` + HTTP `currentSceneKnown:false`）：

```
[K9] FAIL — 按钮文字「选择场景」 锁={"reason":"请先选择场景预设…"}
```

### 2.2 修复后（绿）

```
panel-refresh      → PASS 重开面板会重新拉清单
counts-consistent  → PASS 两级页面的数字与开关全部一致
scene-behavior     → PASS（共 30 项）[K8] PASS ["slots","sessions"]，[K9] PASS
scene-state-known  → PASS 全部通过（4 项）
```

### 2.3 反向验证

| 撤掉的改动 | 结果 | 结论 |
|---|---|---|
| 槽位 `inject` 改回 `{ props: { ... } }` | `scene-behavior` 恰好 G2 / G3b / K6 / K7 变红，其余 26 项仍绿 | 断言打在 prop 送达路径上，有判别力 |
| 投影 `known` 退回「面存在即已知」 | `[K9]` 单独变红（显示「选择场景」并锁） | 三态判定确实由快照值驱动 |

### 2.4 真实 UI 验证

插件重载（`plugin_manager set_plugin` → `applied`，warnings `[]`）后：

| 会话 | 场景缓存 | 按钮显示 |
|---|---|---|
| Pinnote 重构推进与验收（旧会话） | `miniapp` | 小程序开发（直接显示，不切会话） |
| 修复插件面板UI并导入MCP技能配置（旧会话） | `daily` | 日常 |
| Reply with exactly PONG（无场景） | 无记录 | 选择场景 + 输入框锁定（占位「请先选择场景预设…」） |

## 3. 根因说明

DSH 0.3.0 的槽位渲染器（`dsh-client-ui-renderer/scoped-slots.tsx`）：
`runInject` 调 `inject(sessionId)` 后交给 `bindInjectSources`，除 `hooks` / `keyedHooks` 外
返回对象直接展开为组件 props。插件旧返回 `{ props: { sceneState, sessionList } }`，
组件只收到名为 `props` 的对象，两个业务 prop 永远是 `undefined` —— 投影读取与
`sessions.list` 订阅双双失效，只剩 HTTP `currentSceneKnown` 兜底；旧会话第一次请求在宿主
登记/Agent 就绪前返回 `false`，之后没有刷新通道，于是永远 `…`。重挂载后 HTTP 再拉一次才显示名字。

## 4. 遗留

- 无。测试脚手架已按真实契约对齐，后续同类「prop 没送到」缺陷会在单元测试里直接变红。
- 本次未改宿主 `index.js`、未改场景文件与投影格式。
