# 边界文件（BOUNDARY）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容。
> 纪律：用户明确允许/禁止、同一问题改 ≥2 次、反复纠正的偏好——当日登记；任何人/机/模型接手必须先读本文件再行动；本文件禁止删除。

## 登记条目

### B-1 禁止用字符串切割改 JS 文件（登记：2026-12-08 · 登记人：lead）

- **能做**: 用 `apply_patch` / `edit` 做定点替换；改动前先 `read` 目标区域
- **不能做**: 用 python/node 脚本按 `s[:s.index(...)]`、正则切段等方式整段重写源文件
- **原因**: 曾用 `s[:s.index('export const name')]` 改 `index.js`，把整个 import 块
  覆盖掉，`join/readdirSync/statSync/watch` 全部变成未定义；重载失败后宿主崩溃，
  桌面主进程的 `sanitizeProfile()` 把 `cordis.patch.yml` 改名、bundles 缩成最小集
- **反复修改史**: 首次登记
- **出处**: 会话 `d7902dd6-3b53-427f-b2f0-eb99bfab7cab` 事故还原

### B-2 会话记录必须用官方 plugin 记录类型（登记：2026-12-08 · 登记人：lead）

- **能做**: `plugin:scene-presets/selected` + `ignorable: true`，经
  `appendPluginRecord` 写入
- **不能做**: 自造事件名（如 `scene/selected`）
- **原因**: DSH 读回会话日志时只认已登记的事件类型；带 `ignorable` 的未知类型才会
  被跳过，否则整个会话打不开。已用官方 `validateStoredEvents` 实测：自造名被拒
  （"refusing to interpret the log"），`plugin:` 名被接受
- **反复修改史**: 首次登记
- **出处**: `index.js` 的 `SCENE_RECORD` 注释

### B-3 外观只用宿主主题 token（登记：2026-12-08 · 登记人：lead）

- **能做**: `--dsw-alias-*` / `--dsw-radius-*` / `--dsw-elevation-*` / `--dsw-focus-ring-*`
- **不能做**: 写死颜色值、圆角像素、阴影
- **原因**: 用户要求「不硬编码」；且浅色/深色主题下写死值必然有一边读不清
- **反复修改史**: 首次登记
- **出处**: `client.js` 顶部注释；`docs/DETAIL.md` 外观一节

### B-4 上游已有能力直接复用（登记：2026-12-08 · 登记人：lead）

- **能做**: 从 `@deepseek-ai/dsh-client-ui-primitives` 取 `Switch`、`MenuSurface`、
  图标、`useDismissOnOutsidePointer`；用 CSS 锚点定位而不是 JS 量坐标
- **不能做**: 自己再画一个开关、再实现一套浮层定位、再写一个下拉材质
- **原因**: 用户反复要求「不重复既有实现」；自绘的开关与 DSH 原生样式不一致，
  已被用户指出过一次
- **反复修改史**: 开关自绘 → 改用 primitives 的 `Switch`（一次）
- **出处**: `package.json` 的 `dsh.client.external`

### B-5 不引入轮询与写死的刷新间隔（登记：2026-12-10 · 登记人：lead）

- **能做**: 在明确的用户动作（打开面板）与明确的浏览器事件（页面重新可见）上刷新
- **不能做**: `setInterval` 轮询、写死毫秒常量、「每隔 N 秒重拉一次」
- **原因**: 用户要求「禁止硬编码」；空闲时也发请求是纯浪费
- **反复修改史**: 首次登记
- **出处**: `01-stale-data.md` §3 方案与取舍

### B-6 技能名按目录名匹配（登记：2026-12-10 · 登记人：lead）

- **能做**: 场景 `skills:` 里写技能**目录名**（如 `腾讯云CloudBase`、`auth-web`）
- **不能做**: 写 `SKILL.md` frontmatter 里的 `name`（如 `cloudbase`、`auth-web-cloudbase`）
- **原因**: 插件按目录名枚举与匹配技能；两者不一致时场景里勾不出来。本机技能主库
  里存在多组这种不一致（CloudBase 那批尤其多）
- **反复修改史**: 首次登记
- **出处**: `docs/DETAIL.md` 「已就绪的场景」一节

### B-7 显示的数字必须是「能操作的东西」的数量（登记：2026-12-10 · 登记人：lead）

- **能做**: 数字取自「白名单 ∩ 真实可用」（`linkedServers` / `linkedSkills`），
  让用户数得出来；列表把已生效的排前面，首屏就能看到自己选了什么
- **不能做**: 拿白名单原文条数当数量（里面可能有 profile 已删除的幽灵名字）；
  拿白名单**模式**条数当技能数（一条 `hmos-*` 命中几十个）
- **原因**: 用户连续两轮报「数字和界面对不上」。数字撒谎比不显示更糟 ——
  用户会开始怀疑整个面板
- **反复修改史**: 技能数从「模式条数」改「Host 命中数」（第一次）→ 开关判定
  也改成命中集、MCP 数改成真实交集、列表按已选优先排序（第二次）→ 二级页分组标题
  也改用同一个数（第三次，前两次只修了一级页行尾）
- **出处**: `03-counts-consistent.md`；`test/counts-consistent.mjs`

### B-8 场景文件不承载「上游已经不存在的名字」（登记：2026-12-10 · 登记人：lead）

- **能做**: 用户明确要求时，删掉场景文件里上游已经不存在的 MCP / 技能条目；
  勾选页存盘时以 `linkedServers` 为基准，让残留条目在第一次编辑时自然消失
- **不能做**: 插件在用户没要求时**主动**改写场景文件（那是用户数据）；拿白名单原文
  长度当面板数字
- **原因**: `03-counts-consistent.md` §4 曾写「不删幽灵条目，那是用户数据」。本轮用户
  明确推翻（「把 yuantoutao 清理干净，playwright 也是」），口径变更为：**可以删，
  但要用户开口**。同时写回基准改成上游交集，否则残留永远清不掉（`04-upstream-truth.md` 缺陷 F）
- **反复修改史**: 「不删」→「用户授权即可删，且写回自动对账」（一次口径变更）
- **出处**: `04-upstream-truth.md` §3

### B-9 「上游」= `mcpManager.list()`，是 DSH 启动时的快照（登记：2026-12-10 · 登记人：lead）

- **能做**: 把 `mcpManager.list()` 当唯一的服务器真相源；对不上时先怀疑「profile 改了没重启」
- **不能做**: 去读 `cordis.patch.yml` 当第二真相源（会与运行态分叉，且等于把配置解析
  逻辑抄一遍）；据此断定「上游已经删了这个服务器」
- **原因**: 本轮实测 —— profile 磁盘文件 10:21:30 修改，DSH 进程 10:21:07 启动，
  于是 `shopping` 在文件里存在、在 `availableServers` 里不存在；`orator` /
  `wechat-devtools` 反过来（文件里 `disabled: true`，运行时仍在）
- **反复修改史**: 首次登记
- **出处**: `04-upstream-truth.md` §3「取舍」

### B-10 场景文件的 `skills:` 支持 `!` 排除前缀（登记：2026-12-12 · 登记人：lead）

- **能做**: `skills: [pinnote-*, "!pinnote-prototype"]`；只有排除项（`["!foo"]`）= 全部减 foo。
  面板关掉一个模式命中的技能时，就写这种排除项
- **不能做**: 再加第二种排除写法（顶层 `exclude:` 键、正则、中间 `*`）—— 排除只有 `!` 前缀这一种
- **原因**: 允许式白名单能一次开一片，却没法关掉其中某一个，用户点开关毫无反应。
  换成排除式会让**新装的 MCP/技能默认全部进入场景**，与用户明确要求相反
- **反复修改史**: 首次登记（技能关不掉这个问题用户提了两轮）
- **出处**: `05-skill-negation.md`

### B-11 场景状态必须走会话投影，不用一次性快照（登记：2026-12-12 · 登记人：lead）

- **能做**: 当前场景读 `sessions.binding(id).session.projections.faceOf('scenePreset')`；
  放弃预设读同形状的 `sceneOptOut`；写回一律 `appendPluginRecord`
- **不能做**: 用 `/api/scene-presets` 返回的 `currentScene` 当唯一真相源（它是宿主内存里的
  快照，重启后页面刚打开时可能还没有活 Agent，于是返回 null，按钮显示「选择场景」）
- **原因**: 用户报「重启后不显示之前的预设」。实测记录与投影缓存都在（`val: "daily"`），
  坏的是读取时机；`agentPreset` 就是走投影显示的，场景没有理由另开一条路
- **反复修改史**: 首次登记
- **出处**: `06-scene-gate.md` §1 B

### B-12 「不使用预设」就是内置「无」，不要再造第二套状态（登记：2026-12-12 · 登记人：lead）

- **能做**: 内置场景 `all` 显示名为「无」，`mcp`/`skills` 均 `undefined`（屏蔽不生效）；
  放弃预设 = 对它做一次普通 `switch`，写 `plugin:scene-presets/selected`
- **不能做**: 再引入 opt-out 之类的独立状态/投影/路由（上一轮就因此出现「同一件事两个概念」）；
  也不要给「无」做勾选页
- **原因**: 用户要求「放弃预设后回退到[无]预设模式」，并指出「全部预设」这个名字误导。
  一个概念一条记录，重启/恢复/兼容全都自动成立
- **反复修改史**: opt-out 独立状态（一次）→ 合并进内置「无」（本次）
- **出处**: `07-no-preset.md`

### B-13 会话运行中允许切换场景（登记：2026-12-12 · 登记人：lead）

- **能做**: 回合进行中调 `switchScene`；`recompute` 走 `agentCtx.tools.restrict(...)`，
  与 DSH 会话内增删/开关 MCP 同类；本轮工具定义不变，下一轮生效
- **不能做**: 以「等回合结束」为由拒绝切换（上一轮那道 `turnBoundaryOf` 拦截已删除）
- **原因**: 用户明确要求与 DSH 行为一致，不必等一轮结束
- **反复修改史**: 有拦截 → 删除（一次）
- **出处**: `07-no-preset.md` §3 D

### B-14 上架材料只写已核实的事实（登记：2026-12-12 · 登记人：lead）

- **能做**: 在市场申请里写「本版 DSH 的 `connection` 服务没有 `requestRejection`，路由默认策略是
  `required`，接口已在宿主认证之后」并附核实方式（`cordis_inspect` / `WebServer.authorize`）
- **不能做**: 为了迎合审核清单去调一个本版本不存在的方法；也不要声称「已通过安全审计」
- **原因**: 审核清单是按较新或通用情况写的；照抄会写出跑不通的代码，或写出不成立的承诺
- **反复修改史**: 首次登记
- **出处**: `08-market-prep.md` §3.3；`market-submission.md`

### B-15 「状态未知」不许当成「没有值」（登记：2026-12-12 · 登记人：lead）

- **能做**: 凡是界面要据以「提示并锁住用户」的状态，都用三态表达
  —— `undefined` = 还不知道 / `null` = 确认没有 / 值 = 确认有；
  宿主把「我知不知道」一并回给客户端（本版是 `currentSceneKnown`）
- **不能做**: 用 `null` 兼表「未知」与「没有」；也不要用「等 N 毫秒还没就绪就当没有」
  这种拿时间猜状态的做法（慢机器会变成长时间误锁）
- **原因**: 冷启动时会话恢复慢，`null` 被读成「没选」，于是先提示「选择场景」并锁输入框，
  随后又自己跳回上次的预设 —— 用户没法判断哪句是真的。同一形态的坑已经踩过一次
  （07 的 `[G4c]`：投影还没跟上时按钮停在「选择场景」）
- **反复修改史**: 两态 `null`（07 修 `[G4c]` 时只补了「先到先得」）→ 三态显式化（本次）
- **出处**: `09-scene-state-unknown.md`

### B-16 会话活着就等于「已知」，不靠事件登记单通道（登记：2026-12-15 · 登记人：lead）

- **能做**: 读会话状态时先看 `ctx.agents.get(sessionId)` —— 有活 Agent 就说明会话已恢复，
  它的场景状态就是「已知」的；`sessions` 没条目就现场 `registerSession()`，
  和 `switchScene` 走同一条登记路径
- **不能做**: 只靠 `agent/created` 事件填充会话表（插件热重载会清空它，而重载前已存在的
  Agent 不会重新 announce）；也不能拿 `sessionProjections.stateOf()` 返回 `undefined`
  当作「日志里没记录」—— 那只表示「投影还没 fold 到这个 Session」
- **原因**: 09 引入三态后这两个洞叠在一起，`currentSceneKnown` 长期为 `false`：
  按钮停在 `…`、新会话不锁输入框，只有手动选过一次才恢复
- **反复修改史**: 只靠事件（缺陷潜伏）→ 补按需登记（本次）；`loggedSceneState` 曾被改成
  「agent 活着即已知」，反向验证证明它被按需登记完全遮住（空断），已回退
- **出处**: `10-scene-state-self-heal.md`

### B-17 MCP 清单以 DSH profile 为准，不越级读 mcp-hub（登记：2026-12-15 · 登记人：lead）

- **能做**: 面板列 `mcpManager.list()` 给出的服务器；新加 MCP 时在
  `~/.dsh/profiles/<profile>/cordis.patch.yml` 补一条 `@deepseek-ai/dsh-mcp-manager/server`
  声明，重启 DSH
- **不能做**: 让插件去读 `/home/lsl/dev/mcp-hub/config.json` 绕过 DSH —— hub 里有、profile
  里没有的服务器（如 `shopping`）在 DSH 里根本挂不上，列出来等于让人勾一个用不了的名字
- **原因**: 用户报「加了 cua-driver 插件没识别」，实际是 profile 里没声明；
  `mcpManager.list()` 读的是 `config.servers.get()` 的实时引用，插件侧没有缓存问题
- **反复修改史**: 首次登记
- **出处**: `10-scene-state-self-heal.md` §3 C

### B-18 不许依赖「服务早就在」「数据早就有」（登记：2026-12-15 · 登记人：lead）

- **能做**: 依赖别的插件提供的服务时用 `ctx.inject([...], cb)` 等它就绪（本仓 `index.js`
  等 `connection`、`client.js` 等 `conversation` 都是这个写法）；服务迟到时用监听集合
  唤醒已挂载组件。界面要据以「锁住用户」的状态，只要**权威源已明确**就立刻落地，
  不等清单、不等其它请求
- **不能做**: 在 `apply()` 里一次性 `get()` 别的插件的服务并长期持有（注册顺序不保证，
  拿不到就静默失效）；也不许用 `store.data === undefined` 这类「数据未到」当早退理由，
  去吞掉一个已经确定的结论
- **原因**: 用户连续两轮报「新建对话不拦截」「会话要切几次才显示场景名」，
  根因都是时序假设：`conversation` 服务迟到 → 闸门永久失效；投影面迟到 → 没人唤醒
- **反复修改史**: 一次性 `get` + 数据未到就早退（两轮未破）→ 改成 inject + 事件驱动（本次）
- **出处**: `11-gate-service-readiness.md`

### B-19 槽位 `inject` 的返回值直接就是组件 props（登记：2026-12-16 · 登记人：lead）

- **能做**: 客户端 `ctx.slots.register({ inject: sessionId => ({ sceneState, sessionList }) }, Component)`
  直接返回要交给组件的业务 props；`hooks` / `keyedHooks` 由渲染器按 `use<Name>` 绑定
- **不能做**: 再包一层 `{ props: { ... } }`（组件只会收到一个叫 `props` 的 prop，业务字段全是 `undefined`）；
  也不要靠一次性 `ctx.get('sessions')` 拿依赖，客户端插件把 `sessions` 写进 `inject` 数组
- **原因**: 用户第三轮报「部分会话打开后插件位置显示省略号」。DSH 0.3.0 的
  `runInject` / `bindInjectSources` 直接把 inject 返回对象的字段展开给组件；旧写法让
  `sceneState` / `sessionList` 永远送不到，投影读取和会话清单订阅全失效，只剩 HTTP 兜底
- **反复修改史**: `{ props: ... }` 旧契约（自初版起潜伏，0.3.0 升级后暴露）→ 直接返回 props（本次）
- **出处**: `12-slot-inject-contract.md`；`dsh-client-ui-renderer/scoped-slots.tsx` 的 `runInject`

### B-20 投影面存在不等于投影值已到达（登记：2026-12-16 · 登记人：lead）

- **能做**: 读会话投影时先看 `face.getSnapshot()` 是否为 `undefined`；`undefined` = 还没 seed = 不知道（显示 `…`、不锁）；
  `null` = 确认没选（显示「选择场景」并锁）
- **不能做**: 把 `faceOf()` 返回了对象当作「已知」——DSH 0.3.0 的 `ProjectionValueStore.faceOf()`
  对任何已绑定会话恒返回面，快照值在基线到达前是 `undefined`
- **原因**: 打开会话的瞬间投影还没 seed，旧写法会先误判成「确认没选」并锁输入框，随后基线到达又跳回场景名，
  违反 B-15 的三态约定
- **反复修改史**: 「面存在即已知」（0.2.x 写法遗留）→ 以快照值是否到达判 known（本次）
- **出处**: `12-slot-inject-contract.md` §3 D；`[K9]`
