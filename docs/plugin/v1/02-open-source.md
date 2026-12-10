# 02-开源到 GitHub（需求与方案）

> 本文件由 dev-flow skill 分发，逐字拷贝使用；仅替换 `<尖括号>` 内容，结构与五段禁止增删。
> 需求文档**禁止**写执行项拆分、进度勾选、过程记录（分别归 plan.md / worklog）。

- **版本**：v1 · **状态**：已定版 · **日期**：2026-12-10 · **作者**：lead（workbuddy-ai）

## 1. 现象

`dsh-scene-presets` 目前只存在于本机工作区：

- 目录不是 Git 仓库（`git status` → `致命错误：不是 Git 仓库`）；
- 没有 LICENSE、没有 README、没有 `.gitignore`；
- 别人无法安装，也无法参与。

## 2. 目标

- 建一个公开的 GitHub 仓库，把插件源码推上去。
- 仓库自解释：任何人照 README 能在自己的 DSH 里装上、配出自己的场景。
- 不把本机的私有内容（profile、场景文件、绝对路径里带用户名的东西）带进仓库。

## 3. 方案与取舍

**仓库归属**：推到本机 GitHub token 所属账号 `lsl-gh`，仓库名 `dsh-scene-presets`，
公开（public）。

**许可证**：MIT。理由：这是 DSH 生态里的一个小插件，MIT 与本仓库依赖的上游
（DSH 自身）惯例一致，且不限制商业使用 —— 选它不需要额外论证。

**仓库内容**：

| 路径 | 内容 |
|---|---|
| `index.js` / `client.js` / `scene-file.js` | 插件本体（Host 半边 / 浏览器半边 / YAML 定点改写） |
| `package.json` | 含 `dsh.client` 段，DSH 据此加载浏览器半边 |
| `cordis.patch.yml` | bundle 补丁，只挂插件本体那一行（`package.json` 的 `dsh.bundle.patch` 指向它） |
| `icon.svg` / `locale/*.json` | 插件列表里的图标与中英文说明 |
| `docs/DETAIL.md` | 设计说明：为什么不注册 Agent 预设、技能目录怎么生成、MCP 怎么裁 |
| `docs/plugin/v1/` | 本项目的 dev-flow 文档线（需求 / 计划 / 纪律 / worklog / 评审 / 边界） |
| `README.md` | 安装、字段说明、内置场景、排障 |
| `LICENSE` | MIT |
| `.gitignore` | 排除 `node_modules`、生成的技能目录、备份文件 |

**不进仓库的东西**：

- `~/.dsh/profiles/desktop/cordis.patch.yml` —— 那是本机的 profile，不是插件的；
- `~/.dsh/scene-presets/*.yaml` —— 用户自己的场景数据；
- `*.bak-*` 备份文件。

注意别把这两份 `cordis.patch.yml` 搞混：**插件目录里那份是仓库的一部分**
（bundle 补丁），`~/.dsh/profiles/desktop/` 里那份才是本机 profile、不进仓库。

**README 里给别人的场景**：把本机在用的三套场景（鸿蒙 / 小程序 / 日常）作为**示例**
写进 README，但不写成插件自带文件 —— 因为它们的 MCP 名字与本机 `mcp-hub` 绑定，
别人照抄会全是无效名字。示例里明确标注「名字换成你自己 profile 里的 serverName」。

**推送方式**：本机没有 `gh` CLI，但 `mcp-hub` 的 `github` MCP 服务有 `lsl-gh` 的
token。仓库创建走 GitHub API，推送走 `git push` + HTTPS（token 由 credential 提供）。

## 4. 不做什么

- 不发 npm 包（DSH 插件目前从本地目录或 git 安装即可）。
- 不写 CI、不加构建步骤 —— 插件是纯 ESM + 一个浏览器 bundle 工厂，没有编译产物。
- 不把本机 profile / 场景文件脱敏后一起提交。
- 不改插件功能（本次只做「暴露」这件事）。

## 5. 验收口径

| 目标 | 判定 |
|---|---|
| 仓库存在且公开 | `GET /repos/lsl-gh/dsh-scene-presets` 返回 200 且 `private: false` |
| 内容完整 | 仓库根目录含 `index.js` `client.js` `scene-file.js` `package.json` `cordis.patch.yml` `icon.svg` `locale/` `README.md` `LICENSE` `.gitignore` `docs/` |
| 无私有内容 | 仓库内不含 `*.bak-*`、`node_modules`、本机 profile、任何 `~/.dsh/scene-presets/*.yaml` |
| 无凭据泄漏 | 全仓扫描不出现 GitHub token、Gitee token、微信开发者工具 Token |
| 本地可复现 | 从仓库重新 clone 到临时目录后 `node --check` 三个 JS 文件全过 |
