/**
 * 回归测试：面板行尾的数字，必须和勾选页里能数出来的开关一致。
 *
 * 这个测试**驱动真实组件**，不自己重算期望值 —— 否则就是同义反复。
 * 期望值来自独立真相源（Host 的 inventory），而「显示为几个开」是从真实渲染
 * 出来的 Switch 里数的，不是用测试自己的匹配逻辑推的。
 *
 * 三段：
 *   1. 用真实 profile + 真实技能库跑 Host 的 inventory（真相源）
 *   2. 把那份数据喂给真实 client.js 渲染，进到「日常」的勾选页
 *   3. 数渲染出来的 Switch：行尾数字 vs 开关数
 *
 * 断言：
 *   B 行尾技能数 = 显示为「开」的技能数（白名单里的 * 通配要被认出来）
 *   C 行尾 MCP 数 = 显示为「开」的 MCP 数（profile 里没有的名字不该算）
 *   D 首屏就能看到已选项（已生效的排在前面）
 *
 * 依赖 DSH 桌面运行时的模块解析（Host 半边 import 了 DSH 的包），所以要在
 * 桌面端跑，不能像 panel-refresh.mjs 那样用裸 node：
 *
 *   ELECTRON_RUN_AS_NODE=1 <dsh-desktop> test/counts-consistent.mjs
 *
 * 环境变量：
 *   DSH_HOME  默认 ~/.dsh
 *   DSH_PROFILE  profile 名，默认 desktop
 */
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const repo = join(here, '..')
const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const profile = process.env.DSH_PROFILE ?? 'desktop'

const { createRequire } = await import('node:module')
const { readFileSync } = await import('node:fs')
const r = createRequire('/opt/dsh-desktop/resources/app.asar/dsh/package.json')
const { Context, Service } = r('@deepseek-ai/cordis')
const { parseEntryYaml } = r('@deepseek-ai/cordis-plugin-include')

// ── 1. 真相源：跑 Host 的 inventory ──────────────────────────
const patch = parseEntryYaml(readFileSync(join(home, 'profiles', profile, 'cordis.patch.yml'), 'utf8'))
const names = new Set()
for (const block of patch) {
  const rows = block.insert ?? (block.id === undefined ? [] : [block])
  for (const row of rows) {
    const serverName = row?.config?.serverName
    if (typeof serverName === 'string') names.add(serverName)
  }
}
const servers = [...names].map(name => ({ name, state: 'connected' }))

const hostCtx = new Context()
hostCtx.logger = { info: () => {}, warn: m => console.log('[host warn]', m), error: () => {} }
class Mcp extends Service { constructor(c) { super(c, 'mcpManager') } list() { return servers } }
class SP extends Service { constructor(c) { super(c, 'sessionProjections') } async register() { return { stateOf: () => null, dispose: async () => {} } } }
let hostTool
class Tools extends Service { constructor(c) { super(c, 'tools') } getAll() { return [] } register(t) { hostTool = t; return () => {} } }
class Skills extends Service { constructor(c) { super(c, 'skills') } async snapshot() { return { skills: [], complete: true } } }
class AP extends Service { constructor(c) { super(c, 'agentPresets') } presetForSession() { return 'standard' } }
class Agents extends Service { constructor(c) { super(c, 'agents') } get() { return undefined } list() { return [] } turnBoundaryOf() { return { openTurnStartSeq: null } } }
new Mcp(hostCtx); new SP(hostCtx); new Tools(hostCtx); new Skills(hostCtx); new AP(hostCtx); new Agents(hostCtx)

const hostPlugin = await import(`file://${join(repo, 'index.js')}`)
const fiber = hostCtx.plugin(hostPlugin.default ?? hostPlugin)
await Promise.resolve(fiber)
await new Promise(res => setTimeout(res, 900))

const listed = await hostTool.execute({ action: 'list' })
const daily = listed.scenes.find(scene => scene.id === 'daily')
if (daily === undefined) throw new Error('没有 daily 场景')

// 勾选页拿到的整份清单：servers / skills / fixedSkills 就是 inventory 的字段。
// 用工具的 list 输出 + 直接读技能库目录拼出来（工具输出只带名字）。
const { readdirSync } = await import('node:fs')
const skillsDir = join(home, 'skills')
const allSkills = readdirSync(skillsDir, { withFileTypes: true })
  .filter(entry => !entry.name.startsWith('.'))
  .map(entry => entry.name)
  .sort()

const inventory = {
  sceneDir: listed.sceneDir,
  currentScene: null,
  agentPreset: 'standard',
  servers,
  skills: allSkills,
  fixedSkills: ['browser-skill', 'office', 'official-plugins', 'personalized-pages'],
  scenes: listed.scenes.map(scene => ({
    id: scene.id,
    name: scene.name,
    description: null,
    order: 0,
    mcp: scene.mcp,
    skills: scene.skills,
    linkedSkills: scene.linkedSkills,
    linkedServers: scene.linkedServers,
    file: `/tmp/${scene.id}.yaml`,
    builtin: scene.id === 'all',
  })),
}

// ── 2. 渲染真实 client.js ────────────────────────────────────
const store = new Map()
let current = null
let pending = []
let hosts = []
let needsRender = false

const el = (type, props, ...children) => ({
  __el: true,
  type,
  props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children },
})
const depsEqual = (a, b) => a !== undefined && b !== undefined && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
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
    if (cell.kind !== 'state') { cell.kind = 'state'; cell.value = typeof initial === 'function' ? initial() : initial }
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
    if (cell.kind !== 'memo' || !depsEqual(cell.deps, deps)) { cell.kind = 'memo'; cell.deps = deps; cell.value = factory() }
    return cell.value
  },
  useCallback(fn, deps) { return React.useMemo(() => fn, deps) },
  useEffect(fn, deps) { const index = current.index++; pending.push({ path: current.path, index, deps, fn }) },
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

// 清单是异步拉的：等 promise 落地再强制重渲染一次。
async function settle(root) {
  await new Promise(resolve => setTimeout(resolve, 30))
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
globalThis.fetch = async () => ({
  ok: true,
  headers: { get: () => 'application/json' },
  json: async () => inventory,
})

// Switch 桩：把 checked 记下来，这样能数出「显示为开」的真实数量。
const switches = []
const primitives = new Proxy({}, {
  get: (_t, key) => {
    if (key === 'useDismissOnOutsidePointer') return () => {}
    if (key === 'Switch') return props => {
      switches.push({ label: props.label, checked: props.checked })
      return null
    }
    // MenuSurface 之类要渲染子节点，否则面板内容是空的。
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
plugin.apply({
  slots: {
    inject: (_n, run) => run(),
    register: (definition, Component) => { captured[definition.id] = Component; return () => {} },
  },
})

const Component = captured['scene-presets']
const Portal = ({ children }) => children
const tree = el(Component, { sessionId: 'session-test', useDocumentPortal: () => Portal })
renderTree(tree)
await settle(tree)

// 打开面板
const click = predicate => {
  const node = hosts.find(predicate)
  if (node === undefined || node === null) throw new Error('找不到目标元素')
  node.props.onClick()
  renderTree(tree)
}
click(node => node.props.className === 'sp-trigger')
await settle(tree)

// 行尾数字：从渲染出来的行里读，不信探针自己算的
const row = hosts.find(node => node.props.className === 'sp-row-value' &&
  String(node.props.children ?? '').includes('MCP'))
const rowText = hosts
  .filter(node => node.props.className === 'sp-row-value')
  .map(node => String(node.props.children))
console.log('=== 清单里四行的行尾文字')
for (const text of rowText) console.log('  ', text)

// 进「日常」勾选页
const dailyRow = hosts.find(node => node.props.className === 'sp-row-chevron' &&
  String(node.props['aria-label'] ?? '').includes('日常'))
if (dailyRow === undefined) throw new Error('找不到日常的编辑箭头')
dailyRow.props.onClick({ stopPropagation() {} })
renderTree(tree)
await settle(tree)

// 数开关
const mcpSwitches = switches.filter(s => String(s.label ?? '').endsWith('的 MCP 开关'))
const skillSwitches = switches.filter(s => String(s.label ?? '').endsWith('的技能开关'))
const mcpOn = mcpSwitches.filter(s => s.checked === true)
const skillOn = skillSwitches.filter(s => s.checked === true)

const rowDaily = rowText.find(text => text.includes('个 MCP'))
const rowMcp = Number(/^(\d+) 个 MCP/u.exec(rowDaily)?.[1])
const rowSkill = Number(/·\s*(\d+) 个技能/u.exec(rowDaily)?.[1])

console.log('\n=== 勾选页实测（真实渲染出来的开关）')
console.log('  MCP 开关:', mcpSwitches.length, '个（全部可选），其中开', mcpOn.length)
console.log('  技能开关:', skillSwitches.length, '个（首屏已渲染），其中开', skillOn.length)

console.log('\n=== 断言')
const bOk = skillOn.length === rowSkill
const cOk = mcpOn.length === rowMcp
console.log(`[B] 技能：行尾 ${rowSkill}，显示为开 ${skillOn.length} → ${bOk ? 'PASS' : `FAIL 差 ${rowSkill - skillOn.length}`}`)
console.log(`[C] MCP：行尾 ${rowMcp}，显示为开 ${mcpOn.length} → ${cOk ? 'PASS' : `FAIL 差 ${rowMcp - mcpOn.length}`}`)

// D：首屏（折叠前 10 条）里能看到几个「开」的
const PREVIEW = 10
const firstScreenSkills = skillSwitches.slice(0, PREVIEW)
const onFirstScreen = firstScreenSkills.filter(s => s.checked === true).length
const expectFirstScreen = Math.min(rowSkill, PREVIEW)
const dOk = onFirstScreen === expectFirstScreen
console.log(`[D] 技能首屏 ${PREVIEW} 条里，开着的 ${onFirstScreen} 个（应为 ${expectFirstScreen}）→ ${dOk ? 'PASS' : 'FAIL'}`)

const passed = bOk && cOk && dOk
console.log('\n' + (passed ? 'PASS 数字与开关一致' : 'FAIL 数字与开关仍不一致'))
process.exitCode = passed ? 0 : 1
await fiber.dispose()
