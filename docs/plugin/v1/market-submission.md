# 插件市场收录申请（可直接粘贴）

> 提交入口：<https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml>
> 收录要求与审核口径见该仓库 `.github/CONTRIBUTING.md`。本文件只记录**已核实**的事实，
> 不含任何凭据。

## 申请正文（中文）

**插件地址 / Plugin link**

```
dsh-scene-presets
https://github.com/lsl-gh/dsh-scene-presets
```

（npm 包名 `dsh-scene-presets`，已发布 `1.0.0`：https://www.npmjs.com/package/dsh-scene-presets）

**简短说明 / Summary**

> DSH 默认把 profile 里**所有** MCP 服务器的工具定义和所有技能挂到每个会话上。
> 这个插件把「MCP 服务器子集 + 技能子集 + 人设」定义成一个**场景**，一个会话选一套：
> 输入框左边多一个场景按钮，点开可以新建/改名/逐个勾选该场景带哪些 MCP 与技能；
> 也可以 `/scene <id>` 或用 `scene_presets` 工具让 AI 改。切换在会话运行中也能做，
> 下一轮生效。
>
> 选择记在会话自己的日志里（官方 plugin record + 会话投影），所以重启后仍是同一个场景。
> 内置「无」场景 = 屏蔽不生效；没选场景时输入框会提示先选，避免静默按「全部工具」跑。

**补充信息 / Additional details**

- 许可证：MIT（`package.json` 的 `license` 字段 + 仓库根 `LICENSE`）
- 已测试 DSH 版本：`0.2.3-alpha.4`、`0.3.0-rc.2`（Linux x86_64，DSH Desktop）
- `engines.dsh`：`^0.2.3-alpha.4 || ^0.3.0-alpha.1`
- bundle 声明：`dsh.bundle.patch` → `./cordis.patch.yml`，补丁在发布包内
- 展示元数据：`locale/zh.json` / `locale/en.json` 的 `meta.title` / `meta.description` /
  `meta.detail`（详情文档 `docs/DETAIL.md`，16 KB）
- 图标：`icon.svg`（包内相对路径，`exports["./icon"]`）
- 不含 npm 依赖、不含构建步骤、无 postinstall 脚本

**关于「本机接口没有接入宿主认证」这一条（提前说明）**

本插件的两个 HTTP 动作 `/api/scene-presets` 与 `/api/scene-presets/<action>` 通过
`ctx.connection.fetch.register({ path, methods, fetch })` 注册。宿主 `WebServer.authorize()`
对**未显式声明 `auth` 的路由**默认策略是 `required`：取不到 authenticated Peer 时直接
返回 401/503，路由 handler 根本不会被调用。因此这些接口只在宿主认证之后可达。

补充事实：在已测试的两个版本（`0.2.3-alpha.4`、`0.3.0-rc.2`）里，`connection` 服务**没有**
`requestRejection` 方法（只有 `admit(request)` / `authentication.register(provider)`），
所以此处无法按 CONTRIBUTING 的字面写法再加一层。若维护者希望看到显式调用，我们可以
在下一版按 `connection.authentication` 的接口补上，但这属于重复宿主已有的准入判断。

**数据落点**

- 场景文件：`$DSH_HOME/scene-presets/*.yaml`（或插件 `config.dir` 指定的目录），
  由用户自己创建/编辑；插件只做定点改写（保留注释与顺序）
- 生成的技能目录：`<场景目录>/.skills/<场景 id>/`，里面只有**软链接**，删除不影响源技能
- 会话记录：官方 `plugin:scene-presets/selected`，带 `ignorable: true`

## 提交后要留意的

- 新版本需要重新审查；修好被指出的问题后在同一 Issue 回复新版本号或新 SHA。
- 超过 7 天没回复的 Issue 会被关闭，之后可再回复或重新提交。
- 收录后可以把市场徽章放进 README：

```md
[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.org%2Fbadge%2Fdsh-scene-presets.json%3Flang%3Den)](https://dshopen.org/plugins/dsh-scene-presets/)
```
