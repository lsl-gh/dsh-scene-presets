/**
 * 测试共用的最小运行时：把真实的 `client.js` 渲染成可断言的节点树，
 * 并把真实的 Host 半边（`index.js`）跑起来。
 *
 * 三个测试文件（counts-consistent / scene-behavior）都从这里取脚手架，
 * 免得同一套 React-lite 与假宿主被抄三遍 —— 抄三遍的那天，三份就会开始
 * 各自漂移，测试之间也不再可比。
 *
 * 这里**不做断言**，只提供事实：
 *   - `bootHost()`   真实插件 + 真实 yaml 解析 + 真实技能库
 *   - `createClient()` 真实 client.js + 记录所有 Switch 状态与写回请求
 *
 * 依赖 DSH 桌面运行时的模块解析（Host 半边 import 了 DSH 的包），所以测试
 * 一律这样跑：
 *
 *   ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/<name>.mjs
 */
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

export const repo = join(dirname(fileURLToPath(import.meta.url)), '..')

/** DSH 安装内的模块要用安装锚点解析（插件自己被 link 进 profile，解析不到）。 */
const requireShipped = () => createRequire('/opt/dsh-desktop/resources/app.asar/dsh/package.json')

/** 一个临时场景目录：测试绝不写用户的 `~/.dsh/scene-presets`。 */
/** 最小快照 store：和 DSH 的 `createSnapshotStore` 同语义（subscribe 只在变化时回调）。 */
export function createSnapshotStore(initial) {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    set: next => {
      value = next
      for (const listener of listeners) listener()
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export function tempSceneDir(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sp-scenes-'))
  writeFileSync(join(dir, 'all.json'), '{}') // 占位，实际由 index.js 的内置「全部」接管
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text)
  return dir
}

/** 从 profile 里取出服务器名（`serverName` 字段就是场景白名单里的名字）。 */
export function profileServers(home, profile = 'desktop') {
  const require = requireShipped()
  const { parseEntryYaml } = require('@deepseek-ai/cordis-plugin-include')
  const patch = parseEntryYaml(readFileSync(join(home, 'profiles', profile, 'cordis.patch.yml'), 'utf8'))
  const names = new Set()
  for (const block of patch) {
    const rows = block.insert ?? (block.id === undefined ? [] : [block])
    for (const row of rows) {
      const serverName = row?.config?.serverName
      if (typeof serverName === 'string') names.add(serverName)
    }
  }
  return [...names].map(name => ({ name, state: 'connected', configured: true }))
}

/** 技能库里有哪些技能（按目录名）。 */
export function skillNames(home) {
  return readdirSync(join(home, 'skills'), { withFileTypes: true })
    .filter(entry => !entry.name.startsWith('.'))
    .map(entry => entry.name)
    .sort()
}

/**
 * 把真实的 Host 半边跑起来。
 *
 * @param servers 假的 `mcpManager.list()`；省略则读 profile。
 * @param sceneDir 场景目录；省略则用用户的真实目录（只读场景可以这样）。
 */
export async function bootHost({ home, profile = 'desktop', servers, sceneDir, skills = [], agent, boundary, loggedScene } = {}) {
  const require = requireShipped()
  const { Context, Service } = require('@deepseek-ai/cordis')

  const listed = servers ?? profileServers(home, profile)

  const ctx = new Context()
  ctx.logger = { info: () => {}, warn: m => console.log('[host warn]', m), error: () => {} }
  class Mcp extends Service { constructor(c) { super(c, 'mcpManager') } list() { return listed } }
  class SP extends Service {
    constructor(c) { super(c, 'sessionProjections') }
    // `loggedScene` = 会话日志里已记下的场景 id。
    //   `undefined` —— 投影还没 fold 过这个 Session（真实 `dsh-session-projection`
    //                 的 `stateOf` 此时返回 `undefined`，**不代表日志里没记录**）
    //   `null`      —— 读到了，日志里确实没有场景记录
    async register() { return { stateOf: () => loggedScene, dispose: async () => {} } }
  }
  let tool
  class Tools extends Service {
    constructor(c) { super(c, 'tools') }
    getAll() { return [] }
    register(entry) { tool = entry; return () => {} }
  }
  class Skills extends Service { constructor(c) { super(c, 'skills') } async snapshot() { return { skills, complete: true } } }
  class AP extends Service { constructor(c) { super(c, 'agentPresets') } presetForSession() { return 'standard' } }
  class Agents extends Service {
    constructor(c) { super(c, 'agents') }
    get() { return agent }
    list() { return agent === undefined ? [] : [agent] }
    turnBoundaryOf() { return boundary ?? { openTurnStartSeq: null } }
  }
  const commands = new Map()
  class Commands extends Service {
    constructor(c) { super(c, 'commands') }
    register(command) { commands.set(command.name, command); return () => {} }
  }
  // `connection.fetch.register` 是界面读写场景的真实入口（见 index.js 的
  // `scene-presets.routes`）。不提供它，HTTP 那一半就永远测不到 —— 而「场景状态
  // 未知/已知」这个区分正是在那条路由的响应体里说出来的。
  const routes = new Map()
  class Conn extends Service {
    constructor(c) {
      super(c, 'connection')
      this.fetch = {
        register: ({ path, methods, fetch }) => {
          routes.set(path, { methods, fetch })
          return () => routes.delete(path)
        },
      }
    }
  }
  new Mcp(ctx); new SP(ctx); new Tools(ctx); new Skills(ctx); new AP(ctx); new Agents(ctx)
  new Commands(ctx); new Conn(ctx)

  const plugin = await import(`file://${join(repo, 'index.js')}`)
  const fiber = ctx.plugin(plugin.default ?? plugin, sceneDir === undefined ? {} : { dir: sceneDir })
  await Promise.resolve(fiber)
  await new Promise(resolve => setTimeout(resolve, 900))
  return { ctx, fiber, tool, servers: listed, commands, routes }
}

/**
 * 最小 React：只实现 client.js 用到的那几个 hook。
 *
 * `useSyncExternalStore` 是真的实现（订阅 + 读快照），因为生产代码要用它
 * 订阅会话投影 —— 在测试里假装它不存在，就等于不测那条通道。
 */
export async function createClient({ inventory, fakes = {}, onWrite }) {
  const store = new Map()
  let current = null
  let pending = []
  let hosts = []
  let needsRender = false
  const switches = []
  const writes = []
  let served = inventory

  const el = (type, props, ...children) => ({
    __el: true,
    type,
    props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children },
  })
  const depsEqual = (a, b) => a !== undefined && b !== undefined && a.length === b.length
    && a.every((v, i) => Object.is(v, b[i]))
  function slot(path, index) {
    if (!store.has(path)) store.set(path, [])
    const hooks = store.get(path)
    if (hooks[index] === undefined) hooks[index] = { kind: 'empty' }
    return hooks[index]
  }
  const React = {
    createElement: el,
    Fragment: 'Fragment',
    useState(initial) {
      const index = current.index++
      const cell = slot(current.path, index)
      if (cell.kind !== 'state') {
        cell.kind = 'state'
        cell.value = typeof initial === 'function' ? initial() : initial
      }
      cell.setter ??= next => {
        const value = typeof next === 'function' ? next(cell.value) : next
        if (Object.is(value, cell.value)) return
        cell.value = value
        needsRender = true
      }
      return [cell.value, cell.setter]
    },
    useRef(initial) {
      const index = current.index++
      const cell = slot(current.path, index)
      if (cell.kind !== 'ref') { cell.kind = 'ref'; cell.value = { current: initial } }
      return cell.value
    },
    useMemo(factory, deps) {
      const index = current.index++
      const cell = slot(current.path, index)
      if (cell.kind !== 'memo' || !depsEqual(cell.deps, deps)) {
        cell.kind = 'memo'
        cell.deps = deps
        cell.value = factory()
      }
      return cell.value
    },
    useCallback(fn, deps) { return React.useMemo(() => fn, deps) },
    useEffect(fn, deps) { const index = current.index++; pending.push({ path: current.path, index, deps, fn }) },
    useSyncExternalStore(subscribe, getSnapshot) {
      const [value, setValue] = React.useState(getSnapshot)
      React.useEffect(() => {
        const read = () => setValue(() => getSnapshot())
        read()
        return subscribe(read)
      }, [subscribe])
      return value
    },
    useId() {
      const index = current.index++
      const cell = slot(current.path, index)
      if (cell.kind !== 'id') { cell.kind = 'id'; cell.value = `id-${current.path}-${index}` }
      return cell.value
    },
  }
  function renderNode(vnode, path) {
    if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null
    if (typeof vnode === 'string' || typeof vnode === 'number') return vnode
    if (Array.isArray(vnode)) return vnode.map((child, index) => renderNode(child, `${path}.${index}`))
    if (!vnode.__el) return vnode
    if (typeof vnode.type === 'function') {
      const saved = current
      current = { path, index: 0 }
      try { return renderNode(vnode.type(vnode.props), `${path}/out`) } finally { current = saved }
    }
    hosts.push(vnode)
    return renderNode(vnode.props.children, `${path}/ch`)
  }
  function flushEffects() {
    const effects = pending
    pending = []
    for (const effect of effects) {
      const cell = slot(effect.path, effect.index)
      if (cell.kind === 'effect' && depsEqual(cell.deps, effect.deps)) continue
      if (cell.kind === 'effect' && typeof cell.cleanup === 'function') cell.cleanup()
      cell.kind = 'effect'
      cell.deps = effect.deps
      cell.cleanup = effect.fn()
    }
  }
  function renderTree(root) {
    for (let guard = 0; ; guard += 1) {
      needsRender = false
      current = null
      hosts = []
      switches.length = 0
      renderNode(root, 'root')
      flushEffects()
      if (!needsRender) return
      if (guard > 50) throw new Error('渲染没有收敛')
    }
  }
  async function settle(root) {
    await new Promise(resolve => setTimeout(resolve, 40))
    needsRender = true
    renderTree(root)
  }

  globalThis.window = { __ModuleLoader__: { load: spec => (globalThis.__spec = spec) } }
  globalThis.document = {
    visibilityState: 'visible',
    createElement: () => ({ style: {}, click() {}, remove() {} }),
    body: { appendChild() {} },
    addEventListener() {}, removeEventListener() {},
  }
  globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} }
  globalThis.Blob = class {}
  const currentInventory = () => (typeof served === 'function' ? served() : served)
  globalThis.fetch = async (url, init) => {
    if (init?.body !== undefined) {
      const entry = { url: String(url), body: JSON.parse(init.body) }
      writes.push(entry)
      onWrite?.(entry)
    }
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => currentInventory() }
  }

  const primitives = new Proxy({}, {
    get: (_t, key) => {
      if (key === 'useDismissOnOutsidePointer') return () => {}
      if (key === 'Switch') return props => {
        switches.push({ label: props.label, checked: props.checked, onChange: props.onChange })
        return null
      }
      return props => props?.children ?? null
    },
  })

  new Function('window', readFileSync(join(repo, 'client.js'), 'utf8'))(globalThis.window)
  const spec = globalThis.__spec
  const captured = {}
  const plugin = spec.factory(name => {
    if (name === 'react') return React
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives
    throw new Error(`未预期的 require：${name}`)
  })
  const registered = []
  /** 等依赖就绪的 `ctx.inject` 回调（Cordis 语义：依赖齐了才跑）。 */
  const pendingInjects = []
  const runInjects = () => {
    for (let index = 0; index < pendingInjects.length; index += 1) {
      const item = pendingInjects[index]
      if (item.deps.some(dep => fakes[dep] === undefined)) continue
      pendingInjects.splice(index, 1)
      index -= 1
      const scope = {}
      for (const dep of item.deps) scope[dep] = fakes[dep]
      item.run(scope)
    }
  }
  const sessionsStub = fakes.sessions ?? {
    binding: () => undefined,
    list: createSnapshotStore([]),
  }
  plugin.apply({
    sessions: sessionsStub,
    get: name => fakes[name],
    inject: (deps, run) => {
      pendingInjects.push({ deps, run })
      runInjects()
      return () => {}
    },
    slots: {
      inject: (_n, run) => run(),
      register: (definition, Component) => {
        registered.push({ definition, Component })
        if (definition.id !== undefined) captured[definition.id] = { definition, Component }
        return () => {}
      },
    },
  })

  const entry = captured['scene-presets']
  if (entry === undefined) throw new Error('client.js 没有注册 scene-presets 槽位')
  const Portal = ({ children }) => children

  /**
   * 按照 DSH 0.3.0 的槽位约定拼 props：`inject(sessionId)` 的返回值**直接**
   * 就是组件 props（`hooks` / `keyedHooks` 由渲染器改写成 `use<Name>`）。
   * 真实宿主 `dsh-client-ui-renderer/scoped-slots.tsx` 的 `runInject` 就是这么
   * 展开的 —— 旧脚手架多解了一层 `injected.props`，恰好把「返回了 { props }」
   * 这个缺陷掩盖成了绿测试。
   */
  const mountFor = sessionId => {
    const injected = entry.definition.inject?.(sessionId) ?? {}
    const { hooks, keyedHooks, ...props } = injected
    const boundHooks = {}
    for (const [name, source] of Object.entries(hooks ?? {})) {
      const hookName = `use${name[0]?.toUpperCase() ?? ''}${name.slice(1)}`
      boundHooks[hookName] = (selector = value => value) => React.useSyncExternalStore(
        source.subscribe,
        () => selector(source.getSnapshot()),
      )
    }
    return el(entry.Component, {
      sessionId,
      useDocumentPortal: () => Portal,
      ...props,
      ...boundHooks,
    })
  }

  let tree = mountFor('session-test')
  renderTree(tree)
  await new Promise(resolve => setTimeout(resolve, 30))
  renderTree(tree)

  return {
    React,
    plugin,
    tree,
    /** 模拟「某个服务稍后才注册」：补上 fakes 并唤醒等它的 inject 回调。 */
    provide: (name, value) => {
      fakes[name] = value
      runInjects()
      renderTree(tree)
    },
    render: () => renderTree(tree),
    settle: async () => { await settle(tree) },
    /** 重新挂载：模拟「换一个会话」或「页面重载」。 */
    remount: async sessionId => {
      store.clear()
      tree = mountFor(sessionId)
      renderTree(tree)
      await settle(tree)
      return tree
    },
    get hosts() { return hosts },
    get switches() { return switches },
    get writes() { return writes },
    setInventory: next => { served = next },
    find: predicate => hosts.find(predicate),
    all: predicate => hosts.filter(predicate),
    click(predicate) {
      const node = hosts.find(predicate)
      if (node === undefined || node === null) throw new Error('找不到目标元素')
      node.props.onClick?.({ stopPropagation() {}, preventDefault() {} })
      renderTree(tree)
      return node
    },
    /** 一级页行尾的四个数字。 */
    rowTexts() {
      return hosts.filter(node => node.props.className === 'sp-row-value').map(node => String(node.props.children))
    },
    /** 分组标题文字（MCP / 技能两组）。 */
    groupTexts() {
      return hosts.filter(node => node.props.className === 'sp-group-text').map(node => String(node.props.children))
    },
    /** 打开面板 → 进某个场景的勾选页。 */
    async openOptions(sceneName) {
      this.click(node => node.props.className === 'sp-trigger')
      await this.settle()
      // 一级页的行尾文字只在这一刻存在（进二级页后列表被替换掉了）。
      const rows = this.rowTexts()
      const chevron = hosts.find(node => node.props.className === 'sp-row-chevron' &&
        String(node.props['aria-label'] ?? '').includes(sceneName))
      if (chevron === undefined) throw new Error(`找不到「${sceneName}」的编辑箭头`)
      chevron.props.onClick({ stopPropagation() {} })
      renderTree(tree)
      await this.settle()
      return rows
    },
    // 面板外壳是宿主提供的 MenuSurface（函数组件，不进 hosts），所以认它里面的标题按钮。
    panelOpen: () => hosts.some(node => node.props['aria-label'] === '导出全部场景'),
    /** 在勾选页的搜索框里输入，把列表缩到目标那几条（否则会被折叠挡住）。 */
    async typeSearch(text) {
      const input = hosts.find(node => node.props['aria-label'] === '搜索 MCP 或技能')
      if (input === undefined) throw new Error('找不到搜索框')
      input.props.onChange({ target: { value: text } })
      renderTree(tree)
      await settle(tree)
    },
    triggerLabel: () => String(
      hosts.find(node => node.props.className === 'sp-trigger-label')?.props?.children ?? '',
    ),
  }
}
