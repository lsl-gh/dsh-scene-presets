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
  也改成命中集、MCP 数改成真实交集、列表按已选优先排序（第二次）
- **出处**: `03-counts-consistent.md`；`test/counts-consistent.mjs`
