# 08-开源与上架（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-12 · **作者**：lead

## 1. 现象

用户：「开源插件到 github，并上架 dsh 插件市场」。

现状：仓库已公开（`lsl-gh/dsh-scene-presets`，MIT，34 个文件），但**包本身还不是可发布状态**：

| 项 | 现状 |
|---|---|
| `package.json` | `private: true` → 拒绝发布；无 `repository` / `homepage` / `bugs` / `keywords` / `author`；无 `engines.dsh` |
| README | 只有从本地链接安装的写法，没有「从插件市场安装」「许可证」 |
| 上架材料 | 没有提交文案；没验证过发布包里的文件清单 |

## 2. 目标

- 仓库可被第三方独立审阅：许可证、`repository` 字段、README 的安装与限制说明齐备。
- 发布包（`npm pack`）里**必然**包含运行所需文件与补丁，且不含机器相关垃圾。
- 上架材料一次成型：一份可直接粘贴的收录申请（含 npm 包名或固定提交 SHA、许可证、`engines.dsh`、已验证的 DSH 版本）。
- 不改任何功能行为。

## 3. 调研到的事实（决定方案的那些）

1. **市场是社区索引**（`https://dshopen.org/index.json`，1672 条），提交入口是
   `github.com/polang233/dsh-plugin-index` 的 issue 模板；索引条目 `source.type = npm`。
2. **收录要求**（来自该仓库 CONTRIBUTING）：
   - `package.json` 声明 `dsh.bundle.patch`，且**补丁文件在发布包里**；
   - 公开源码仓库 + `license` 字段 + 仓库内 LICENSE 文件；
   - **公开的 npm 版本，或一个固定 40 位 GitHub 提交 SHA**（后者也可收录，需维护者核对归档）；
   - 兼容范围写在 `engines.dsh` 里。
   - 提交前先在市场搜重名。
3. **审核高频退回项之一是「本机接口没有接入宿主认证」**。已核实本插件不在此列：
   - 我们的路由走 `connection.fetch.register`，而 `WebServer.authorize()` 对未显式
     声明 `auth` 的路由默认策略是 `required`（取不到 authenticated peer 就 401/503 拒绝）；
   - 本版 DSH（`0.2.3-alpha.4`）的 `connection` 服务**没有** `requestRejection`，
     只有 `admit()` / `authentication`。所以「照文档加 requestRejection」在本版本不存在，
     申请里要写清这一点与上面的默认策略。
4. **包名可用**：`npm view dsh-scene-presets` → 404，未被占用。
5. **本机 npm 未登录**（`npm whoami` → `ENEEDAUTH`），`gh` CLI 未安装。
   → 公开发布需要一个**只属于用户账号**的动作（npm token 或 `npm login`），
   以及一个**用用户身份**开的 issue。这两件事不由我代签。

## 4. 方案与取舍

### 包元数据

补 `repository` / `homepage` / `bugs` / `keywords` / `author` / `engines.dsh: ^0.2.3-alpha.4`，
去掉 `private`，`version` 提到 `1.0.0`（首个公开版本，语义是「功能已定，接口稳定」）。

**取舍**：`engines.dsh` 用**运行中版本**作为下界并按文档要求原样保留预发布后缀；
写成 `^0.2.3` 会拒掉当前的 `0.2.3-alpha.4`，那是文档点名的错误写法。

### 发布包内容

`files` 保持「运行必需 + 详情文档」，`test/` 不进包（需要 DSH 运行时才能跑，
对使用者没有价值）。`LICENSE` / `README` 由 npm 强制包含。

**校验方式**：`npm pack --dry-run` 打清单，逐项对照
`index.js` / `client.js` / `scene-file.js` / `cordis.patch.yml` / `locale/*.json` /
`docs/DETAIL.md` / `icon.svg`。

### README

补「从插件市场安装（Discover → 添加索引源 → 安装）」「许可证 MIT」，
并说明本插件对 DSH 版本的要求。

### 上架路线（**决策点，需用户拍板**）

| 路线 | 需要什么 | 代价 |
|---|---|---|
| A：npm 发布 + 提交 issue | 用户在本机 `npm login`（或给 token），然后我执行 `npm publish`；issue 由用户用自己账号开（或给一个有 issue 权限的 token） | 一次交互；之后每个新版本要重新发 npm |
| B：固定提交 + 提交 issue | 只要一个 40 位 commit SHA + 用户开 issue | 无需 npm；但每个新版本都要重新申请，且市场显示的是 commit 而不是版本号 |

**不做什么**：不代注册账号、不把 npm token 写进仓库或日志、不改用户场景文件。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 元数据可发布 | `npm pkg get private` 为 `true`?（应为空/false）；`npm pkg get engines.dsh` 为 `^0.2.3-alpha.4` |
| 发布包含运行文件 | `npm pack --dry-run` 清单含上述 7 类文件，且不含 `test/` |
| 许可证可核 | `npm pkg get license` 为 `MIT`；仓库根有 `LICENSE`（首行 `MIT License`） |
| 功能无回归 | `node --check` 三文件 + 三条测试退出码 0；插件重载 `applied` |
| 上架材料就绪 | 仓库内有一份可直接粘贴的收录申请（`docs/plugin/v1/market-submission.md`） |
