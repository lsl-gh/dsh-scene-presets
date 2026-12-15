/**
 * dsh-scene-presets — 场景预设。
 *
 * ── 一句话 ──────────────────────────────────────────────────
 *
 * 「仓库」是插件页（装了什么、总开关开没开），「背包」是场景（这一局带哪些
 * MCP 和技能出门）。场景是**叠加层**，不是替代品。
 *
 * ── 三个机制，都用现成的 ────────────────────────────────────
 *
 * 1. **Agent 预设不动**。DSH 的四个原生模式（标准 / PTC / 极简 / 创造）保持
 *    原样，本插件不注册任何 Agent 预设，也不顶替它们。一个会话 =
 *    某个原生模式 + 某个场景，两者正交。
 *
 * 2. **技能**：每个场景在 `<场景目录>/.skills/<id>/` 下生成一个目录，里面
 *    只有 `skills:` 白名单命中的技能（软链接回原技能目录）。会话选了这个
 *    场景，就在它的 `agent.ctx` 上挂官方 `skill-filesystem`，指向这个目录并
 *    关掉默认根 —— 没列出的技能连目录都进不去。复用官方提供者，不自己解析
 *    SKILL.md 的 frontmatter。
 *
 * 3. **MCP**：不动连接。MCP 仍由 profile 的 mcp-manager 全局托管，本插件在
 *    会话作用域对 `agent.ctx.tools.restrict({ deny })`，把不属于场景的
 *    `mcp__<server>__*` 摘掉。切场景不重连。
 *
 * 场景选择记在会话日志（`plugin:scene-presets/selected`），有自己的 `scenePreset` 投影，
 * 所以恢复和 fork 都能读回来 —— 和 `agentPreset` 投影互不干扰。
 *
 * ── 三个入口，同一份数据 ────────────────────────────────────
 *
 * 界面面板、`/scene` 命令、`scene_presets` 工具，读写同一批
 * `~/.dsh/scene-presets/*.yaml`，走同一组 Host 方法。
 */

import { existsSync, readFileSync, readdirSync, statSync, watch } from 'node:fs'
import { mkdir, readdir, rm, stat, symlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { patchSceneText, readSceneText, renderNewScene, renderSceneDocument, writeSceneText } from './scene-file.js'

export const name = 'scene-presets'

/**
 * 硬依赖：工具面裁剪、会话查询、技能清单，以及读会话当前的原生 Agent 预设
 * （界面要显示「这个会话在哪个模式上叠了哪个场景」）。
 */
export const inject = ['tools', 'agents', 'skills', 'agentPresets']


const LOG = 'scene-presets'

/** 场景文件后缀。 */
const SCENE_FILE = /\.(ya?ml|json)$/u

/** `mcp__<serverName>__<tool>` 里的服务名。 */
const MCP_TOOL = /^mcp__([A-Za-z0-9_-]+)__/u

/**
 * 会话日志里「这个会话选了哪个场景」的记录类型。
 *
 * 必须走官方的 plugin record（`plugin:` 前缀 + `ignorable`），不能自造
 * `scene/selected` 这种顶层事件名：DSH 的会话日志读回只认
 * `KNOWN_SESSION_EVENT_TYPES` 里的类型，带 `ignorable` 标记的未知类型才会被
 * 保留并跳过。自造事件写进去，下次打开这个会话就会因为「无法识别的必需事件」
 * 而拒绝重建 —— 这正是把 DSH 弄坏的那类错误。
 */
const SCENE_RECORD = 'plugin:scene-presets/selected'

/**
 * 上一轮用过的「明确放弃预设」记录类型 —— **只读兼容，不再写入**。
 *
 * 放弃预设现在就是选中内置的「无」场景：一条记录、一个概念。保留这个常量
 * 只是为了让上一轮已写下该记录的会话读回时等于「无」，而不是掉回「没有场景」
 * 被闸门挡住。
 */
const SCENE_OPT_OUT = 'plugin:scene-presets/opt-out'

/**
 * 本插件要用的 DSH 安装内模块，按 profile 的安装锚点解析。
 *
 * 插件自己被 link 进 profile，静态 `import` 解析不到 `zod` 和
 * `@deepseek-ai/dsh-session-store`，所以统一走 `makeResolver`。解析不到就让
 * 插件在加载时报错 —— 没有 plugin record API 就无法安全地把场景选择记进
 * 会话日志，宁可暴露出来也不要静默降级成自造事件名。
 */
const shippedModules = (() => {
  let cached
  return ctx => {
    if (cached !== undefined) return cached
    const resolveShipped = makeResolver(ctx)
    const z = resolveShipped.load('zod')?.z ?? resolveShipped.load('zod')?.default
    const store = resolveShipped.load('@deepseek-ai/dsh-session-store')
    if (typeof z?.object !== 'function') throw new Error('找不到 zod，场景选择无法写进会话日志')
    if (typeof store?.appendPluginRecord !== 'function' || typeof store?.pluginRecordOf !== 'function') {
      throw new Error('找不到 @deepseek-ai/dsh-session-store 的 plugin record API，场景选择无法写进会话日志')
    }
    cached = { z, appendPluginRecord: store.appendPluginRecord, pluginRecordOf: store.pluginRecordOf }
    return cached
  }
})()

/**
 * 会话日志里「这个会话选了哪个场景」的投影。
 *
 * 照 DSH 自己的 `agentPreset` 投影写法：`init` 读创建头（场景没有创建头，
 * 所以初始是 null），`apply` 只认上面那条 plugin record。这样恢复或 fork
 * 会话时能读回同一个场景，符合「模型看得见的东西必须能从日志重建」。
 *
 * 场景和 Agent 预设是两个正交的投影：一个会话 = 某个原生模式 + 某个场景。
 */
const makeSceneProjection = modules => {
  const { z } = modules
  /** 校验一条记录；读回时数据来自更早的构建，所以解析失败就退回原状态。 */
  const recordSchema = z.object({ scene: z.string().min(1) }).strict()
  const stateSchema = z.union([z.string(), z.null()])
  return {
    key: 'scenePreset',
    stateSchema,
    init: () => null,
    apply: (state, event) => {
      const record = modules.pluginRecordOf(event)
      // 老的 opt-out 记录 = 选「无」。读成同一个状态，历史会话因此不会被闸门挡住。
      if (record?.type === SCENE_OPT_OUT) return BUILTIN_ALL.id
      if (record?.type !== SCENE_RECORD) return state
      const parsed = recordSchema.safeParse(record.data)
      return parsed.success ? parsed.data.scene : state
    },
    wire: { viewSchema: stateSchema, view: state => state },
    stateVersion: 1,
  }
}

/** 人设 section 名：DSH 内置的部署人设前缀，作用域内最近的注册胜出。 */
const PERSONA_SECTION = 'deployment:persona-prefix'

/** 官方技能提供者插件名：场景的技能白名单复用它，不自己实现。 */
const SKILL_FS_PLUGIN = '@deepseek-ai/dsh-skill-filesystem'

/** 界面读写场景的 HTTP 路由前缀。 */
const ROUTE = '/api/scene-presets'

/**
 * 内置场景「完全」：不裁剪任何东西。
 *
 * `mcp` 与 `skills` 都是 `undefined`，语义就是「全部可见 / 全部可用」——
 * 不需要把当前所有服务器和技能名字枚举进一份文件，那样每装一个新 MCP 就得
 * 手动补一次。它不是磁盘上的文件，所以不能改名、改勾选或删除；id 同时被
 * 保留，用户自建场景不许占用。
 */
const BUILTIN_ALL = Object.freeze({
  id: 'all',
  name: '无',
  description: '不使用预设：屏蔽不生效，所有 MCP 工具与全部技能都可用。',
  order: -100,
  builtin: true,
  mcp: undefined,
  skills: undefined,
})

/** 任何作用域都不许 deny 的保留工具名（PTC 程序入口）。 */
const RESERVED_TOOLS = new Set(['run_code'])

/** 回一个 JSON 响应。 */
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** 等一个异步值，出错当没有。 */
async function safeAsync(read) {
  try {
    return await read()
  } catch {
    return undefined
  }
}

/** 读一个值，出错当没有。 */
function safe(read) {
  try {
    return read()
  } catch {
    return undefined
  }
}

/**
 * 从运行中的安装目录解析一个内置包。
 *
 * 插件自己被 link 进 profile，从它所在目录 require 不到 `@deepseek-ai/*`，
 * 所以统一按 profile 的安装锚点解析。注意 `profileContext.installAnchor`
 * **本身就是 package.json 的路径**，不要再拼一次。
 */
function makeResolver(ctx) {
  const anchors = []
  const profile = safe(() => ctx.get('profileContext'))
  if (typeof profile?.installAnchor === 'string') anchors.push(profile.installAnchor)
  if (typeof process.env.DSH_INSTALL_DIR === 'string' && process.env.DSH_INSTALL_DIR !== '') {
    anchors.push(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  }
  anchors.push(import.meta.url)

  const requires = anchors.map(anchor => {
    try {
      return createRequire(anchor)
    } catch {
      return undefined
    }
  }).filter(Boolean)

  return {
    /** 载入一个内置包。 */
    load(id) {
      for (const req of requires) {
        try {
          return req(id)
        } catch {
          /* 换下一个锚点 */
        }
      }
      return undefined
    },
    /** 解析一个内置包的入口文件绝对路径。 */
    path(id) {
      for (const req of requires) {
        try {
          return req.resolve(id)
        } catch {
          /* 换下一个锚点 */
        }
      }
      return undefined
    },
  }
}

/**
 * Harness home：优先问内置的 `@deepseek-ai/dsh-home-paths`（它认得 `--home`、
 * `DSH_HOME` 和平台默认值），解析不到才退回环境变量与 `~/.dsh`。
 */
function harnessHome(resolveShipped) {
  const mod = resolveShipped.load('@deepseek-ai/dsh-home-paths')
  const resolved = typeof mod?.resolveDshHome === 'function' ? safe(() => mod.resolveDshHome()) : undefined
  return resolved ?? process.env.DSH_HOME ?? join(homedir(), '.dsh')
}

/** 默认场景目录：`$DSH_HOME/scene-presets`。 */
function defaultSceneDir(resolveShipped) {
  return join(harnessHome(resolveShipped), 'scene-presets')
}

/**
 * 用 Loader 自己的 YAML 方言解析。
 *
 * 不能直接拿 `yaml` 包解：预设行里可能有 `!!js` 表达式（`disabled: !!js ...`、
 * 自定义技能目录的 `!!js process.getBuiltinModule(...)`），那是**要交给 Loader
 * 求值的节点**，不是字符串。`@deepseek-ai/cordis-plugin-include` 的
 * `parseEntryYaml` 就是读 profile / bundle 补丁的那一支，用它解析预设文档和
 * 场景文件，`!!js` 会变成 `{ __jsExpr }` 节点原样传下去。
 */
function makeYaml(resolveShipped) {
  const mod = resolveShipped.load('@deepseek-ai/cordis-plugin-include')
  if (mod === undefined || typeof mod.parseEntryYaml !== 'function') return undefined
  return { parse: text => mod.parseEntryYaml(text) }
}

/** 读一个场景文件。 */
function readSceneFile(path, yaml) {
  const text = readFileSync(path, 'utf8')
  const raw = path.endsWith('.json') ? JSON.parse(text) : yaml.parse(text)
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('顶层必须是一个映射')
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (id === '') throw new Error('缺少 id')
  if (!/^[a-z0-9][a-z0-9-]*$/u.test(id)) throw new Error(`id "${id}" 只能用小写字母、数字和连字符`)
  return {
    id,
    name: typeof raw.name === 'string' && raw.name !== '' ? raw.name : id,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    order: Number.isFinite(raw.order) ? raw.order : undefined,
    persona: typeof raw.persona === 'string' ? raw.persona : undefined,
    /** 允许的 MCP 服务器名；undefined = 不限制。 */
    mcp: Array.isArray(raw.mcp) ? raw.mcp.map(String) : undefined,
    /** 允许的非 MCP 工具名；undefined = 不限制。 */
    tools: Array.isArray(raw.tools) ? raw.tools.map(String) : undefined,
    /** 技能白名单（支持尾部 *）；undefined = 全部技能，[] = 不要技能。 */
    skills: Array.isArray(raw.skills) ? raw.skills.map(String) : undefined,
    /** 技能根目录；省略用内置默认。 */
    skillRoots: Array.isArray(raw.skillRoots) ? raw.skillRoots.map(String) : undefined,
    file: path,
  }
}

/** 目录里所有场景文件。 */
function sceneFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter(entry => SCENE_FILE.test(entry))
    .map(entry => join(dir, entry))
    .filter(path => {
      try {
        return statSync(path).isFile()
      } catch {
        return false
      }
    })
    .sort()
}

/**
 * 场景的技能目录：`<场景目录>/.skills/<场景 id>/`。
 *
 * 用点开头，免得被 `sceneFiles()` 当成场景文件（它只看 `*.yaml|*.json`，
 * 但点目录也更清楚：这是插件生成的，不是用户写的）。
 */
function skillsDirFor(sceneDir, scene) {
  return join(sceneDir, '.skills', scene.id)
}

/** 技能来源根，顺序即优先级（先出现的赢）。 */
function skillSourceRoots(resolveShipped) {
  const home = harnessHome(resolveShipped)
  const agentsHome = process.env.DSH_AGENTS_HOME ?? join(homedir(), '.agents')
  return [
    join(home, 'skills'),
    join(agentsHome, 'skills'),
    join(process.cwd(), '.dsh', 'skills'),
    join(process.cwd(), '.agents', 'skills'),
  ]
}

/** 是不是「这个路径没有 / 读不了」这类可跳过的文件系统错误。 */
function isAbsent(error) {
  const code = error?.code
  return code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR'
    || code === 'EACCES' || code === 'EPERM' || code === 'ELOOP'
}

/**
 * 把一组模式（尾部 `*` = 前缀通配）编成判定函数。
 * 空列表 = 一个都不匹配，这是 `skills: []`（不要技能）的语义。
 */
function makePatternMatcher(patterns) {
  const exact = new Set()
  const prefixes = []
  for (const entry of patterns) {
    const pattern = String(entry)
    if (pattern.endsWith('*')) prefixes.push(pattern.slice(0, -1))
    else exact.add(pattern)
  }
  return name => exact.has(name) || prefixes.some(prefix => name.startsWith(prefix))
}

/**
 * 技能名是否命中白名单。
 *
 * 白名单里 `!` 开头的一条是**排除**，与正模式写在同一个列表里：
 *
 *   skills: [pinnote-*, "!pinnote-prototype"]
 *
 * 四种形态（正 = 正向模式，负 = 排除项）：
 *
 *   正 有 / 负 无 → 命中任一正
 *   正 有 / 负 有 → 命中正且不命中负
 *   正 无 / 负 有 → **全部减负**（等价「未设置」+ 少量排除）
 *   正 无 / 负 无 → 一个都不要（`skills: []` 保持原义）
 *
 * 第三行是必须的：否则「不设置 = 全部」时想关掉某一个，就只能把上百个名字
 * 全枚举进文件，那正是用户反对的硬编码。
 */
function makeSkillMatcher(allow) {
  if (allow === undefined) return () => true
  const positives = []
  const negatives = []
  for (const entry of allow) {
    const text = String(entry)
    if (text.startsWith('!')) {
      const name = text.slice(1)
      if (name !== '') negatives.push(name)
    } else {
      positives.push(text)
    }
  }
  const positive = positives.length === 0
    ? (negatives.length === 0 ? () => false : () => true)
    : makePatternMatcher(positives)
  const negative = makePatternMatcher(negatives)
  return name => positive(name) && !negative(name)
}

/**
 * 为场景生成技能目录：只放白名单技能的软链接。
 *
 * 每次 reload 重建，所以改了 `skills:` 或主库加了技能都能立刻反映。
 * 单个技能建链失败只警告 —— 断链的技能本来也用不了。
 *
 * @param dir 目标目录。
 * @param allow 白名单；undefined = 全部。
 * @param roots 技能来源根，顺序即优先级。
 * @returns 实际链进去的技能名。
 */
async function materializeSkills(dir, allow, roots) {
  await rm(dir, { recursive: true, force: true })
  if (allow !== undefined && allow.length === 0) return []
  const match = makeSkillMatcher(allow)
  const linked = new Map()
  for (const root of roots) {
    let entries
    try {
      entries = await readdir(root, { withFileTypes: true })
    } catch (error) {
      // 只有「根目录不存在 / 不可读」才当成没技能；别的错误要冒出来。
      if (isAbsent(error)) continue
      throw error
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const source = join(root, entry.name)
      let target
      try {
        const info = await stat(source)
        if (info.isDirectory()) {
          if (!(await stat(join(source, 'SKILL.md'))).isFile()) continue
          target = source
        } else if (info.isFile() && extname(entry.name) === '.md') {
          target = source
        } else {
          continue
        }
      } catch (error) {
        // 断链、缺 SKILL.md、权限不足：跳过这一个技能，不影响别的。
        if (isAbsent(error)) continue
        throw error
      }
      // 目录包的名字取自目录名，单文件取自文件名；先按它过滤，
      // 免得把没命中的技能也链进来。
      const name = entry.name.replace(/\.md$/u, '')
      if (!match(name) || linked.has(name)) continue
      linked.set(name, target)
    }
  }
  if (linked.size === 0) return []
  await mkdir(dir, { recursive: true })
  for (const [name, target] of linked) {
    try {
      await symlink(target, join(dir, name), 'dir')
    } catch (error) {
      // 单文件技能要按文件链，`dir` 类型会失败。
      try {
        await symlink(target, join(dir, name))
      } catch {
        throw error
      }
    }
  }
  return [...linked.keys()].sort()
}

/**
 * 一个会话应该看不见哪些工具。
 *
 * 判断依据是**这个会话见过**的全部工具名（累计集合），而不是当前可见集合：
 * restrict 之后被 deny 的名字会从可见集合里消失，用可见集合算会把它们当成
 * 「本来就没有」而放回来，deny 也会每轮抖动。累计集合只增不减，所以同一套
 * 场景永远算出同一份 deny —— 这是幂等的前提。
 *
 * @param scene 会话当前场景，或 undefined（不裁剪）。
 * @param known 会话见过的全部工具名。
 * @returns 需要 deny 的名字（排好序，便于比较）。
 */
function denyFor(scene, known) {
  if (scene === undefined) return []
  const deny = new Set()
  for (const tool of known) {
    if (RESERVED_TOOLS.has(tool)) continue
    const mcp = MCP_TOOL.exec(tool)
    if (mcp !== null) {
      if (scene.mcp !== undefined && !scene.mcp.includes(mcp[1])) deny.add(tool)
      continue
    }
    if (scene.tools !== undefined && !scene.tools.includes(tool)) deny.add(tool)
  }
  return [...deny].sort()
}

export function apply(ctx, config = {}) {
  const resolveShipped = makeResolver(ctx)
  const sceneDir = typeof config.dir === 'string' && config.dir !== ''
    ? (isAbsolute(config.dir) ? config.dir : resolve(config.dir))
    : defaultSceneDir(resolveShipped)
  const yaml = makeYaml(resolveShipped)
  const skillRoots = skillSourceRoots(resolveShipped)

  /** id → 场景定义。 */
  const scenes = new Map()
  /** 会话 id → 工具面状态。 */
  const sessions = new Map()

  let watcher
  let reloadTimer
  let closed = false

  const log = message => ctx.logger.info(`${LOG}: ${message}`)
  const warn = message => ctx.logger.warn(`${LOG}: ${message}`)

  /** 读全部场景文件；单个文件坏了只警告。 */
  const loadScenes = () => {
    if (yaml === undefined) {
      warn('找不到 yaml 模块，场景无法加载')
      return []
    }
    const loaded = []
    for (const file of sceneFiles(sceneDir)) {
      try {
        loaded.push(readSceneFile(file, yaml))
      } catch (error) {
        warn(`${file} 解析失败：${error.message}`)
      }
    }
    return loaded
  }

  /**
   * 会话当前场景定义。
   *
   * 场景**不是** Agent 预设 —— DSH 的四个原生模式（标准 / PTC / 极简 / 创造）
   * 才是预设，场景是在它们之上再叠一层 MCP 与技能的裁剪。所以场景选择记在
   * 会话自己的日志里（`plugin:scene-presets/selected`），和预设互不干扰：
   * 一个会话 = 某个原生模式 + 某个场景。
   */
  const sceneOf = sessionId => {
    const state = sessions.get(sessionId)
    return state?.sceneId === undefined ? undefined : scenes.get(state.sceneId)
  }

  /**
   * 把一个场景的技能层挂到会话上。
   *
   * 做法是复用官方的 `skill-filesystem`：它是个普通 Cordis 插件，可以在任意
   * 作用域上 apply。挂到 `agent.ctx` 上时它只给这个会话提供技能，指向按场景
   * 生成的白名单目录，并且关掉默认根 —— 所以没勾的技能连目录都进不去。
   *
   * 这样不必自己解析 SKILL.md 的 frontmatter，也就没有重复实现。
   */
  const mountSkills = (sessionId, state, scene) => {
    // 场景没变就不动。
    if (state.skillsFor === scene?.id) return
    state.skillsFor = scene?.id
    const wanted = scene?.id
    /**
     * 串行化装卸。
     *
     * Cordis 的卸载是异步的：连续切两次场景时，上一个 fiber 可能还没收完，
     * 新的提供者就要用同一个名字注册进同一层，会直接抛「重名」。所以每次
     * 装卸都接到同一条链上排队，并记住此刻想要的场景，轮到执行时发现又变了
     * 就跳过 —— 既不重名，也不会把过期的场景挂上去。
     */
    state.skillsChain = (state.skillsChain ?? Promise.resolve())
      .then(async () => {
        await state.disposeSkills?.()
        state.disposeSkills = undefined
        if (state.disposed || state.skillsFor !== wanted) return
        if (scene === undefined || scene.skillsDir === undefined) return
        const agent = safe(() => ctx.agents.get(sessionId))
        const agentCtx = agent?.ctx
        if (agentCtx === undefined) return
        const plugin = resolveShipped.load(SKILL_FS_PLUGIN)
        if (plugin === undefined) {
          warn('找不到 skill-filesystem 插件，场景技能无法挂载')
          return
        }
        // 在 agent 作用域上起一个独立 fiber：它注册的提供者只属于这个会话，
        // 而且回收时只收这一个 fiber —— 绝不能调 `agentCtx.dispose()`，那会把
        // 整个 agent 的上下文拆掉。
        const fiber = agentCtx.plugin(plugin, {
          providerName: `scene-${scene.id}`,
          includeDefaultRoots: false,
          customSkillDirs: [scene.skillsDir],
          watch: false,
        })
        state.disposeSkills = () => safe(() => fiber.dispose())
      })
      .catch(error => warn(`会话 ${sessionId} 挂载场景技能失败：${error.message}`))
  }

  /**
   * 把场景的人设挂到会话上。
   *
   * 用官方的 `systemPrompt.section()`：它按作用域分层，最近的注册胜出，所以
   * 挂在 `agent.ctx` 上就只覆盖这个会话的人设，部署默认值不受影响。段名用
   * DSH 内置的 `deployment:persona-prefix`，正好顶掉默认人设。
   */
  const mountPersona = (sessionId, state, scene) => {
    const wanted = scene?.persona
    if (state.personaFor === wanted) return
    state.personaFor = wanted
    state.disposePersona?.()
    state.disposePersona = undefined
    if (wanted === undefined || wanted === '') return
    const agent = safe(() => ctx.agents.get(sessionId))
    const agentCtx = agent?.ctx
    if (agentCtx === undefined) return
    const prompt = safe(() => agentCtx.get('systemPrompt'))
    if (prompt === undefined) return
    try {
      state.disposePersona = prompt.section({
        name: PERSONA_SECTION,
        // 位置问官方要，不写死数字：这样和 DSH 自己的排序保持一致。
        order: prompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
        text: wanted,
      })
    } catch (error) {
      warn(`会话 ${sessionId} 挂载场景人设失败：${error.message}`)
    }
  }

  /**
   * 把会话的工具面调整到它的场景。
   *
   * `known` 只增不减地记着这个会话见过的工具名，deny 从它算：
   *  - restrict 之后被 deny 的名字从可见集合里消失了，用可见集合算会把它们
   *    当成「本来就没有」而放回来，deny 会随每次 `tools/change` 抖动；
   *  - 累计集合稳定，所以同一套场景永远算出同一份 deny，signature 比较才能
   *    真正止住 `restrict → tools/change → restrict` 的回环。
   */
  const recompute = (sessionId, state) => {
    if (state.disposed) return
    const agent = safe(() => ctx.agents.get(sessionId))
    const agentCtx = agent?.ctx
    if (agentCtx === undefined) return
    for (const definition of safe(() => ctx.tools.getAll(agentCtx)) ?? []) state.known.add(definition.name)
    for (const definition of safe(() => ctx.tools.getAll()) ?? []) state.known.add(definition.name)
    const scene = sceneOf(sessionId)
    mountSkills(sessionId, state, scene)
    mountPersona(sessionId, state, scene)
    const deny = denyFor(scene, state.known)
    const signature = deny.join('\n')
    if (signature === state.signature) return
    state.dispose?.()
    state.dispose = undefined
    state.signature = signature
    if (deny.length === 0) return
    try {
      state.dispose = agentCtx.tools.restrict({ deny })
    } catch (error) {
      warn(`会话 ${sessionId} 工具裁剪失败：${error.message}`)
    }
  }

  /** 延迟重算（tools/change 可能连发）。 */
  const scheduleRecompute = sessionId => {
    const state = sessions.get(sessionId)
    if (state === undefined || state.timer !== undefined) return
    state.timer = setTimeout(() => {
      state.timer = undefined
      recompute(sessionId, state)
    }, 50)
  }

  /** 重新读盘并重新注册全部场景。 */
  const reload = async () => {
    if (closed) return
    const loaded = loadScenes()
    const seen = new Set()
    const duplicated = new Set()
    for (const scene of loaded) {
      if (seen.has(scene.id)) duplicated.add(scene.id)
      seen.add(scene.id)
    }
    const effective = loaded.filter(scene => {
      if (duplicated.has(scene.id)) {
        warn(`场景 id 重复，只保留第一个：${scene.id}`)
        return false
      }
      return true
    })

    scenes.clear()
    // 内置「完全」永远在列，且排在最前；用户文件不许占用它的 id。
    scenes.set(BUILTIN_ALL.id, BUILTIN_ALL)
    for (const scene of effective) {
      if (scene.id === BUILTIN_ALL.id) {
        warn(`场景 id "${BUILTIN_ALL.id}" 是内置「完全」保留的，跳过 ${scene.file}`)
        continue
      }
      scenes.set(scene.id, scene)
    }

    // 场景不再是 Agent 预设：不再注册到 agentPresets，四个原生模式原样保留。
    // 每个场景只需要准备好自己的技能目录，会话用哪个场景就挂哪个目录。
    for (const scene of effective) {
      // 内置「完全」不裁剪，也就没有自己的技能目录：`skills: undefined` 就是
      // 全部技能，走预设自己的技能集，不需要再链一遍。
      if (scene.id === BUILTIN_ALL.id) continue
      try {
        const skillsDir = skillsDirFor(sceneDir, scene)
        const linked = await materializeSkills(skillsDir, scene.skills, scene.skillRoots ?? skillRoots)
        scene.skillsDir = skillsDir
        scene.linkedSkills = linked
        if (scene.skills !== undefined && linked.length === 0) {
          warn(`场景 ${scene.id} 的技能白名单一个都没匹配到：${scene.skills.join(', ')}`)
        }
      } catch (error) {
        warn(`场景 ${scene.id} 准备失败：${error.message}`)
        scenes.delete(scene.id)
      }
    }

    // 清掉已不存在场景留下的技能目录：删场景 / 改 id 之后，`.skills/<旧 id>/`
    // 会一直躺在那里。它只是软链集合，删掉不影响任何源技能。
    try {
      const live = new Set(effective.map(scene => scene.id))
      const root = join(sceneDir, '.skills')
      for (const entry of await readdir(root, { withFileTypes: true })) {
        if (live.has(entry.name)) continue
        await rm(join(root, entry.name), { recursive: true, force: true })
      }
    } catch (error) {
      if (!isAbsent(error)) warn(`清理过期技能目录失败：${error.message}`)
    }
    log(`场景就绪：${[...scenes.keys()].join(', ') || '（空）'}`)
    // 场景集合变了，已有会话的工具面要按新定义重算。
    for (const [id, state] of sessions) {
      state.signature = undefined
      recompute(id, state)
    }
  }


  /** 场景清单文本。 */
  const describeAll = () => {
    if (scenes.size === 0) return `场景目录 ${sceneDir} 里还没有场景`
    const rows = [...scenes.values()].map(scene => {
      const mcp = scene.mcp === undefined ? '全部 MCP' : (scene.mcp.join(', ') || '无 MCP')
      const skills = scene.skills === undefined ? '全部技能' : (scene.skills.join(', ') || '无技能')
      return `· ${scene.id}　${scene.name}　—　${mcp}；${skills}`
    })
    return `场景目录 ${sceneDir}\n\n${rows.join('\n')}\n\n用 /scene <id> 切换。`
  }

  // ── 场景编辑（界面与 AI 共用） ──────────────────────────────
  //
  // 界面走 HTTP 路由，AI 走 tool，两边都调这一组方法，所以「改一个场景」
  // 只有一份实现。写盘后靠文件监听自动重载，下一轮就生效。

  /** 场景清单 + 可选的 MCP 服务器 + 可选的技能。 */
  const inventory = async sessionId => {
    const servers = []
    const manager = safe(() => ctx.get('mcpManager'))
    for (const entry of safe(() => manager?.list()) ?? []) {
      // status 是 `{ state: 'connected' | 'disabled' | ... }`。
      const status = entry.status
      const state = typeof status === 'string'
        ? status
        : status !== null && typeof status === 'object' && typeof status.state === 'string'
          ? status.state
          : ''
      servers.push({ name: entry.name, state, configured: entry.configured === true })
    }
    // 场景白名单要和这份名单求交集：白名单里可能残留已经从 profile 删掉的名字。
    const serverNames = new Set(servers.map(server => server.name))
    const skills = []
    for (const root of skillRoots) {
      let entries
      try {
        entries = await readdir(root, { withFileTypes: true })
      } catch (error) {
        if (isAbsent(error)) continue
        throw error
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const path = join(root, entry.name)
        try {
          const info = await stat(path)
          if (info.isDirectory()) {
            if (!(await stat(join(path, 'SKILL.md'))).isFile()) continue
          } else if (!(info.isFile() && extname(entry.name) === '.md')) {
            continue
          }
        } catch (error) {
          if (isAbsent(error)) continue
          throw error
        }
        const name = entry.name.replace(/\.md$/u, '')
        if (!skills.includes(name)) skills.push(name)
      }
    }
    skills.sort()
    // 有些技能不来自文件系统（内置插件、运行时注册），它们不受场景白名单控制。
    // 一起列出来并标记，界面才不会让人以为勾掉就没了。
    const fixed = []
    const snapshot = await safeAsync(() => ctx.skills?.snapshot?.())
    for (const summary of snapshot?.skills ?? []) {
      if (typeof summary.name === 'string' && !skills.includes(summary.name)) fixed.push(summary.name)
    }
    fixed.sort()
    servers.sort((left, right) => left.name.localeCompare(right.name))
    // 这个会话当前用的场景（界面要标出「当前」）。
    //
    // 这里是**三态**，不是两态：
    //   undefined = 还不知道（会话没登记、日志也读不回 —— 冷启动恢复慢时就是这段）
    //   null      = 确认没选
    //   string    = 已选
    //
    // 不能把「还不知道」压成 null。压了界面就只能把它读成「没选」，于是先提示
    // 「选择场景」并锁住输入框，等会话恢复完再自己跳回上次的预设 —— 用户没法
    // 判断哪一句是真的。所以把「我知不知道」一并说出去，让界面自己决定。
    let currentScene
    let currentSceneKnown = false
    if (sessionId !== undefined) {
      let registered = sessions.get(sessionId)
      // 会话活着但还没登记（插件热重载之后的老会话、或 `agent/created` 没赶上）：
      // 现场登记，和 `switchScene` 走同一条路径。不补这一步，这些会话在界面上
      // 会永远停在「…」且不锁输入框 —— 而它们其实是可以回答的。
      if (registered === undefined && safe(() => ctx.agents.get(sessionId)) !== undefined) {
        registered = registerSession(sessionId)
      }
      if (registered !== undefined) {
        // 登记过就算已知：`sceneId` 为空就是「确认没选」。
        currentScene = registered.sceneId ?? null
        currentSceneKnown = true
      } else {
        // 还没登记（插件热重载后页面还挂着老会话）：回读日志。
        // 读得回才算已知；读不回仍然是「还不知道」。
        const logged = loggedSceneState(sessionId)
        currentScene = logged.sceneId
        currentSceneKnown = logged.known
      }
    }
    // 会话的 Agent 预设：场景叠在它之上，界面要显示出来才不让人误会。
    const agentPreset = sessionId === undefined
      ? undefined
      : safe(() => ctx.agentPresets.presetForSession(safe(() => ctx.agents.get(sessionId))?.session))
    return {
      sceneDir,
      currentScene: currentScene ?? null,
      currentSceneKnown,
      agentPreset: agentPreset ?? null,
      servers,
      skills,
      fixedSkills: fixed,
      scenes: [...scenes.values()].map(scene => ({
        id: scene.id,
        name: scene.name,
        description: scene.description,
        order: scene.order,
        mcp: scene.mcp,
        skills: scene.skills,
        /**
         * 实际链进来的技能名。
         *
         * `skills` 是白名单**模式**（可能带 `*`），拿它数个数会骗人 ——
         * `hmos-*` 是一条模式，命中的却是几十个技能。界面要显示真实数量，
         * 所以这里把 materialize 的结果一并给出。
         */
        linkedSkills: scene.linkedSkills,
        /**
         * 白名单里**profile 真的配了**的 MCP 服务器名。
         *
         * `mcp` 是白名单原文，可能残留已经从 profile 删掉的名字（用户改 profile
         * 时不会回头改场景文件）。那些名字界面上根本没有开关可点，按 `mcp.length`
         * 显示数字就是在撒谎。这里和 `linkedSkills` 对称：Host 算好真实交集，
         * 客户端只负责显示。
         */
         linkedServers: scene.mcp === undefined || scene.mcp === null
           ? undefined
           : scene.mcp.filter(name => serverNames.has(name)),
        file: scene.file,
        /** 内置场景不可改名、改勾选或删除。 */
        builtin: scene.builtin === true,
      })),
    }
  }

  /** 把场景 id 变成文件名。 */
  const fileFor = id => join(sceneDir, `${id}.yaml`)

  /** 校验场景 id。 */
  const checkId = id => {
    const text = typeof id === 'string' ? id.trim() : ''
    if (text === '') throw new Error('场景 id 不能为空')
    if (!/^[a-z0-9][a-z0-9-]*$/u.test(text)) throw new Error('场景 id 只能用小写字母、数字和连字符')
    return text
  }

  /** 写盘后立刻重载，不用等文件监听的去抖。 */
  const saveAndReload = async () => {
    await reload()
    return inventory()
  }

  /** 新建场景。 */
  const createScene = async input => {
    const id = checkId(input.id)
    if (id === BUILTIN_ALL.id) throw new Error(`"${BUILTIN_ALL.id}" 是内置场景「${BUILTIN_ALL.name}」的 id，换一个`)
    if (scenes.has(id)) throw new Error(`场景 ${id} 已经存在`)
    const file = fileFor(id)
    if (existsSync(file)) throw new Error(`${file} 已经存在`)
    await mkdir(sceneDir, { recursive: true })
    const name = typeof input.name === 'string' && input.name.trim() !== '' ? input.name.trim() : id
    writeSceneText(file, renderNewScene({
      id,
      name,
      ...(typeof input.description === 'string' && input.description !== '' ? { description: input.description } : {}),
      mcp: Array.isArray(input.mcp) ? input.mcp.map(String) : [],
      skills: Array.isArray(input.skills) ? input.skills.map(String) : [],
    }))
    return saveAndReload()
  }

  /** 改场景：改名、改说明、改 MCP、改技能。 */
  const updateScene = async (id, patch) => {
    const scene = scenes.get(checkId(id))
    if (scene === undefined) throw new Error(`没有场景 ${id}`)
    if (scene.builtin === true) throw new Error(`「${scene.name}」是内置场景，不能修改`)
    const changes = {}
    if (typeof patch.name === 'string' && patch.name.trim() !== '') changes.name = patch.name.trim()
    if (typeof patch.description === 'string') changes.description = patch.description
    if (Array.isArray(patch.mcp)) changes.mcp = patch.mcp.map(String)
    if (Array.isArray(patch.skills)) changes.skills = patch.skills.map(String)
    if (Object.keys(changes).length === 0) return inventory()
    writeSceneText(scene.file, patchSceneText(readSceneText(scene.file), changes))
    return saveAndReload()
  }

  /** 删除场景。 */
  const deleteScene = async id => {
    const scene = scenes.get(checkId(id))
    if (scene === undefined) throw new Error(`没有场景 ${id}`)
    if (scene.builtin === true) throw new Error(`「${scene.name}」是内置场景，不能删除`)
    await rm(scene.file, { force: true })
    return saveAndReload()
  }

  /**
   * 把场景导出成可分享的 YAML 文档。
   *
   * 导出的是**语义**而不是磁盘原文：内置「全部」没有文件，`mcp` / `skills`
   * 为 undefined 时也不写这两个键（= 全部可见），这样对方拿到之后装什么
   * MCP、加什么技能都自动包含，不需要跟着改文件。
   *
   * 不给 `ids` 就是全部场景，用 `---` 分隔成一份多文档 YAML，可以整份存下来
   * 再拆开，也可以直接喂给 AI 让它照着配。
   *
   * @param ids 要导出的场景 id；省略或空数组表示全部。
   * @returns 一份 YAML 文本。
   */
  const exportScenes = ids => {
    const wanted = ids === undefined || ids.length === 0
      ? [...scenes.values()]
      : ids.map(id => {
          const scene = scenes.get(checkId(id))
          if (scene === undefined) throw new Error(`没有场景 ${id}`)
          return scene
        })
    if (wanted.length === 0) throw new Error('还没有场景可以导出')
    return wanted.map(scene => renderSceneDocument(scene)).join('---\n\n')
  }

  /** 切换一个会话到某个场景。 */
  const switchScene = async (agent, id) => {
    const scene = scenes.get(checkId(id))
    if (scene === undefined) throw new Error(`没有场景 ${id}`)
    // 会话运行中也允许切换：`recompute` 走的是 `agentCtx.tools.restrict(...)`，
    // 与 DSH 自己在会话内增删/开关 MCP 是同一条「作用域内工具面变更」路径，
    // 不是重启会话。本轮已发出的工具定义不变，变更从下一轮生效 —— 这也正是
    // DSH 自己的行为，所以这里不再拦「等回合结束」。
    // 界面可能在 `agent/created` 之前就点「应用」（插件热重载后尤其常见），
    // 所以这里补一次登记，而不是直接报「还没登记」。
    const state = registerSession(agent.id)
    if (state.sceneId === scene.id) return scene.id
    // 只换场景这一层，不碰会话的 Agent 预设（标准 / PTC / 极简 / 创造保持原样）。
    state.sceneId = scene.id
    state.signature = undefined
    // 记进会话日志，恢复会话时能读回来。必须走官方 plugin record：
    // 自造事件名会让这个会话下次打不开（见 `SCENE_RECORD` 的说明）。
    shippedModules(ctx).appendPluginRecord(agent.session, SCENE_RECORD, { scene: scene.id })
    recompute(agent.id, state)
    return scene.id
  }

  /** `/scene` 命令。 */
  const command = {
    name: 'scene',
    description: '查看或切换当前会话的场景预设',
    input: { hint: '[场景 id]' },
    async handler(invocation) {
      const requested = invocation.rawInput.trim()
      if (requested === '') return { kind: 'success', text: describeAll() }
      try {
        await switchScene(invocation.agent, requested)
      } catch (error) {
        const ids = [...scenes.keys()].join(', ') || '（无）'
        return { kind: 'error', text: `${error.message}。可用：${ids}` }
      }
      const scene = scenes.get(requested)
      return { kind: 'success', text: `已切到场景 ${scene.id}（${scene.name}）` }
    },
  }

  // ── 会话生命周期 ────────────────────────────────────────────
  // 场景投影：恢复会话时能读回它选了哪个场景。
  let sceneProjection
  ctx.inject(['sessionProjections'], scope => {
    scope.effect(() => {
      let disposed = false
      const modules = shippedModules(ctx)
      Promise.resolve(scope.sessionProjections.register(makeSceneProjection(modules))).then(sceneHandle => {
        if (disposed) {
          void sceneHandle.dispose()
          return
        }
        sceneProjection = sceneHandle
        // 投影就绪后，把已经登记的会话按日志里的场景重算一次。
        for (const [id, state] of sessions) {
          if (state.sceneId !== undefined) continue
          const restored = readLoggedScene(id)
          if (restored === undefined) continue
          state.sceneId = restored
          state.signature = undefined
          recompute(id, state)
        }
      }).catch(error => warn(`场景投影注册失败：${error.message}`))
      return () => { disposed = true }
    }, 'scene-presets.projection')
  })

  /**
   * 从会话日志读回场景，**并把「读不回来」和「确实没记」分开**。
   *
   * - `known: false` —— 会话还没恢复（没活 Agent / 投影没就绪 / 读出错）：
   *   此刻不知道用户选没选。
   * - `known: true, sceneId: null` —— 读到了，日志里确实没有场景记录：确认没选。
   * - `known: true, sceneId: 'xxx'` —— 读到了，就是这个场景。
   *
   * 这两件事以前共用 `undefined` 一个值，于是界面只好把「不知道」当「没选」。
   */
  const loggedSceneState = sessionId => {
    const agent = safe(() => ctx.agents.get(sessionId))
    if (agent === undefined || sceneProjection === undefined) return { known: false, sceneId: null }
    const value = safe(() => sceneProjection.stateOf(agent.session))
    if (value === undefined) return { known: false, sceneId: null }
    return { known: true, sceneId: typeof value === 'string' ? value : null }
  }

  /** 只要场景 id；读不回来或没记都算 `undefined`（投影重算那一处只要这个）。 */
  const readLoggedScene = sessionId => loggedSceneState(sessionId).sceneId ?? undefined

  ctx.on('agent/created', ({ agent }) => {
    registerSession(agent.id)
  })

  /**
   * 把一个会话登记进 `sessions`。
   *
   * `agent/created` 是本插件听到的主要入口，但界面可能在它到达之前就点了
   * 「应用」（例如插件热重载之后，页面里的会话还是老的 Agent）。所以切换场景
   * 时也走同一条登记路径：没有就现建，有就复用 —— 不能直接报「还没登记」。
   */
  const registerSession = sessionId => {
    const existing = sessions.get(sessionId)
    if (existing !== undefined) return existing
    const state = {
      known: new Set(),
      dispose: undefined,
      disposeSkills: undefined,
      skillsFor: undefined,
      /** 技能层装卸的串行链，见 `mountSkills`。 */
      skillsChain: undefined,
      disposePersona: undefined,
      personaFor: undefined,
      sceneId: undefined,
      timer: undefined,
      signature: undefined,
      disposed: false,
    }
    sessions.set(sessionId, state)
    // 恢复的会话：把日志里的场景读回来。
    const restored = readLoggedScene(sessionId)
    if (restored !== undefined) state.sceneId = restored
    recompute(sessionId, state)
    return state
  }

  ctx.on('agent/disposed', ({ agent }) => {
    const state = sessions.get(agent.id)
    if (state === undefined) return
    state.disposed = true
    // 接在装卸链尾巴上：正在挂的那次会看到 disposed 自行收手，不会残留。
    state.skillsChain = (state.skillsChain ?? Promise.resolve())
      .then(() => state.disposeSkills?.())
      .catch(error => warn(`会话 ${agent.id} 卸载场景技能失败：${error.message}`))
    state.disposeSkills = undefined
    state.disposePersona?.()
    state.disposePersona = undefined
    if (state.timer !== undefined) clearTimeout(state.timer)
    state.dispose?.()
    sessions.delete(agent.id)
  })

  // 新 MCP 工具上线、插件热加载都会发这个事件。
  ctx.on('tools/change', () => {
    for (const sessionId of sessions.keys()) scheduleRecompute(sessionId)
  })

  // ── 启动与卸载 ──────────────────────────────────────────────
  ctx.effect(() => {
    void (async () => {
      try {
        await mkdir(sceneDir, { recursive: true })
      } catch (error) {
        warn(`建不了场景目录 ${sceneDir}：${error.message}`)
      }
      // 启动阶段任何失败都只记警告：插件装不上，不应该让整个 Host 跟着挂。
      // （上一版就是这里漏了 catch，一次未捕获的 rejection 把 DSH 带崩了。）
      try {
        await reload()
      } catch (error) {
        warn(`场景加载失败：${error.message}`)
      }
      try {
        watcher = watch(sceneDir, { persistent: false }, () => {
          if (reloadTimer !== undefined) clearTimeout(reloadTimer)
          reloadTimer = setTimeout(() => {
            reloadTimer = undefined
            void reload().catch(error => warn(`场景重载失败：${error.message}`))
          }, 300)
        })
      } catch (error) {
        warn(`监听场景目录失败，改完场景文件需要重启：${error.message}`)
      }
    })()

    return async () => {
      closed = true
      if (reloadTimer !== undefined) clearTimeout(reloadTimer)
      watcher?.close()
      for (const state of sessions.values()) {
        if (state.timer !== undefined) clearTimeout(state.timer)
        state.dispose?.()
      }
      sessions.clear()
    }
  }, 'scene-presets.lifecycle')

  ctx.effect(() => {
    const commands = safe(() => ctx.get('commands'))
    if (commands === undefined) return undefined
    return commands.register(command)
  }, 'scene-presets.command')

  // ── 界面的 HTTP 接口 ────────────────────────────────────────
  //
  // Client 半边的面板读写场景走这里。路由挂 `required`：页面本身已经过
  // 令牌认证，这里的请求跟着那个 Peer 走，不需要另设鉴权。
  // `webServer.register` 的 resource 路由只接 GET/HEAD，POST 会被拒成 405/406；
  // 带方法与请求体的精确路由要用 `connection.fetch.register`，并且照 DSH 自己的
  // 写法放在 `ctx.inject(['connection'], ...)` 里等它就绪。
  ctx.inject(['connection'], scope => {
    const dispatch = async (request, action) => {
      try {
        if (action === '') {
          if (request.method !== 'GET') return json({ error: `${ROUTE} 只接受 GET` }, 405)
          const url = new URL(request.url, 'http://dsh.invalid')
          return json(await inventory(url.searchParams.get('sessionId') ?? undefined))
        }
        if (request.method !== 'POST') return json({ error: `${action} 只接受 POST` }, 405)
        let body = {}
        try {
          body = (await request.json()) ?? {}
        } catch {
          return json({ error: '请求体不是合法 JSON' }, 400)
        }
        if (action === 'create') return json(await createScene(body))
        if (action === 'update') return json(await updateScene(body.id, body))
        if (action === 'delete') return json(await deleteScene(body.id))
        if (action === 'export') {
          // 导出是纯文本，直接回原文；界面拿它拼下载文件。
          return new Response(exportScenes(body.ids), {
            status: 200,
            headers: { 'content-type': 'text/yaml; charset=utf-8' },
          })
        }
        if (action === 'switch') {
          const agent = safe(() => ctx.agents.get(body.sessionId))
          if (agent === undefined) throw new Error(`没有会话 ${body.sessionId}`)
          await switchScene(agent, body.id)
          return json(await inventory(body.sessionId))
        }
        return json({ error: `未知操作：${action}` }, 404)
      } catch (error) {
        return json({ error: error.message }, 400)
      }
    }

    // `connection.fetch` 只认精确路径，所以每个动作一条路由。
    scope.effect(() => {
      const disposers = [
        scope.connection.fetch.register({
          path: ROUTE,
          methods: ['GET'],
          requestBody: 'buffered',
          fetch: request => dispatch(request, ''),
        }),
        ...['create', 'update', 'delete', 'export', 'switch'].map(action => scope.connection.fetch.register({
          path: `${ROUTE}/${action}`,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: request => dispatch(request, action),
        })),
      ]
      return () => {
        for (const dispose of disposers) void dispose()
      }
    }, 'scene-presets.routes')
  })

  // ── 给 AI 用的工具 ──────────────────────────────────────────
  //
  // 和界面共用上面那组方法：AI 改完写盘，文件监听重载，下一轮生效。
  ctx.effect(() => {
    const tools = safe(() => ctx.tools)
    const defineTool = resolveShipped.load('@deepseek-ai/dsh-tools')?.defineTool
    if (tools === undefined || typeof defineTool !== 'function') return undefined
    const tool = defineTool({
      name: 'scene_presets',
      description:
        'Manage scene presets: the MCP servers and skills one session uses. '
        + 'list shows every scene with its selection and what is available; '
        + 'create takes id plus optional name/mcp/skills; '
        + 'update takes id plus any of name/description/mcp/skills; '
        + 'delete takes id; '
        + 'export returns shareable YAML for every scene (or just ids) so another '
        + 'user can drop it into their own scene directory. Changes apply from the next turn.',
      parameters: {
        action: { type: 'string', required: true, enum: ['list', 'create', 'update', 'delete', 'export'] },
        id: { type: 'string', description: 'Scene id: lowercase letters, digits, hyphens.' },
        ids: {
          type: 'array',
          items: { type: 'string' },
          description: 'For export: which scenes to include. Omit for every scene.',
        },
        name: { type: 'string', description: 'Display name shown in the picker.' },
        description: { type: 'string', description: 'One sentence on what the scene is for.' },
        mcp: {
          type: 'array',
          items: { type: 'string' },
          description: 'Allowed MCP server names. Omit for every server, [] for none.',
        },
        skills: {
          type: 'array',
          items: { type: 'string' },
          description: 'Allowed skill names, trailing * is a prefix wildcard. Omit for every skill, [] for none.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: true,
          properties: {
            ok: { type: 'boolean' },
            sceneDir: { type: 'string' },
            scenes: { type: 'array' },
            availableServers: { type: 'array' },
            availableSkills: { type: 'array' },
            yaml: { type: 'string' },
          },
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      async execute(args) {
        if (args.action === 'list') {
          const data = await inventory()
          return {
            sceneDir: data.sceneDir,
            scenes: data.scenes.map(scene => ({
              id: scene.id,
              name: scene.name,
              mcp: scene.mcp ?? null,
              skills: scene.skills ?? null,
              // 实际链进来的技能名：`skills` 是模式（可能带 *），数它不准。
              linkedSkills: scene.linkedSkills ?? null,
              // 白名单里 profile 真的配了的服务器名：`mcp` 可能残留已删除的名字。
              linkedServers: scene.linkedServers ?? null,
            })),
            availableServers: data.servers.map(server => server.name),
            availableSkills: data.skills,
          }
        }
        if (args.action === 'create') {
          const data = await createScene(args)
          return { ok: true, scenes: data.scenes.map(scene => scene.id) }
        }
        if (args.action === 'update') {
          const data = await updateScene(args.id, args)
          return { ok: true, scenes: data.scenes.map(scene => scene.id) }
        }
        if (args.action === 'delete') {
          const data = await deleteScene(args.id)
          return { ok: true, scenes: data.scenes.map(scene => scene.id) }
        }
        if (args.action === 'export') {
          return { ok: true, yaml: exportScenes(args.ids) }
        }
        throw new Error(`未知 action：${String(args.action)}`)
      },
      presentCall(args) {
        return { card: 'generic', title: `场景预设 ${args.action}`, kind: 'read', rawInput: args.id ?? '' }
      },
    })
    return tools.register(tool)
  }, 'scene-presets.tool')

  return { scenes, sceneDir }
}

export default { name, inject, apply }
