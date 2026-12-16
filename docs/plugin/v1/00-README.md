# dsh-scene-presets · 插件文档线 v1

## 这是什么

一个 DeepSeek Harness（DSH）插件：把「MCP 服务器子集 + 技能子集 + 人设」定义成
一个**场景**，一个会话用一套。解决的是 DSH 默认把**所有** MCP 工具定义和**所有**
技能目录挂到每个会话上、导致每轮请求都背着几十个用不上的工具描述的问题。

场景是**叠加层**，不是 Agent 预设：DSH 的四个原生模式（标准 / PTC / 极简 / 创造）
保持原样，一个会话 = 某个原生模式 + 某个场景。

## 目标（本版本）

1. **面板数据跟随上游**：MCP 服务器、技能库、插件提供的技能变了之后，重新打开
   面板必须看到新状态，而不是关闭前的快照。
2. **开源**：仓库公开，任何人照 README 能装上并配出自己的场景。

## 文档地图

| 文件 | 内容 |
|---|---|
| `01-stale-data.md` | 需求：面板数据不随上游刷新（现象 / 根因 / 方案 / 验收） |
| `02-open-source.md` | 需求：开源到 GitHub（归属 / 内容 / 不进仓库的东西） |
| `03-counts-consistent.md` | 需求：行尾数字与勾选页开关一致（通配符 / 幽灵条目 / 首屏可见性） |
| `04-upstream-truth.md` | 需求：二级页标题与一级页同源；写回按上游对账 |
| `05-skill-negation.md` | 需求：技能白名单支持 `!` 排除语法 |
| `06-scene-gate.md` | 需求：选完自动关面板 / 读会话投影 / 未选时锁住 composer |
| `07-no-preset.md` | 需求：内置「全部」改名「无」；放弃预设=普通切换；会话内可切换 |
| `08-market-prep.md` | 需求：开源上架准备（元数据 / 发布包校验 / 收录申请） |
| `09-scene-state-unknown.md` | 需求：场景状态「未知」不等于「没选」（冷启动不误报「选择场景」） |
| `10-scene-state-self-heal.md` | 需求：会话活着即「已知」，状态自愈不再需要手动选一次；`cua-driver` 归因 |
| `11-gate-service-readiness.md` | 需求：闸门不依赖服务注册顺序与请求返回时序（新建对话必锁、状态自动恢复） |
| `12-slot-inject-contract.md` | 需求：槽位 inject 直接返回 props；`sessions` 依赖注入（部分会话永远 `…`） |
| `plan.md` | 唯一执行计划：P0 修 bug、P1 开源、P2 评审 |
| `worklog/` | 工作日志，一人/机/模型一个文件 |
| `review/` | 阶段评审记录 |
| `BOUNDARY.md` | 边界：能做 / 不能做 / 反复修改史 |
| `DISCIPLINE.md` | 项目纪律（dev-flow 逐字拷贝，禁止改写） |
| `WORKLOG-PROTOCOL.md` | 工作日志协议（dev-flow 逐字拷贝，禁止改写） |

设计说明（为什么这么实现）在上一级：`../../DETAIL.md`。

## 红线索引

| 编号 | 红线 | 出处 |
|---|---|---|
| R1 | 禁止用字符串切割改 JS 文件（曾因此弄坏宿主） | `BOUNDARY.md` B-1 |
| R2 | 场景选择的会话记录必须用官方 `plugin:` 记录类型 | `BOUNDARY.md` B-2 |
| R3 | 颜色/圆角/字号只用宿主主题 token，不写字面值 | `BOUNDARY.md` B-3 |
| R4 | 上游已有的能力直接复用，不另写一套 | `BOUNDARY.md` B-4 |
| R5 | 不引入轮询与写死的刷新间隔 | `BOUNDARY.md` B-5 |
| R6 | 显示的数字必须是能操作的东西的数量 | `BOUNDARY.md` B-7 |

## 接手顺序

`BOUNDARY.md` → 本文件 → `WORKLOG-PROTOCOL.md` §3 → `plan.md` → 对应需求文档。
读完先复述再动手。
