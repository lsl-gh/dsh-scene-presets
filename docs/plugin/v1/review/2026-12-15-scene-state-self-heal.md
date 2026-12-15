# 评审记录：场景状态自愈（需求 10）

- **日期**：2026-12-15 · **评审人**：lead（自评 + 反向验证 + 空断自查）
- **对应需求**：`10-scene-state-self-heal.md`
- **对应计划**：`plan.md` P10
- **对应提交**：见本次 commit（`fix：场景状态按需登记，新会话恢复锁输入框`）

## 1. 结论

✅ 通过。四条断言全绿；反向验证有判别力；**本轮自查抓到并撤掉了一处空断**；`cua-driver` 归因为环境配置而非插件缺陷。

## 2. 证据

### 2.1 红（修复前）

```
[K1] FAIL 会话活着·投影未 fold → currentScene=null known=false
```

与用户报障「三个点且不会自动恢复」「新建会话不拦截」同源。

### 2.2 绿（修复后）

```
PASS 会话活着·投影未 fold → currentScene=null known=true
PASS 会话活着·日志有场景 → currentScene="wild" known=true
PASS 会话未恢复 → currentScene=null known=false
PASS 按需登记 → 第一次=true 第二次=true
PASS 全部通过
```

其余三条：

```
node test/panel-refresh.mjs                    → PASS 重开面板会重新拉清单
test/counts-consistent.mjs                     → PASS 两级页面的数字与开关全部一致
test/scene-behavior.mjs                        → PASS（共 25 项）
```

### 2.3 反向验证

只撤掉「按需登记」这一处：

```
FAIL 会话活着·投影未 fold → currentScene=null known=false
PASS 会话活着·日志有场景 → currentScene="wild" known=true
PASS 会话未恢复 → currentScene=null known=false
FAIL 按需登记 → 第一次=false 第二次=false
FAIL 2 项
```

红的恰好是 `[K1]/[K4]`（按需登记覆盖的两条），`[K2]/[K3]` 不受影响 —— 有判别力。

### 2.4 空断自查（本轮最重要的发现）

第一版同时改了 `loggedSceneState`（「agent 活着即 known=true」）。撤掉它后测试**仍然全绿**：

```
PASS 会话活着·投影未 fold → currentScene=null known=true
```

原因：`inventory()` 的按需登记先执行，`sessions` 有了条目，`loggedSceneState` 那段永远走不到。
**这就是 `pinnote-debug-discipline` 的「失效一：空断」** —— 已按精准修改原则回退，
只保留真正起作用的一处改动。

### 2.5 期望值写死的自查

`test/harness.mjs` 的假投影原来写的是 `stateOf: () => loggedScene ?? null`，
把 `undefined` 折叠成 `null` —— 这恰好把真实缺陷（`stateOf` 未 fold 返回 `undefined`）
掩盖成「已知」，是典型的**期望值写死**。已改成 `() => loggedScene`，让假投影与
`dsh-session-projection` 的真实语义一致。改完后 `[K1]` 才真正变红。

### 2.6 `cua-driver`

```
profile（cordis.patch.yml）20 条
hub   （mcp-hub/config.json） 20 个
hub 有而 profile 没有：cua-driver、shopping
```

`mcpManager.list()` 读 `config.servers.get()` 实时引用（`dsh-mcp-manager:222-233`），
插件侧无缓存问题 —— 我 12-12 worklog 里「启动时快照」的旧结论**已更正**。

已在 profile 补 `mcp-server-cua-driver`：备份 md5 一致、`parseEntryYaml` 解析通过、
文件 19713 → 20055 字节。**需要重启 DSH 生效。**

## 3. 遗留

- 真实 UI 验证需重启 DSH（会关闭当前会话），留给用户。
- `shopping` 同样只在 hub、不在 profile —— 按需要再补，本次不动（用户没提，避免顺手改无关配置）。
- npm 发布仍受 72 小时安全冻结阻塞（P8 追加），与本需求无关。
