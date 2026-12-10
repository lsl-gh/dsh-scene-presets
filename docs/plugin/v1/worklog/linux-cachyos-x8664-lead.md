# worklog — linux-cachyos-x8664-lead

> 本文件由 dev-flow skill 分发，逐字拷贝为 `worklog/<平台>-<机器名>-<写作者>.md` 后使用（文件名与下方字段必须一致，命名规则见 `../WORKLOG-PROTOCOL.md` §2）。
> 记录规则（第 0 铁律/分工/恢复流程/条目模板/双写顺序/记录纪律）见上一级目录 `../WORKLOG-PROTOCOL.md`，本文件不重复规则。
> 纪律：只写自己的文件；条目倒序（最新在顶）；开工开条目、收工更新同一条目不新开。

- 平台：linux
- 机器名：cachyos-x8664
- 写作者：lead
- 文件名：`linux-cachyos-x8664-lead.md`
- 协议：`../WORKLOG-PROTOCOL.md`

---

## [P3]-lead-20261210-1025 数字与开关一致 — 2026-12-10 10:25 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 行尾数字 = 勾选页里能数出来的开关数；不出现「显示关、实际开」（`03-counts-consistent.md` §2）
- **上下文**: 用户报「日常只有 6 个 mcp 却显示 9 个，技能只数出 3 个却显示 8 个」
- **进展**: 先建能变红的反馈循环 `test/counts-consistent.mjs`（驱动真实组件数 Switch，不自己重算期望值）。三个缺陷全部复现并修复：
  ① 技能开关用 `skillSet.has(name)` 精确匹配，白名单里的 `pinnote-*` 命中的 5 个技能显示为关 → 改用 Host 已算好的 `linkedSkills`；
  ② 行尾 MCP 数用白名单条数，`playwright` / `yuantoutao` 在 profile 里根本不存在 → Host 新增 `linkedServers`（白名单 ∩ `mcpManager.list()`）；
  ③ 列表折叠到首屏 10 条，已选项散在字母序后面，首屏一个都看不到 → MCP 与技能都改成「已生效的排前面」，折叠与搜索逻辑不动
- **验证**:
  ```
  cd /opt/dsh-desktop
  ELECTRON_RUN_AS_NODE=1 ./dsh-desktop <repo>/test/counts-consistent.mjs   # 期望 PASS 数字与开关一致
  node <repo>/test/panel-refresh.mjs                                       # 期望 PASS（无回归）
  node --check index.js client.js scene-file.js                            # 期望全过
  ```
  反向验证：把 `skillOn` 退回精确匹配，`[B]` 立刻变成 `显示为开 3 → FAIL 差 5`，与用户数出的 3 完全吻合。
- **决策与坑**:
  - 客户端**不**重实现通配符匹配：Host 与 Client 是两个独立 bundle（Client 只能 require 声明过的 external），没有共享模块通道；传「结果」比传「规则」更省且不可能分叉。
  - 不删场景文件里的幽灵条目（`playwright` / `yuantoutao`）——那是用户数据，插件不该悄悄改写；本轮只保证数字不撒谎。
  - 探针第一版是**同义反复**：它用自己的 `skillSet.has()` 算期望值，等于把被测逻辑抄了一遍，永远 PASS。改成渲染真实组件、数真实 `Switch` 的 `checked`，才变红。这是 debug 纪律里「空断/同义反复」那条失效模式，踩了一次。
  - 探针第二版又踩了「多轮渲染累加开关」：`renderTree` 每轮都 push，计数翻倍。修法是每轮渲染前清空采集数组。
- **代码状态**: 已 push `dsh-scene-presets@main`
- **状态**: ✅完成
- **下一步**: 无

## [P1]-lead-20261210-1100 开源到 GitHub — 2026-12-10 11:00 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 建公开仓库并推送插件源码；仓库自解释、不含私有内容与凭据（`02-open-source.md` §2/§5）
- **上下文**: P0 已完成并验证（面板刷新缺陷已修）。插件目录此前不是 git 仓，无 LICENSE/README/.gitignore
- **进展**: 建 `.gitignore`（排除 `node_modules`、`*.bak-*`、本机 profile 与场景目录）；建 MIT `LICENSE`（2026 lsl-gh）；写 `README.md`（安装 / 字段 / 三套示例场景 / 导出 / 原理 / 边界 / 排障 / 开发）；凭据与本机绝对路径全仓扫描 0 命中
- **验证**:
  ```
  cd dsh-scene-presets
  grep -rIlE 'github_pat_|ghp_|GITEE_ACCESS_TOKEN|29AuDN_|GC_TOKEN' . | wc -l   # 期望 0
  grep -rIl "/home/lsl" --include='*.js' --include='*.json' --include='*.yml' . | wc -l  # 期望 0
  git add -A -n    # 期望只列插件本体 + docs，无 node_modules/*.bak
  ```
- **决策与坑**:
  - 插件目录里的 `cordis.patch.yml` 是 **bundle 补丁**（`package.json` 的 `dsh.bundle.patch` 指向它），必须入库；最初在需求文档里误写成「历史遗留副本」，已改 `02-open-source.md` §3 并补一条区分说明。
  - README 里的示例场景**不能**做成插件自带文件：里面的 MCP 名字绑定本机 mcp-hub，别人照抄全是无效名字。改为 README 内示例 + 显式警告。
  - 本机无 `gh` CLI，建仓走 `mcp-hub` 的 `github` MCP（token 属 `lsl-gh`）。
- **补充坑（push 通道）**: `github.com:443` 本机不可连（`git` 里配的 `socks5h://127.0.0.1:12450` 代理没在监听），但 `api.github.com` 与 `ssh.github.com:443` 可连。走 SSH-over-443 时撞上「denied to deploy key」—— 默认那把 `~/.ssh/freewifi_github` 是 `pinnote-mcp-rust` 的**仓库级 deploy key**，且同一把 key 不能挂到第二个仓库。解法：新建专用 key `~/.ssh/dsh_scene_presets_deploy`，用 API 挂成本仓库的写权限 deploy key（id 172718607），并把 `core.sshCommand` 固化到仓库配置里，后续 push 不用再带环境变量
- **代码状态**: 已 push `dsh-scene-presets@main 3a23bc8`
- **状态**: ✅完成
- **下一步**: 无

## [P0]-lead-20261210-1010 修面板数据不随上游刷新 — 2026-12-10 10:10 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 面板每次打开都反映当下上游状态；不引入轮询与写死间隔（`01-stale-data.md` §2）
- **上下文**: 用户报「面板关闭或移除、或上游移除之后，面板数据没更新」
- **进展**: 先建两条反馈循环再动手 —— `/tmp/loop-stale.mjs`（最小钩子运行时渲染真实组件，数 `/api/scene-presets` 请求数）与 `/tmp/loop-host-fresh.mjs`（改 `mcpManager.list()` 后重调 HTTP 路由）。RED 确认：开关三次面板请求数仍为 1。修 `client.js`：`useInventory` 把已有 `refresh` 一并返回；`ScenePresetButton` 加两个 effect（`open` 变真时刷新；开着时 `visibilitychange` 转可见刷新）
- **验证**:
  ```
  cd /opt/dsh-desktop
  ELECTRON_RUN_AS_NODE=1 ./dsh-desktop /tmp/loop-stale.mjs        # 期望 PASS 重开面板会重新拉清单
  ELECTRON_RUN_AS_NODE=1 ./dsh-desktop /tmp/loop-host-fresh.mjs   # 期望 PASS Host 清单随上游实时变化
  node --check client.js index.js scene-file.js                    # 期望全过
  node test/panel-refresh.mjs                                      # 期望 PASS、退出码 0
  # 反向验证（去掉 client.js 里那条刷新 effect 后应退出码 1）：
  #   git stash 前先确认测试确实能变红，避免空断
  ```
- **决策与坑**:
  - Host 侧**没有**缓存（探针证明），所以只改客户端，不动 `inventory`。
  - 备选「让 `ScenePanel` 自己拉数据」被否：会与常驻按钮各持一份清单；备选「监听 Host `tools/change` 推送到客户端」被否：客户端无对应推送通道，需新造总线。
  - `store.refresh` 进 effect 依赖是安全的：它是 `useCallback(..., [sessionId])`，`sessionId` 不变时引用稳定，不会自激。
  - 坑：写探针时误把 `spec.factory` 当生命周期钩子调用（`factory` 是加载器入口，返回插件对象），导致 `require is not a function`；正确是 `const plugin = spec.factory(requireStub)` 再 `plugin.apply(ctx)`。
- **代码状态**: 已 push `dsh-scene-presets@main 3a23bc8`
- **状态**: ✅完成
- **下一步**: 无（P1 接续）
