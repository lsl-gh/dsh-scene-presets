# dsh-scene-presets

给 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）用的**场景预设**插件：
把「MCP 服务器子集 + 技能子集 + 人设」定义成一个**场景**，一个会话用一套。

## 它解决什么问题

DSH 默认把**所有** MCP 服务器的工具定义和**所有**技能目录挂到每个会话上。
十几台服务器、几百个工具、几十个技能的描述一起进每次请求 —— 可一个会话通常只
干一类活，别的工具纯属噪声，全都在烧上下文。

场景让每个会话只为自己那套工具付成本。写鸿蒙的时候不需要微信开发者工具，
写小程序的时候不需要 ArkTS 语言服务。

## 场景不是 Agent 预设

这一点容易误会，先讲清楚：

- DSH 的四个原生模式（标准 / PTC / 极简 / 创造）**保持原样**，本插件不注册任何
  Agent 预设；
- 一个会话 = **某个原生模式 + 某个场景**，两者正交：原生模式决定挂哪些行，
  场景只在其之上做裁剪。

所以装上这个插件不会改变你对原生模式的使用方式。

## 安装

### 从插件市场（推荐）

本插件已发布到 npm，并收录在 [Open Plugin Market](https://dshopen.org/)：

1. DSH → **插件** → **实验性插件** → 打开「自定义插件市场」
2. **插件** → **发现** → **添加索引源** → 粘贴 `https://dshopen.org/index.json`
3. 在「发现」里搜 `scene presets` → **安装**

也可以直接用命令行装：

```bash
dsh plugin --profile desktop add dsh-scene-presets
```

需要 DSH `^0.2.3-alpha.4`（见 `package.json` 的 `engines.dsh`）。

### 从本地目录（开发用）

插件装在 DSH 的 profile 里。把本仓库放到任意目录，然后让 profile 引用它：

```yaml
# $DSH_HOME/profiles/<你的 profile>/cordis.patch.yml
- insert:
    - id: scene-presets
      name: dsh-scene-presets
      config:
        dir: /path/to/dsh-scene-presets   # 不写则用 $DSH_HOME/scene-presets
```

装好后：

- 输入框左边出现**场景按钮**，点开是场景面板；
- 敲 `/scene` 列清单，`/scene <id>` 切当前会话；
- 让 AI 用 `scene_presets` 工具改（`list` / `create` / `update` / `delete` / `export`）。

三个入口写的是同一批文件、走同一组 Host 方法，改完互相能看见，**下一轮生效**。

## 场景文件

放在 `$DSH_HOME/scene-presets/*.yaml`，一个文件一个场景：

```yaml
id: harmony            # 必填。小写字母、数字、连字符。`all` 保留给内置「无」。
name: 鸿蒙开发          # 显示名，默认用 id。
description: ...       # 一句话说明。
order: 10              # 清单里的排序，越小越靠前。
persona: |-            # 替换内置 persona 的 prefix，只影响本场景的会话。
  你是 HarmonyOS 应用开发助手……
mcp: [deveco, arkts-lsp]     # 允许的 MCP 服务器名；不写 = 全部可见；[] = 全不可见。
tools: [read, edit, bash]    # 允许的非 MCP 工具名；不写 = 全部可见。
skills: [hmos-*, dev-flow]   # 技能白名单，尾部 * 是前缀通配；不写 = 全部；[] = 无技能。
                             # 想「开一片、关一个」：写 "!某个技能名"（YAML 里要加引号）。
skillRoots: [~/.dsh/skills]  # 技能来源根；不写则用默认根。
```

三条容易踩的：

1. **`mcp` / `tools` / `skills` 都是白名单**：写进去的才可见。不写 = 全部可见，
   写 `[]` = 一个都不要 —— 这两种语义不同，别混。
2. **`mcp` 里的名字必须和 profile 里 `@deepseek-ai/dsh-mcp-manager/server` 那一行的
   `serverName` 完全一致**。
3. **`skills` 按技能目录名匹配**，不是 `SKILL.md` frontmatter 里的 `name`。
   比如目录叫 `腾讯云CloudBase`、frontmatter 里写 `name: cloudbase`，场景里要写
   `腾讯云CloudBase`。
4. **`skills` 里的 `!` 前缀是排除**，和正模式写在同一个列表里：

   ```yaml
   skills:
     - pinnote-*
     - "!pinnote-prototype"   # 命中 pinnote-*，但不要它
   ```

   只有排除项时（`["!foo"]`）等于「全部减 foo」—— 所以「不写 skills（= 全部）」
   也能从面板上关掉单个技能，不必把上百个名字枚举进文件。

## 示例场景

下面三套是作者本机在用的，**直接抄会全是无效名字** —— 里面的 MCP 名字绑定了
作者自己的 MCP 网关。把它们当模板，把名字换成你自己 profile 里的 `serverName`。

### 鸿蒙开发（对应 DevEco Code 那条链路）

```yaml
id: harmony
name: 鸿蒙开发
description: HarmonyOS / ArkTS 应用开发。
order: 10
persona: |-
  你是 HarmonyOS 应用开发助手，主要用 ArkTS / ArkUI 写代码。
  动手改 .ets 之前先加载对应的 ArkUI 开发技能，不要凭记忆写 API。
mcp:
  - deveco          # DevEco CLI：构建、设备、文档
  - arkts-lsp       # ArkTS 语言服务
  - context7        # 查第三方库文档
  - codebase-memory-mcp
skills:
  - hmos-*
  - deveco-*
  - my-harmony-docs
  - dev-flow
```

### 小程序开发（对应 CodeBuddy 那条链路）

```yaml
id: miniapp
name: 小程序开发
description: 微信小程序开发：开发者工具自动化 + 前端组件库 + 云开发。
order: 20
persona: |-
  你是小程序开发助手，主要写微信小程序（WXML / WXSS / JS / TS）。
  调试优先用微信开发者工具的能力，不要靠猜模拟器状态。
mcp:
  - wechat-devtools # 微信开发者工具（需要本地 IDE 进程在跑）
  - antd
  - nutui
  - cloudbase
  - context7
skills:
  - wechatide-skill
  - miniprogram-development
  - automator
  - debugger
  - compiler
  - typescript
  - ui-design
```

### 日常（轻量）

```yaml
id: daily
name: 日常
description: 日常问答与轻量开发，不挂重型工具链。
order: 30
mcp:
  - anysearch
  - context7
  - scrapling
skills:
  - dev-flow
  - code-review
  - writing-guidelines
```

## 内置场景「无」

清单里永远排第一。`mcp` 与 `skills` 都不设限 —— **屏蔽不生效**，所有 MCP 工具与
全部技能都可用，用来一键恢复完整工具面。它没有磁盘文件，所以不能改名、不能勾选、
不能删除；`all` 这个 id 也保留，自建场景用不了。

**没选预设时输入框是锁的**，会提示先选场景；点「不使用预设」并二次确认后，
会把这个会话切到「无」并记进会话日志 —— 和任何一次普通选择一样能跨重启记住。

**刚启动那几秒不要被误导**：DSH 停久了，会话恢复（重放日志、拉起 Agent）要一会儿。
这段时间插件还读不到这个会话的场景，按钮会先显示 `…` 而不是「选择场景」，
输入框也不会锁 —— 因为「还不知道」和「你没选」是两件事。等会话恢复完，
按钮自己就会显示上次的场景名。

## 导出与分享

面板右上角的下载图标导出一份多文档 YAML（`---` 分隔），每个场景一段。
也能让 AI 导：`scene_presets { action: "export" }`，`ids` 可以只挑几个。

导出的是**语义**而不是磁盘原文，所以：

- 内置「无」没有文件也照样能导；
- `mcp` / `skills` 为「未设置 = 全部可见」时**不写这两个键**，对方装什么 MCP、
  加什么技能都自动包含；写成 `[]` 才是「一个都不要」；
- 多行人设用字面块标量 `|-`，换行原样保留。

拿到的人把每一段存成 `$DSH_HOME/scene-presets/<id>.yaml` 即可。

## 它到底改了什么

### 技能：按场景生成一个只含白名单的目录

每个场景在 `<场景目录>/.skills/<id>/` 下生成一个目录，里面**只有** `skills:`
命中的技能，用软链接指回原技能目录（正文、模板、脚本都照常可读）。会话选定场景
时，在它的 `agent.ctx` 上起一个独立的 `skill-filesystem` fiber：

```yaml
providerName: scene-<id>
includeDefaultRoots: false        # 关键：否则默认根会把全部技能带回来
customSkillDirs: [<上面那个目录>]
watch: false
```

所以技能隔离是文件系统级的：没列出的技能不在目录里，连 frontmatter 都不会被读。

### MCP：不动连接，只裁工具面

MCP 服务器仍由 profile 里的 mcp-manager 全局托管 —— 连接只建一次，多个会话共用。
场景在**会话作用域**上对 `agent.ctx` 调 `ctx.tools.restrict({ deny })`，把不属于
本场景的 `mcp__<server>__*` 从模型可见目录里摘掉。摘掉的是 schema 和调用入口；
连接本身还在，所以切场景不会重连。

### 人设：会话作用域的一段提示词

`persona` 通过 `systemPrompt.section()` 挂在 `agent.ctx` 上，段名用 DSH 内置的
`deployment:persona-prefix`，作用域内最近的注册胜出 —— 只覆盖这个会话。

### 场景选择记在会话日志里

用官方 plugin 记录类型 `plugin:scene-presets/selected`（带 `ignorable`），恢复会话、
fork 都还是那一套。**不能用自造的事件名**：DSH 读回日志只认已登记的类型，否则整个
会话打不开。

## 面板

按钮贴在输入框左边，显示当前会话的场景名；点开的面板贴在按钮**正上方**（上方放
不下才翻到下方），位置由 CSS 锚点定位决定，和 DSH 自己的模型 / 权限下拉同一套
机制，不写任何坐标。

- 点一行 = 直接应用到当前会话（没有单独的「应用」按钮）
- 点行尾箭头 = 进第二层看这个场景的 MCP 与技能
- 从右往左划 = 删除（二次确认）；从左往右划 = 重命名
- 勾选页和新建页的分组标题右侧有「全选 / 取消全选」，只作用于当前可见（被搜索
  筛过）的那一组

所有页面共用一个高度上限，超出部分在列表区滚动。

## 边界

- **只影响插件加载之后创建的会话**，以及显式 `/scene` 切换的会话。
- **切换发生在两轮之间**。回合进行中会拒绝，避免把正在跑的工具抽走。
- **场景不是沙箱**。`mcp` / `tools` / `skills` 只决定模型看得见什么，不是安全边界。
- **场景只能收窄，不能扩容**。profile 里没启用的 MCP、技能库之外的技能，
  场景里勾不出来 —— 总阀关着，小开关开不了。

## 排障

| 症状 | 先看什么 |
|---|---|
| 面板打不开 / 空白 | 浏览器控制台的 `slot entry crashed`；Harness 日志里 `scene-presets:` 开头的行 |
| 面板数据是旧的 | 重开面板会重拉一次；仍不对就查 `GET /api/scene-presets` 返回的内容 |
| 场景没加载上 | `/scene` 列出来的就是活的；只剩内置「无」说明目录里没有可解析的文件 |
| 工具没被裁掉 | `mcp` 里的名字和 profile 中 `serverName` 是否完全一致 |
| 勾了技能但没生效 | 技能名和技能库里的**目录名**是否一致 |
| 会话打不开 | 日志里是否有非 `plugin:` 前缀的自造事件类型 |

## 开发

纯 ESM，没有构建步骤。

```bash
node --check index.js && node --check client.js && node --check scene-file.js
node test/panel-refresh.mjs
# 需要 DSH 桌面运行时（Host 半边 import 了 DSH 的包）：
ELECTRON_RUN_AS_NODE=1 <dsh-desktop> test/counts-consistent.mjs
```

两个回归测试都用最小钩子运行时渲染**真实组件**（不做 DOM、不需要 jsdom）：

- `test/panel-refresh.mjs`：断言「关闭→重开面板会重新拉清单」。把 `client.js`
  里那条刷新 effect 去掉，它以退出码 1 变红。
- `test/counts-consistent.mjs`：断言「行尾数字 = 勾选页里数出来的开关数」。
  期望值来自 Host 的 inventory（独立真相源），「显示为几个开」是从真实渲染出来的
  `Switch` 里数的 —— 不用测试自己的匹配逻辑推，否则就是同义反复。把技能开关
  退回精确匹配，它立刻报 `显示为开 3 → FAIL 差 5`。

| 文件 | 职责 |
|---|---|
| `index.js` | Host 半边：读场景文件、生成技能目录、裁工具面、HTTP 接口、`scene_presets` 工具、`/scene` 命令 |
| `client.js` | 浏览器半边：场景按钮与面板（`window.__ModuleLoader__.load` 工厂） |
| `scene-file.js` | YAML 定点改写（只动指定键，注释与顺序原样保留） |
| `cordis.patch.yml` | bundle 补丁，只挂插件本体那一行 |

项目自身的流程文档在 [`docs/plugin/v1/`](docs/plugin/v1/)：需求、执行计划、纪律、
工作日志、评审、边界。设计说明在 [`docs/DETAIL.md`](docs/DETAIL.md)。

## 许可证

MIT
