# review — 面板数据刷新 + 开源（2026-12-10）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容。
> 纪律：评审只放 review/ 目录，禁止散落；结论回灌必须走「需求文档 → plan 条目 → 执行」，禁止从评审直接改码。

- **评审人**: lead（workbuddy-ai，机器 cachyos-x8664）
- **日期**: 2026-12-10
- **对象**: 提交 `3a23bc8`（P0 修复 + P1 开源），远程 `lsl-gh/dsh-scene-presets@main`
- **结论**: 通过

## 1. 评审范围与方法

- 读 `client.js` 的 `useInventory` / `ScenePresetButton` 全量改动 diff。
- 重跑两条反馈循环（含对**克隆副本**重跑，验证仓库里的代码而不是工作区里的）。
- 复核 Host 侧 `inventory` 是否缓存 —— 用可变 `mcpManager` 探针实测。
- 全仓扫描凭据与本机绝对路径。
- 从远程 clone 到临时目录，`node --check` 三个 JS 文件。

## 2. 结论与证据

| 结论 | 证据 |
|---|---|
| 缺陷可复现，且是客户端问题 | 修复前 `loop-stale.mjs`：`首次挂载请求数: 1` / `开关三次后总请求数: 1` → `FAIL` |
| 修复后行为正确 | 修复后：`开关三次后总请求数: 3` → `PASS 重开面板会重新拉清单` |
| Host 无缓存，不需要动 | `loop-host-fresh.mjs`：`删之前: context7, deveco` / `删之后: deveco` → `PASS` |
| 没有引入轮询 | `grep -n "setInterval" client.js` 无输出；无毫秒常量 |
| 没有重复既有实现 | 两处刷新都调用 `useInventory` 已有的 `refresh`；没有新写请求层 |
| 无回归 | `node --check` 三文件全过；插件重载 `application: applied`，`warnings: []` |
| 仓库公开且内容完整 | `GET /repos/lsl-gh/dsh-scene-presets` → `private: false`，`default_branch: main`；根目录 11 项（含 `cordis.patch.yml`、`locale/`、`docs/`） |
| 无凭据泄漏 | `grep -rIlE 'github_pat_|ghp_|GITEE_ACCESS_TOKEN|29AuDN_|GC_TOKEN'` → 0 命中 |
| 无本机路径硬编码 | `grep -rIl "/home/lsl" --include='*.js' --include='*.json' --include='*.yml'` → 0 命中 |
| 别人拿到能跑 | 远程 clone 到 `/tmp/verify-clone` 后 `node --check` 全过，`loop-stale.mjs` 指向克隆副本仍 `PASS` |

**顺带修正的文档偏差**：需求文档 `02-open-source.md` 初稿把插件目录里的
`cordis.patch.yml` 误判为「历史遗留副本、不进仓库」。实际它是 bundle 补丁
（`package.json` 的 `dsh.bundle.patch` 指向它），必须入库。已改 §3 与 §5，并补一句
区分它与 `~/.dsh/profiles/desktop/` 里那份同名文件。

## 3. 待办（如有）

无阻塞项。两条观察留作后续输入（不直接执行，需先走需求文档）：

1. **面板开着时上游变化不会实时反映**（低）。当前靠「打开时」与「重新可见时」两个
   时机刷新；如果将来出现面板常驻的场景，需要考虑一条推送通道。严重度：低。
2. **`wechat-devtools` 在 profile 里默认 disabled**（低）。它依赖本地微信开发者
   工具进程，属环境约束而非缺陷，已在 README 与 `docs/DETAIL.md` 写明。
