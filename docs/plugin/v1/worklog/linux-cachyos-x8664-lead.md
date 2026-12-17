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

## [P4]-lead-20261210-1040 二级页计数仍与一级页分岔 — 2026-12-10 10:40 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 一级页行尾、二级页分组标题、真的亮着的开关，三者必须是同一个数；上游不存在的名字不参与计数/显示/写回（`04-upstream-truth.md` §2）
- **上下文**: 用户报「一级页面改过来了，但是二级页面计数还是有问题」+ 截图：一级页 `6 个 MCP`，二级页 `MCP 服务器（9 / 18）`
- **进展**:
  1. 先取独立真相源：调 `scene_presets { action: "list" }`，拿到 `daily.mcp` = 9 条、`daily.linkedServers` = 6 条、`availableServers` = 18 条（其中没有 `playwright` / `yuantoutao`）
  2. 读 `client.js` 定位：`SceneOptions` 的 `GroupTitle` 里 `text` 用 `mcpSet.size`（白名单原文 9），同一个组件的 `selected` 用 `servers.filter(mcpOn).length`（6）—— 一个组件两个数
  3. 扩展 `test/counts-consistent.mjs`：注入 `ghost-not-in-profile` 再渲染一轮，断言 E1/E2/E3/F。RED 输出 `[E1] 一级页 7 == 二级页标题 10 → FAIL`、`[F]` 写回数组 `[...,"playwright","shopping","yuantoutao","ghost-not-in-profile"]`
  4. 修 `client.js` 三处（见下）；清 `daily.yaml` / `miniapp.yaml` 的幽灵条目
- **验证**:
  ```
  cd /home/lsl/文档/deepseek-harness/默认工作区/dsh-scene-presets
  node --check client.js index.js scene-file.js                    # 全过
  ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/counts-consistent.mjs
  # 期望：B/C/D/E1/E2/E3/F 全 PASS，退出码 0
  node test/panel-refresh.mjs                                      # 无回归
  grep -n "playwright\|yuantoutao" ~/.dsh/scene-presets/*.yaml      # 期望无输出
  ```
- **决策与坑**:
  - 「已选几个」只留**一个**表达式（`mcpPicked` / `skillPicked`），`text` 与 `selected` 都读它。上一轮把两个表达式改成"一样"是不彻底的 —— 这次删掉其中一个。
  - 写回基准从 `scene.mcp` 换成 `scene.linkedServers`。不这么做的话，关掉一个只从原文减一个，幽灵永远留着（缺陷 F）。
  - **坑**：`mcpManager.list()` 是 DSH **启动时**的快照。实测 profile 文件 10:21:30 改、进程 10:21:07 启动 → `shopping` 在文件里存在但不在 `availableServers` 里；`orator` / `wechat-devtools` 反过来（文件 `disabled: true`，运行时仍在）。所以「上游」只能是 `mcpManager.list()`，且改完 profile 必须重启 DSH。已登记 B-9。
  - 因此 `shopping` **保留**在 `daily.yaml`：它在 profile 里真实存在，只是本进程还没加载；重启后 `linkedServers` 会自己变成 7。
  - 测试注入幽灵而不是依赖用户 yaml 里恰好有幽灵 —— 清完文件之后，依赖真实文件的断言会变成**空断**（永远绿）。这是本 skill「失效一：空断」的直接防范。
- **代码状态**: 待提交
- **状态**: ✅完成
- **下一步**: 无

## [P5+P6]-lead-20261212-1920 技能排除语法 + 场景闸门 — 2026-12-12 19:20 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 需求 `05-skill-negation.md`（技能关不掉）、`06-scene-gate.md`（自动关闭 / 重启保留 / 发送闸门 / 放弃需确认 / 新 MCP 有开关）
- **上下文**: 用户四条新要求 + 「通配命中的技能开关点不动肯定得修啊」
- **进展**:
  1. 先查事实再动手：确认场景记录**已经**写进日志（`{"type":"plugin:scene-presets/selected","data":{"scene":"daily"}}`），DSH 自己的投影缓存里 `scenePreset.val = "daily"` —— 所以「重启后丢失」不是持久化坏了，是 `inventory()` 的 `currentScene` 依赖活 Agent 的读取时机问题
  2. 抽取 `test/harness.mjs`（真实 Host + React-lite + 槽位 inject 模拟），三条测试共用
  3. 需求 05：Host `makeSkillMatcher` 支持 `!` 排除；客户端 `withSkill` / `withoutSkill` 按实际生效状态决定动哪一边
  4. 需求 06：`onClose` 自动关面板；当前场景改读会话投影；`conversation.blocks` 做发送闸门；新增 `plugin:scene-presets/opt-out` 记录 + `sceneOptOut` 投影 + `/optout` 路由
- **验证**:
  ```
  ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/scene-behavior.mjs   # 18 项全 PASS
  ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/counts-consistent.mjs # PASS
  node test/panel-refresh.mjs                                                    # PASS
  node --check client.js index.js scene-file.js                                  # 全过
  ```
  反向验证（逐个退回，确认每条断言都不是空断）：
  | 退回什么 | 变红的断言 |
  |---|---|
  | `toggleSkill` 退回 `base.includes` 判定 | `[N1a] FAIL ["pinnote-*","pinnote-prototype"]` |
  | 去掉 composer 闸门 | `[G3a] FAIL null` |
  | 当前场景退回只用 HTTP 快照 | `[G2] FAIL 按钮文字「选择场景」` |
  | 去掉 `onClose` | `[G1] FAIL 应用后=true` |
- **决策与坑**:
  - 排除语法用同一个列表里的 `!` 前缀，不引入 `exclude:` 键：后者会让新装的 MCP/技能**默认进**所有场景，与用户要求相反。
  - 空正模式 + 有排除 = 全部减排除。否则「不写 skills（=全部）」时关一个技能，就得枚举上百个名字。
  - 放弃预设用**第二条投影**而不是把 `scenePreset` 的 state 改成对象：后者要升 `stateVersion`，等于清掉所有历史会话的场景。
  - 坑：`MenuSurface` 是函数组件，不进渲染节点表，所以「面板是否打开」不能按 `className: sp-panel` 判；改判面板头部的导出按钮。
  - 坑：`useSyncExternalStore` 可能不在宿主 React 版本里，改用 `useState` + `useEffect` 订阅投影面，少一个版本依赖。
  - 坑：`projections.faceOf(undefined key)` 会抛，取面一律包 try/catch，并在拿不到面时回退 HTTP 快照 —— 宁可退回旧行为，也不要按钮乱显示。
- **代码状态**: 待提交
- **状态**: ✅完成
- **下一步**: 用户重启 DSH 后确认「重启保留场景」实测（本机无法在不打断当前会话的前提下验证）

## [P7]-lead-20261212-1947 无预设语义 + 修复「放弃后仍锁输入框」+ 会话内切换 — 2026-12-12 19:47 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 需求 `07-no-preset.md`（A 不写死 / B 无预设 / C 修 bug / D 回合内切换）
- **上下文**: 用户新开窗口实测「选择不使用预设之后还是不能输入内容」，并要求与 DSH 的会话内切换行为一致
- **进展**:
  1. 先列 4 个可证伪假设定位 C：H1 闸门只由投影订阅重算而投影面拿不到；H2 `/optout` 请求失败；H3 `set(undefined)` 命中 `undefined === undefined` 早退；H4 写错实例。判定 H1 成立、H3 是潜伏缺陷
  2. B：内置 `all` 改名「无」；放弃预设改成一次普通 `switch`；删掉 opt-out 写入/路由/投影，旧记录只读读成 `all`
  3. C：`currentId = 投影 ?? HTTP`，`store.data` 进 effect 依赖；解锁前先读当前值，只在变化时写
  4. D：删除 `turnBoundaryOf` 拦截（`recompute` 就是 `agentCtx.tools.restrict`，与 DSH 会话内开关 MCP 同类）
  5. A：`mcp.yaml` 整份移走（`~/.dsh/scene-presets/.removed-mcp.yaml.bak`，后缀不是 `.yaml` 所以不被扫描）
- **验证**:
  ```
  ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/scene-behavior.mjs    # 23 项全 PASS
  ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/counts-consistent.mjs  # PASS
  node test/panel-refresh.mjs                                                     # PASS
  node --check client.js index.js scene-file.js                                   # 全过
  ```
  反向验证：
  | 退回什么 | 变红的断言 | 用户能看到的现象 |
  |---|---|---|
  | `currentId` 只信投影 | `[G4c] FAIL 现在={"reason":"请先选择场景预设…"}` + `[G4d]「选择场景」` | 正是本次报障「放弃后还是不能输入」 |
  | 把 `turnBoundaryOf` 拦截加回 | `[G6c] FAIL 当前回合还在跑，等它结束再切场景` | 回合内切不动 |
- **决策与坑**:
  - 「不使用预设」不再有独立状态：它就是内置「无」，一条会话记录。上一轮那套 opt-out 投影/路由全部删除，只保留只读兼容。
  - 闸门必须同时信「投影」和「HTTP 快照」：投影面偶尔拿不到，只信它就会出现「刚切完场景仍锁着」——就是这次的 bug。
  - 登记表按 `reason` 去重，`set(id, undefined)` 在已为空时会 `undefined === undefined` 早退，所以解锁前先读一次再写。
  - 坑：测试汇总原先写在文件中间，后加的 G6 断言不计入退出码（等于白写）。汇总必须放最后。
  - 坑：G6 一开始用不存在的场景名，报的是「没有场景」，断言等于空断；改用存在的场景后才真正越过闸门（现在报 `Receiver must be an instance of class Session`，即已走到写日志）。
- **代码状态**: 待提交
- **状态**: ✅完成
- **下一步**: 用户重启 DSH 后确认「重启保留」与「确认后立刻能输入」

## [P8]-lead-20261212-2024 开源与上架准备 — 2026-12-12 20:24 开始
- **执行者**: lead（机器：cachyos-x8664）
- **目标**: 需求 `08-market-prep.md`（仓库可审阅、包可发布、上架材料就绪）
- **上下文**: 用户「开源插件到 github，并上架 dsh 插件市场」。仓库已公开，但包还是 `private: true`、缺元数据
- **进展**:
  1. 调研市场：dshopen.org 是社区索引，提交走 `polang233/dsh-plugin-index` 的 issue 模板；收录要 公开源码+LICENSE+`dsh.bundle.patch` 在包内+（npm 公开发布 或 固定 40 位 commit）+`engines.dsh`
  2. 用 `cordis_inspect` 核实 `connection` 服务成员：本版只有 `admit()` / `authentication`，**没有** `requestRejection`；再看 `WebServer.authorize`，未声明 `auth` 的路由默认 `required`（无 peer 就 401/503），所以我们的接口已在宿主认证之后 —— 审核清单那一条不适用，写进申请说明
  3. 补 package.json 元数据、去 `private`、version 1.0.0、`engines.dsh: ^0.2.3-alpha.4`
  4. `npm pack --dry-run` 校验：30 个文件、95.6 kB，含全部运行文件与 DETAIL/icon/locale/LICENSE，不含 test/
  5. README 补市场安装；写 `market-submission.md`（可直接粘贴的申请）
- **验证**:
  ```
  npm pkg get license engines version   # MIT / {dsh: '^0.2.3-alpha.4'} / 1.0.0
  npm pack --dry-run                    # 清单逐项对照通过
  node --check client.js index.js scene-file.js
  node test/panel-refresh.mjs ; counts-consistent ; scene-behavior   # 全 PASS
  ```
- **决策与坑**:
  - `engines.dsh` 必须写 `^0.2.3-alpha.4`（带预发布后缀）；写 `^0.2.3` 会拒掉当前运行版本 —— 文档点名的错误写法，实测版本由 `cordis_inspect` 的 `Runtime.getVersion` 取。
  - 发布包 `files` 里保留 `docs`（其中 `DETAIL.md` 是 `meta.detail` 指向的详情页），但 `test/` 不进包。
  - **受阻**：本机 `npm whoami` = `ENEEDAUTH`，`gh` 未安装，也没有 GitHub token；公开发布与开 issue 都需要用户身份。已在 plan 标 `[ ]` 并写进 review 遗留。
- **代码状态**: 待提交
- **状态**: ✅完成（除发布动作本身）
- **下一步**: 用户选定路线（npm 发布 / 固定 commit）后执行发布 + 提交 issue

### P8 追加：npm 登录不能由代理代跑（2026-12-12 20:40）
- 试过在工具里跑 `npm login --registry=https://registry.npmjs.org/ --auth-type=web`：
  能打出登录 URL，但浏览器端要过 Cloudflare 人机验证，且后台进程拿不到 TTY，
  超时后回落到 `Username:` 交互提示并 `exit 1`。结论：**这一步必须由用户在自己的终端做**。
- 已完成的预备验证：`npm publish --dry-run --registry=https://registry.npmjs.org/` 通过
  （`+ dsh-scene-presets@1.0.0`，32 个文件 100.1 kB），只差登录。

### P8 追加：npm 账户被临时冻结，发布暂停（2026-12-12 21:05）
- 用户在 npm 上用了 recovery code，触发「72 小时安全封禁」：期间不能发布包、不能建 token、
  不能改账号设置。故 **npm 发布这条路 72 小时内不可行**。
- 顺带查清用户下载的 `npm_recovery_codes (3).txt`：324 字节、5 行、每行 64 位十六进制 ——
  不是 npm 恢复码形态（短、带连字符），直接粘贴必然 `Invalid recovery code`。
  已告知，不再尝试。
- 待命动作（一行即可启动）：改用**固定提交**收录。远端 `main` 已确认 = `db1e553`
  （此前一次 worklog 提交漏推，已补推并用 `git ls-remote` 核对）。
  收录申请文案见 `market-submission.md`；市场查重结果：1672 条里无 `dsh-scene*` 同名。
- **状态**: ⛔ 受阻（等待用户决定是否走固定提交，或等封禁结束再发 npm）

### P8 追加：冻结仍在生效；2FA 只有一枚安全密钥（2026-12-12 21:40）
- 用 browser-skill 起独立 Chromium（profile `~/.local/share/dsh-browserskill-chrome` +
  未打包扩展 `~/.local/share/browserskill-extension`，`bsk browsers` 可见 id `84ad3dd2`），
  登录 npmjs.com，用户名 `lsl_npm`。**与用户自己的浏览器互不干扰**。
- 查到的事实：
  - 登录本身不需要 2FA（账号勾选了 `Require two-factor authentication for write actions`，
    所以只有写操作才要）。
  - 2FA **只有一个 Security Key**（passkey，名字 `lsl`，2026-07-12 注册），
    **没有 TOTP 验证器**；2FA 页只提供 `Add Security Key`，没有「添加验证器 App」入口。
  - Access Tokens 只剩 1 个**已过期** token（DevEco，2026-10-16 过期）。
  - 恢复码页 `Manage Recovery Codes` 需先用安全密钥重新认证，才能查看/重生成。
- **冻结仍在生效**：在 `Generate New Token` 提交时页面返回
  `Your account has been temporarily suspended due to a recent security-sensitive action.`
  UI 不显示到期时间。按本条 worklog 的发现时间 21:05 反推，到期落点约 **2026-12-15 20:30–21:05**。
- 登录页公告：**绕过 2FA 的 token 正在收紧** —— 账户变更自 2026-08 起受限、
  直接发布自 **2027-01** 起受限。故「建 bypass-2FA token 长期发布」只剩不到一个月寿命。
- 关键判断：真正卡住发布的不是冻结，而是「写操作只认那枚注册在 Windows 上的安全密钥」。
  官方文档明确冻结期内**允许** `Add a new 2FA method` —— 这是冻结期唯一值得做的准备动作。
- 用户反馈：手机 OTP App 扫 `Add Security Key` 的二维码提示「不支持二维码」——
  因为那是 **WebAuthn passkey 的 QR**，不是 TOTP 的 QR，OTP App 本来就不该能扫。
- **状态**: ⛔ 受阻（等 2026-12-15 约 21:00 解冻；期间可先加固 2FA）

### P8 追加：更正两处判断 + 钉死发布路线（2026-12-12 22:05）
- **更正 1（恢复码形态）**：`npm_recovery_codes (3).txt`（5 行 × 64 位十六进制）**很可能就是 npm 当前的恢复码**。
  依据：juejin 7582480048959438875 记录的同类账号（同样是「UI 只给 Security Key、没有 TOTP」），
  导出的恢复码就是 5 行 64 位十六进制。先前「它不是 npm 恢复码」的判断**作废**。
  但仍**不要**把它们当 TOTP 塞进 `--otp` —— npm 把恢复码用于日常 2FA 视为账号被接管信号，会再触发 72 小时只读保护。
- **更正 2（冻结不可提前解除）**：npm 文档原文
  「The security hold cannot be lifted early and expires automatically after 72 hours, with no action required.」
  → 没有申诉通道，只能等到点。冻结期**可以** `Add a new 2FA method`，但**不能** `Change existing 2FA methods`。
- **发布路线（两条都保留）**：
  - **A. bypass-2FA GAT**：必须在浏览器里交互式 2FA 下创建 —— npm 自 2026-08 起把「创建/删除 token」
    归为账号管理动作，bypass token 自己干不了这件事。→ 解冻后在 **Windows Edge** 创建（Granular、
    Read and write、All packages、勾 Bypass 2FA），token 写进 Linux `~/.npmrc`。
    寿命有限：**2027-01 起 bypass token 失去直接发布权**。
  - **B. web 认证发布（长期）**：Linux **真终端**跑 `npm publish` → 取
    `https://www.npmjs.com/auth/cli/<uuid>` → 在 **Windows Edge**（已登录 + 有 passkey）打开确认 →
    Linux 端 CLI 自动继续。实测：`script -qec "npm login --auth-type=web"` 能拿到**明文** URL；
    非 TTY 时 npm 会把 URL 打码成 `***`（npm/cli#8575）。
- **手机 passkey 路线放弃**：华为自 HarmonyOS 6.0 起系统层提供 FIDO2 通行密钥（鸿蒙7 在范围内），
  但 npm 侧的手机扫码是已知缺陷（npm/cli#8988：同为 CachyOS + npm 12.0.1，扫码后浏览器报
  `Something went wrong. Please try again later`；同一手机注册安全密钥报 `Device registration failed`）。
  华为浏览器本身也报 `partial passkey support`。→ 不买硬件密钥、不折腾手机。
- **待办（解冻后第一件事）**：在 npm 设置里 `Link with GitHub`（账号 → Linked Accounts & Recovery Option），
  作为设备与恢复码都丢失时的二手恢复通道。
- **状态**: ⛔ 等 2026-12-15 约 21:00 解冻；解冻后按 A + B 执行

### P9 场景状态「未知」≠「没选」（2026-12-12 23:05）
- **报障原话**：「关闭dsh时间比较长的话还是会显示选择场景的提示，但是一点插件还没选择，
  马上就自己变成之前选择的预设了」
- **反馈循环（先红）**：`[G7a]/[G7b]` —— 投影绑定未就绪 + 宿主 `currentSceneKnown:false` 时，
  按钮**不许**显示「选择场景」、`blocks` **不许**锁该会话。修复前输出：
  `[G7a] FAIL — 按钮文字「选择场景」`、`[G7b] FAIL — {"reason":"请先选择场景预设…"}`，
  与用户报障逐字对应。
- **根因**：`null` 一个值兼表两件事 ——「还不知道」和「确认没选」。
  - 客户端 `currentId = view.sceneId ?? store.data?.currentScene ?? null`
  - 宿主 `currentScene = sessions.get(id)?.sceneId ?? readLoggedScene(id)`，
    而 `readLoggedScene` 第一句是 `ctx.agents.get(sessionId)`，**没活 Agent 就返回 undefined**
  - 冷启动时两条路都只能说「不知道」，界面只好把它读成「没选」→ 提示 + 锁 → 会话恢复后再跳回去
  - 「关久一点」更容易踩：停得久，会话恢复（重放日志、拉起 Agent）更慢，窗口更宽
- **证伪**：H2「真的按预设裁剪了工具面」→ `recompute` 只在有 `sceneId` 时裁剪，投影注册也
  `if (restored === undefined) continue`；H3「新会话继承上次场景」→ `sessions` 按 sessionId，
  新会话没有条目；H4「HTTP 是权威、投影是装饰」→ `[G2]` 已反证投影优先。
- **修法**：
  - 宿主：`loggedSceneState()` 把「读不回」与「确实没记」分开，`/api/scene-presets`
    增 `currentSceneKnown`；`readLoggedScene` 退化成它的薄封装（投影重算那一处语义不变）
  - 客户端：`read()` 返回 `{ sceneId, known }`，`currentId` 三态化，闸门只认 `=== null`，
    未知期间按钮显示 `…`
  - 取值顺序**不变**（投影优先、HTTP 兜底、先到先得）—— 保留它是必要的，
    否则 07 的 `[G4c]`「刚切完场景投影还是旧值」会重新变红（本次一度踩到，已修回）
- **反向验证**：把客户端退回 `fromScene ?? fromHttp ?? null` → 只有 `[G7a]/[G7b]` 变红，
  `[G4c]` 仍绿 —— 说明断言打在根因上、有判别力
- **新增常驻回归**：`test/scene-state-known.mjs` 走真实 GET 路由，断言三态
  （冷启动 null/false、已恢复没选 null/true、已恢复已选 wild/true）；测试脚手架补
  `connection.fetch.register` 假实现与 `loggedScene` 注入
- **验收**：`panel-refresh` / `counts-consistent` / `scene-behavior`（25 项）/
  `scene-state-known`（3 项）全绿；`plugin_manager set_plugin include:scene-presets`
  返回 `application: applied`、`warnings: []`
- **状态**: ✅ 完成（等工作区提交）

### P10 场景状态自愈（2026-12-15 18:30）
- **报障原话**：「大部分绘画（会话）不手动选择的话都是三个点且不会自动恢复，除非我手动选择。
  而且新建会话插件并没有拦截输入，直接就可以输入内容发送。另外我新添加了1个mcp：cua-driver，
  插件并没有识别到。」
- **反馈循环（先红）**：`test/scene-state-known.mjs` 扩到 4 条，走真实 GET `/api/scene-presets`。
  修复前：`[K1] FAIL 会话活着·投影未 fold → currentScene=null known=false`（与用户症状一致）。
- **假设与证伪**：
  - H1「插件热重载会 `sessions.clear()`，重载前已存在的 Agent 不会重发 `agent/created`」→ **成立**
  - H2「`stateOf()` 返回 undefined 被当成『不知道』」→ **成立（同一洞的另一半）**：
    `dsh-session-projection` 未 fold 该 Session 时 `getState(key)` 无值，那只表示投影没数据
  - H3「客户端拿不到 sessionId」→ 证伪：用户说手动选一次就正常，说明参数通
  - H4「`agent.id` ≠ `sessionId`」→ 证伪：`dsh-agent/lib/index.js:691`
    有硬断言 `if (id !== agent.session.id) throw`，两者必然相等
- **修法（一处，复既有实现）**：`inventory()` 里 `sessions` 无条目但
  `ctx.agents.get(sessionId)` 有值 → `registerSession(sessionId)`。
  这正是 `switchScene` 早就写好的「没有就现建」兜底（`index.js:966-968` 的注释说明），
  `inventory()` 漏了同一条路径。**没有新造任何概念。**
- **空断自查（本轮真抓到一次）**：第一版同时改了 `loggedSceneState`（agent 活着即 known=true），
  反向验证撤掉它后测试**仍全绿** —— 因为按需登记先跑了，那段代码永远走不到。
  按「精准修改」回退，只留按需登记。撤掉按需登记 → `[K1]/[K4]` 变红、`[K2]/[K3]` 仍绿（有判别力）。
- **测试脚手架同步真实语义**：假投影 `stateOf: () => loggedScene ?? null` 改成 `() => loggedScene` ——
  原写法把 `undefined` 折叠成 `null`，恰好把真实缺陷掩盖成「已知」，是典型的**期望值写死**。
- **cua-driver（不是插件 bug）**：
  - `mcpManager.list()` 读 `config.servers.get()` 的**实时引用**（`dsh-mcp-manager:222-233`），
    不存在插件侧缓存；我 12-12 记的「启动时快照」是错的，已在此更正。
  - 对比：profile 20 条、hub 20 个 server；`hub 有而 profile 没有 = cua-driver、shopping`。
  - 修法：在 `~/.dsh/profiles/desktop/cordis.patch.yml` 补 `mcp-server-cua-driver`
    （同 20 条格式，`streamable-http` 指向 hub，`toolCallTimeoutMs: 120000`）。
    改前备份 `/tmp/cordis.patch.yml.bak-20261215-182058`，md5 一致；改后
    `parseEntryYaml` 解析通过，19713 → 20055 字节。
- **验收**：`panel-refresh` / `counts-consistent` / `scene-behavior`（25 项）/
  `scene-state-known`（4 项）全绿。
- **状态**: ✅ 完成（等重启 DSH 后由用户验证 UI）

### P11 闸门不依赖服务/数据的到达时序（2026-12-15 19:16）
- **报障原话**：「实测新建对话还是可以不选场景预设，也不设置本会话不使用场景预设一样可以输入。
  且重启之后每个工作区的会话要多切换几次才会显示预设名称，不多切换几次的话有概率还是省略号」
  —— 说明 **P10 的修法没解决**，我上一轮只改宿主，没查客户端。
- **两条独立根因**：
  1. `composerBlocks = get('conversation')?.blocks` 在 `apply` 里**只取一次**；
     `conversation` 注册顺序不保证，插件先就绪就永久拿不到 → 闸门静默失效。
     截图证据：按钮显示「选择场景」（说明 `currentId === null`），但输入框可编辑 ——
     状态算对了，锁没写进去。
  2. 闸门 effect 的 `if (store.data === undefined) return` 会把「投影已明确说没选」的锁吞掉。
  3. `createSceneStateSource.subscribe()` 在投影面未就绪时返回空函数，会话恢复后
     **没人再调用订阅** → `view.known` 永远 false → `…`；切会话之所以能好，是重新挂载重读了。
- **证伪 H4**：`sessions.list` 是响应式的 —— `dsh-client-ui-session/lib/client.js` 自己就用
  `sessions.list.subscribe(() => this.publishMain())`。我们只是没用。
- **修法（三处，各自独立）**：
  - `ctx.inject(['conversation'], …)` 等就绪 + 监听集合唤醒已挂载组件（同 `index.js` 等 `connection` 的写法）
  - 早退改 `store.data === undefined && sceneKnown !== true`
  - 订阅 `sessions.list` → `store.refresh()`（事件驱动，非轮询，B-5 仍成立）
- **反向验证**：三处分别撤回 → `[K5]` / `[K7]` / `[K6]` 各自单独变红，其余仍绿（有判别力）
- **测试脚手架**：`harness.mjs` 补 `ctx.inject` / `provide()` / `createSnapshotStore`；
  `panel-refresh.mjs` 的 ctx 桩补 `inject`（改完先红过一次：
  `TypeError: ctx.inject is not a function`，说明桩缺能力就该补桩，不在生产代码里加兜底）
- **验收**：`panel-refresh` / `counts-consistent` / `scene-behavior`（28 项）/ `scene-state-known`（4 项）全绿
- **状态**: ✅ 完成（等重启 DSH 后由用户验证 UI）

### P12 槽位注入契约与 sessions 依赖（2026-12-16 17:37）
- **报障原话**：「实测仍然存在部分会话打开之后插件的位置显示的是省略号，你可以使用 cua-driver 操作一下，
  自己去看看，包括抓取日志复现，总之要修复这个 bug」
- **真实 UI 复现**：用 KWin 窗口脚本 + spectacle 截图 + uinput 点击打开旧会话
  `session-b30930fb-3fbd-4cff-b97f-70e697286d6c`（投影缓存 `scenePreset: "miniapp"`）：
  输入框左侧按钮停在 `…` 不恢复；插件重载/重挂载后才显示「小程序开发」。
- **探针**：临时把 `inject` 返回的 `debug` 放进按钮文字，组件拿不到 `debug`（`undefined`）——
  旧返回 `{ props: { sceneState, sessionList } }` 在 DSH 0.3.0 的 `runInject` 下只会变成组件的一个
  名为 `props` 的属性；`sceneState` / `sessionList` 从未送达，投影读取和会话清单订阅全失效。
- **根因（三条，同一类「契约/时序假设」）**：
  1. 槽位 `inject` 返回值必须**直接**是组件 props（`scoped-slots.tsx` 的
     `runInject` → `bindInjectSources`，除 `hooks`/`keyedHooks` 外直接展开）。
  2. 客户端插件没把 `sessions` 写进 `inject`，一次性 `ctx.get('sessions')` 受服务注册顺序影响（B-18）。
  3. DSH 0.3.0 的 `faceOf()` 恒返回面；投影未 seed 时 `getSnapshot()` 是 `undefined`，
     旧代码把「面存在」当 known，会把未 seed 误读成「确认没选」（B-15/B-20）。
- **反馈循环（先红）**：`test/harness.mjs` 的 `mountFor` 改成真实 DSH 0.3.0 契约（直接展开 inject 返回值，
  `hooks` 绑成 `use<Name>`，并同步 `ctx.sessions`）。改完 `scene-behavior` 立即红 4 项：
  `[G2]` 按钮显示「选择场景」、`[G3b]` 锁住、`[K6]` 恢复后仍「…」、`[K7]` 不锁。
  再补 `[K9]`（绑定在、快照 `undefined` + HTTP 不知道 → 必须 `…` 且不锁）：旧读取逻辑红。
- **修法**：
  - `client.js` 槽位 `inject` 直接返回 `{ sceneState, sessionList }`
  - `client.js` 插件 `inject: ['slots', 'sessions']`，`apply` 用 `ctx.sessions`
  - `createSceneStateSource.read()` 仅在 `getSnapshot() !== undefined` 时 `known = true`
- **反向验证**：只把槽位 `inject` 改回 `{ props: ... }` → `scene-behavior` 恰好 G2/G3b/K6/K7 四项变红，
  其余 26 项仍绿；恢复后 30 项全绿。
- **真实 UI 验证（最终代码 + 插件重载）**：
  - 旧会话「Pinnote 重构推进与验收」→ 按钮直接显示「小程序开发」
  - 旧会话「修复插件面板UI并导入MCP技能配置」→ 直接显示「日常」
  - 无场景会话「Reply with exactly PONG」→ 显示「选择场景」，占位提示「请先选择场景预设…」，输入框锁住
  - 插件重载 `plugin_manager set_plugin` → `application: applied, warnings: []`
- **验收**：`panel-refresh` / `counts-consistent` / `scene-behavior`（30 项）/ `scene-state-known` 全绿。
- **状态**: ✅ 完成（见本次提交）

### P8 追加：npm 解冻后发布 1.0.0 成功（2026-12-17 16:37）
- **前置核实**：72 小时安全冻结已过（12-12 21:05 起算，12-17 已超期）；
  `npm view dsh-scene-presets` 原为 404（包名空闲）。
- **路线 A 完成**：在 browser-skill 的 Chromium（`~/.local/share/dsh-browserskill-chrome`）里
  打开 `npmjs.com/settings/lsl_npm/tokens`（仍保持登录态）→ Generate New Token：
  - 名称 `dsh-scene-presets-publish`
  - **Bypass two-factor authentication (2FA)** 勾选
  - 权限 **Read and write (publish and stage)**、**All packages**
  - 有效期 90 days（页面标示到期 2027-03-17；提示 2027-01 会先被 npm 撤销）
  - 点击 Generate token 时先跳到「Security key」2FA 页，通过后表单提交成功
- **token 落点**：写入 `~/.npmrc`（`chmod 600`；先备份为 `~/.npmrc.bak-*`），
  加 `//registry.npmjs.org/:_authToken=...` 一行。**未进仓库、未打印到对话**。
- **验证**：`npm whoami --registry=https://registry.npmjs.org/` → `lsl_npm`。
- **发布**：`npm publish --registry=https://registry.npmjs.org/ --access public`
  → `+ dsh-scene-presets@1.0.0`（40 files，128.9 kB）。
  - 刚发完 registry 只见 `0.0.0-stage`（「Temporary package placeholder for staged publishing」），
    约 2 分钟后 `1.0.0` 出现、`dist-tags.latest = 1.0.0`（2026-12-17T08:35:45Z）。
    这是新包首次发布时的占位版行为，不是卡住：`npm stage list` 为空。
  - npm 页面 `https://www.npmjs.com/package/dsh-scene-presets` 已显示 1.0.0 Public。
- **后续（未做，留给下一轮）**：
  - 路线 B（web 认证发布）长期未验证；token 在 2027-01 会被撤销，到时改走
    `npm publish` 的 EOTP URL + Windows Edge passkey；
  - `Link with GitHub`（账号设置里）还没点；
  - 插件市场收录 issue（`polang233/dsh-plugin-index`）还没提交。
- **状态**: ✅ 发布成功（1.0.0 在 npm 上）

### P8 追加：提交插件市场收录申请（2026-12-17 16:40）
- 发布成功后走「上架」最后一步：用 ego 浏览器的 GitHub 登录态（lsl-gh）
  在 `polang233/dsh-plugin-index` 提交 `[plugin-add]` issue：
  `https://github.com/polang233/dsh-plugin-index/issues/1170`
  - 标题：`[plugin-add] dsh-scene-presets — 按会话选择 MCP / 技能 / 人设的场景预设`
  - 字段：插件地址 `dsh-scene-presets`；简短说明（场景 = MCP/技能/人设子集，按钮 + `/scene` + 工具）；
    补充信息（1.0.0 / MIT / 已测 0.2.3-alpha.4 与 0.3.0-rc.2 / engines / bundle patch /
    展示元数据 / icon / 无依赖无 postinstall / 认证说明 / 数据落点）
  - 提交前同步刷新了 `market-submission.md` 的旧数据（engines 两项、已测版本、npm 1.0.0），
    并复查了 0.3.0-rc.2 的 `connection` 服务仍无 `requestRejection`（cordis_inspect）。
- 提交后 GitHub API 核实：`state: open`，`user: lsl-gh`，issue #1170。
- **状态**: ✅ 已提交，等维护者审核
