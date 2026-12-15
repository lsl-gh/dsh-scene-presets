/**
 * 回归测试：面板数据什么时候重新拉。
 *
 * 断言「关闭→重开面板会重新拉清单」。这条断言对应一个真实缺陷：清单只在按钮
 * 挂载和写操作后取过，而按钮是常驻的 —— 面板关着那段时间里 profile 的 MCP
 * 服务器、插件提供的技能都可能被增删，不重拉就会把已经不存在的东西继续列出来。
 *
 * 做法：用最小钩子运行时渲染真实的 `client.js` 组件（不做 DOM、不需要 jsdom）。
 * 组件只用到 `createElement` 与 `useState/useEffect/useCallback/useRef/useId/useMemo`，
 * 下面这几十行就是它们的等价实现 —— 足够跑真实组件逻辑，又不引入任何测试依赖。
 *
 * 跑法：`node test/panel-refresh.mjs`（退出码 0 = 通过）
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// ── 最小钩子运行时 ───────────────────────────────────────────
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

function depsEqual(a, b) {
  if (a === undefined || b === undefined) return false
  if (a.length !== b.length) return false
  return a.every((value, index) => Object.is(value, b[index]))
}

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
    if (cell.kind !== 'ref') {
      cell.kind = 'ref'
      cell.value = { current: initial }
    }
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
  useCallback(fn, deps) {
    return React.useMemo(() => fn, deps)
  },
  useEffect(fn, deps) {
    const index = current.index++
    pending.push({ path: current.path, index, deps, fn })
  },
  useId() {
    const index = current.index++
    const cell = slot(current.path, index)
    if (cell.kind !== 'id') {
      cell.kind = 'id'
      cell.value = `id-${current.path}-${index}`
    }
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
    try {
      return renderNode(vnode.type(vnode.props), `${path}/out`)
    } finally {
      current = saved
    }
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
    renderNode(root, 'root')
    flushEffects()
    if (!needsRender) return
    if (guard > 50) throw new Error('渲染没有收敛')
  }
}

/** 在最近一次渲染的宿主元素里找第一个满足条件的。 */
function findHost(predicate) {
  return hosts.find(predicate) ?? null
}

// ── 装载被测组件 ─────────────────────────────────────────────
const calls = []
globalThis.window = { __ModuleLoader__: { load: spec => (globalThis.__spec = spec) } }
globalThis.document = {
  visibilityState: 'visible',
  createElement: () => ({ style: {}, click() {}, remove() {} }),
  body: { appendChild() {} },
  addEventListener() {},
  removeEventListener() {},
}
globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} }
globalThis.Blob = class {}

globalThis.fetch = async url => {
  calls.push(String(url))
  return {
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => ({
      sceneDir: '/tmp',
      currentScene: null,
      agentPreset: 'standard',
      scenes: [],
      servers: [],
      skills: [],
      fixedSkills: [],
    }),
  }
}

const primitives = new Proxy({}, {
  get: (_target, key) => (key === 'useDismissOnOutsidePointer' ? () => {} : () => null),
})

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client.js'), 'utf8')
new Function('window', source)(globalThis.window)
const spec = globalThis.__spec

const captured = {}
// `load({ id, factory })` 里的 factory 返回插件对象（带 inject / apply）。
const plugin = spec.factory(name => {
  if (name === 'react') return React
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives
  throw new Error(`未预期的 require：${name}`)
})

plugin.apply({
  get: () => undefined,
  // 插件用 `ctx.inject(['conversation'], …)` 等阻塞登记服务就绪；
  // 这条循环只测「打开面板会不会重拉清单」，不关心闸门，给个不会触发的空实现。
  inject: () => () => {},
  slots: {
    inject: (_name, run) => run(),
    register: (definition, Component) => {
      captured[definition.id] = Component
      return () => {}
    },
  },
})

// ── 断言 ─────────────────────────────────────────────────────
const Component = captured['scene-presets']
if (Component === undefined) throw new Error('没拿到 scene-presets 组件')

const Portal = ({ children }) => children
const tree = el(Component, { sessionId: 'session-test', useDocumentPortal: () => Portal })
renderTree(tree)
const mounted = calls.length

const clickTrigger = () => {
  const button = findHost(node => node.props.className === 'sp-trigger')
  if (button === null) throw new Error('找不到触发按钮')
  button.props.onClick()
  renderTree(tree)
}

clickTrigger() // 打开
clickTrigger() // 关闭
clickTrigger() // 重新打开

console.log('首次挂载请求数:', mounted)
console.log('开关三次后总请求数:', calls.length)

const passed = calls.length > mounted
console.log(passed ? 'PASS 重开面板会重新拉清单' : 'FAIL 重开面板不重新拉清单')
process.exitCode = passed ? 0 : 1
