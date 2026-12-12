# review — 开源与上架准备（2026-12-12）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容。
> 纪律：评审只放 review/ 目录；结论回灌必须走「需求文档 → plan 条目 → 执行」。

- **评审人**: lead（机器 cachyos-x8664）
- **日期**: 2026-12-12
- **对象**: P8（`08-market-prep.md`）
- **结论**: 准备部分通过；**发布动作受阻**，需用户凭据（见 §4）

## 1. 评审范围与方法

- 调研市场规则（索引、提交入口、收录要求、审核高频退回项），逐条记进需求文档 §3。
- 用运行时事实核对审核清单，而不是照抄清单：
  `cordis_inspect` → `host/Service/connection` 的成员清单，
  以及 `@deepseek-ai/dsh-host-webserver` 里 `authorize()` 的默认策略。
- 发布包用 `npm pack --dry-run` 的实际清单核对，不看 `files` 字段想当然。
- 回归：`node --check` 三文件 + 三条测试。

## 2. 结论与证据

| 结论 | 证据 |
|---|---|
| 元数据可发布 | `npm pkg get` → `license = MIT`、`engines = { dsh: '^0.2.3-alpha.4' }`、`version = 1.0.0`、`private` 为空 |
| 发布包含运行所需文件 | `npm pack --dry-run` 30 个文件、95.6 kB，含 `index.js` `client.js` `scene-file.js` `cordis.patch.yml` `locale/*.json` `docs/DETAIL.md` `icon.svg` `LICENSE` `README.md`；**不含** `test/` |
| 没有引入依赖或构建步骤 | `package.json` 无 `dependencies` / `scripts` / `postinstall` |
| 审核的「本机接口认证」不适用 | `connection` 服务只有 `admit()` / `authentication`，本版**没有** `requestRejection`；`WebServer.authorize()` 对未声明 `auth` 的路由默认 `required`（无 peer → 401/503），路由 handler 不会被调用 |
| 上架材料可直接用 | `docs/plugin/v1/market-submission.md`：插件地址、中英说明、engines、许可证、数据落点、认证说明 |
| 无回归 | 三条测试退出码 0；插件重载 `application: applied` |

## 3. 与审核清单的差异（要主动说明，不硬凑）

CONTRIBUTING 写「通过 `webServer` 注册的接口请用 `connection.requestRejection(req)` 做准入」。
本版 DSH 没有这个方法。若照字面加，代码直接 `TypeError`；若假装加了，就是写不成立的承诺。
所以申请里写明真实机制（默认 `required` 策略 + 路由注册方式），并说明愿意在维护者要求时
按 `connection.authentication` 补显式调用 —— 但那是重复宿主已有的准入判断。

## 4. 遗留：发布动作需要用户身份

本机事实：

```
npm whoami      → ENEEDAUTH（未登录）
gh auth status  → gh 未安装
env             → 无 GITHUB_TOKEN / NPM_TOKEN
```

所以我**不能**代发 npm 包，也**不能**用用户身份开 issue。两条路线：

| 路线 | 用户要做的 | 我再做的 | 代价 |
|---|---|---|---|
| **A. npm 发布** | 本机执行 `npm login`（弹浏览器，登录后凭据留在 `~/.npmrc`）；并给一个能开 issue 的方式（自己点提交，或提供有 `issues:write` 的 token） | `npm publish`；把包名/版本填进申请文案 | 一次交互；以后每个版本都要重新发 npm |
| **B. 固定提交** | 只需在市场 issue 页面点「提交」（文案已备好） | 给出完整 40 位 SHA | 不需要 npm；但每个新版本都要重新申请，市场显示 commit 而非版本号 |

两条路线的前置工作都已完成（包可发布、申请文案就绪）。
