/**
 * 回归测试：技能排除语法（需求 05）+ 场景闸门（需求 06）。
 *
 * 断言的期望值都来自**独立真相源**：
 *   - 技能的最终生效集合来自 Host 的 `materializeSkills`（真实文件 + 真实技能库）
 *   - 「现在是不是该锁住输入框」来自 Host 的投影（这里用一个假的投影面试，
 *     但组件读的是和真实宿主同一套接口）
 *
 * 跑法：
 *   ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/scene-behavior.mjs
 */
import { join } from 'node:path'
import { homedir } from 'node:os'
import { bootHost, createClient, createSnapshotStore, tempSceneDir, skillNames } from './harness.mjs'

const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const ALL_SKILLS = skillNames(home)

const sceneDir = tempSceneDir({
  'wild.yaml': [
    'id: wild',
    'name: 通配场景',
    'order: 10',
    '# 显式列出 MCP：新装的服务器因此默认不进这个场景（需求 06 的 G5）',
    'mcp:',
    '  - context7',
    '  - github',
    'skills:',
    '  - pinnote-*',
    '',
  ].join('\n'),
  'bare.yaml': [
    'id: bare',
    'name: 全部技能',
    'order: 20',
    '# 不写 skills = 全部技能',
    '',
  ].join('\n'),
})

const servers = [
  { name: 'context7', state: 'connected', configured: true },
  { name: 'github', state: 'connected', configured: true },
  { name: 'brand-new-mcp', state: 'connected', configured: true },
]

const host = await bootHost({ home, servers, sceneDir })

/** 用真实 Host 的清单拼出 client 需要的那份数据。 */
const buildInventory = listed => ({
  sceneDir: listed.sceneDir,
  currentScene: null,
  agentPreset: 'standard',
  servers,
  skills: ALL_SKILLS,
  fixedSkills: [],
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
})

const listScenes = async () => (await host.tool.execute({ action: 'list' })).scenes
const sceneOf = async id => (await listScenes()).find(scene => scene.id === id)

/** 把一份写回载荷真的落进文件，再让 Host 重算 —— 这样断言的是真实匹配结果。 */
const applyUpdate = async (id, patch) => {
  await host.tool.execute({ action: 'update', id, ...patch })
  return sceneOf(id)
}

const results = []
const check = (label, ok, detail = '') => {
  results.push({ label, ok })
  console.log(`[${label}] ${ok ? 'PASS' : 'FAIL'}${detail === '' ? '' : ` — ${detail}`}`)
}

// ── 需求 05：技能排除语法 ─────────────────────────────────────
{
  const wild = await sceneOf('wild')
  const before = wild.linkedSkills ?? []
  if (!before.includes('pinnote-prototype')) throw new Error('这个技能库里没有 pinnote-prototype，测试前提不成立')

  const ui = await createClient({ inventory: buildInventory(await host.tool.execute({ action: 'list' })) })
  await ui.openOptions('通配场景')
  const sw = ui.switches.find(s => s.label === 'pinnote-prototype 的技能开关')
  if (sw === undefined) throw new Error('找不到 pinnote-prototype 的开关')
  check('N0', sw.checked === true, `模式命中的技能显示为「开」= ${sw.checked}`)

  sw.onChange()
  await new Promise(resolve => setTimeout(resolve, 40))
  const write = ui.writes.find(entry => entry.url.endsWith('/update'))
  const payload = write?.body?.skills ?? []
  check('N1a', payload.includes('!pinnote-prototype'), JSON.stringify(payload))

  const after = await applyUpdate('wild', { skills: payload })
  const linked = after.linkedSkills ?? []
  check('N1b', linked.includes('pinnote-prototype') === false, `落盘后 linkedSkills 含它 = ${linked.includes('pinnote-prototype')}`)
  const siblingsBefore = before.filter(name => name !== 'pinnote-prototype')
  check('N2', siblingsBefore.every(name => linked.includes(name)) && linked.length === siblingsBefore.length,
    `${linked.length} 个 vs 期望 ${siblingsBefore.length} 个`)

  // 再打开：撤掉排除项，回到原状
  const ui2 = await createClient({ inventory: buildInventory(await host.tool.execute({ action: 'list' })) })
  await ui2.openOptions('通配场景')
  await ui2.typeSearch('pinnote-prototype')
  const sw2 = ui2.switches.find(s => s.label === 'pinnote-prototype 的技能开关')
  check('N3a', sw2.checked === false, `重新渲染后显示为「关」= ${sw2.checked}`)
  sw2.onChange()
  await new Promise(resolve => setTimeout(resolve, 40))
  const back = ui2.writes.find(entry => entry.url.endsWith('/update'))?.body?.skills ?? []
  check('N3b', back.some(entry => String(entry).startsWith('!')) === false, JSON.stringify(back))
  const restored = await applyUpdate('wild', { skills: back })
  check('N3c', (restored.linkedSkills ?? []).includes('pinnote-prototype'), '打开后重新生效')

  // 未设置 = 全部，也能关掉单个
  const bare = await sceneOf('bare')
  check('N4a', (bare.linkedSkills ?? []).length === ALL_SKILLS.length, `未设置时链进 ${(bare.linkedSkills ?? []).length} 个`)
  const ui3 = await createClient({ inventory: buildInventory(await host.tool.execute({ action: 'list' })) })
  await ui3.openOptions('全部技能')
  const target = ALL_SKILLS[0]
  const sw3 = ui3.switches.find(s => s.label === `${target} 的技能开关`)
  sw3.onChange()
  await new Promise(resolve => setTimeout(resolve, 40))
  const barePayload = ui3.writes.find(entry => entry.url.endsWith('/update'))?.body?.skills ?? null
  check('N4b', Array.isArray(barePayload) && barePayload.length === 1 && barePayload[0] === `!${target}`, JSON.stringify(barePayload))
  const bareAfter = await applyUpdate('bare', { skills: barePayload })
  check('N4c', (bareAfter.linkedSkills ?? []).length === ALL_SKILLS.length - 1
    && (bareAfter.linkedSkills ?? []).includes(target) === false,
  `${(bareAfter.linkedSkills ?? []).length} 个，含它 = ${(bareAfter.linkedSkills ?? []).includes(target)}`)
}

// ── 需求 06：自动关闭 / 投影还原 / 发送闸门 / 放弃需要确认 / 新 MCP 有开关 ──
{
  const faces = { scenePreset: { value: null } }
  const faceOf = key => (faces[key] === undefined ? undefined : {
    getSnapshot: () => faces[key].value,
    subscribe: () => () => {},
  })
  /**
   * 假的 composer 阻塞登记：按真实实现的语义（按 reason 去重、storeFor 给快照），
   * 否则「解锁后仍然锁着」这类缺陷在假实现里根本复现不出来。
   */
  const makeBlocks = () => {
    const stores = new Map()
    const blocks = {
      calls: [],
      storeFor(sessionId) {
        if (!stores.has(sessionId)) {
          stores.set(sessionId, { value: undefined, getSnapshot() { return this.value } })
        }
        return stores.get(sessionId)
      },
      set(sessionId, block) {
        const store = this.storeFor(sessionId)
        if (store.getSnapshot()?.reason === block?.reason) return
        blocks.calls.push({ sessionId, block })
        store.value = block
      },
    }
    return blocks
  }
  const blocks = makeBlocks()
  const fakes = {
    sessions: { binding: () => ({ session: { projections: { faceOf } } }) },
    conversation: { blocks },
  }

  const buildWith = async (overrides = {}) => ({
    ...buildInventory(await host.tool.execute({ action: 'list' })),
    // 真宿主只要登记过会话就一定会回答「我知不知道」，所以默认已知；
    // 只有冷启动那段（会话未恢复）才是 `false`，见 `[G7]`。
    currentSceneKnown: true,
    ...overrides,
  })

  // G1：点一行应用后，面板自己关掉
  const ui = await createClient({ inventory: await buildWith(), fakes })
  ui.click(node => node.props.className === 'sp-trigger')
  await ui.settle()
  const rowOpened = ui.panelOpen()
  const row = ui.find(node => node.props.className === 'sp-row' && String(node.props.children?.[0]?.props?.children ?? '').includes('通配场景'))
  if (row === undefined) throw new Error('找不到「通配场景」这一行')
  row.props.onClick()
  await ui.settle()
  check('G1', rowOpened === true && ui.panelOpen() === false, `打开=${rowOpened} 应用后=${ui.panelOpen()}`)

  // G2：HTTP 说「没选」，投影说「wild」→ 按钮必须显示场景名
  faces.scenePreset.value = 'wild'
  const ui2 = await createClient({
    inventory: await buildWith({ currentScene: null }),
    fakes,
  })
  await ui2.settle()
  check('G2', ui2.triggerLabel() === '通配场景', `按钮文字「${ui2.triggerLabel()}」`)

  // G3：没有场景 → 锁；有场景 → 解锁
  faces.scenePreset.value = null
  const ui3 = await createClient({ inventory: await buildWith({ currentScene: null }), fakes })
  await ui3.settle()
  check('G3a', blocks.storeFor('session-test').getSnapshot()?.reason?.includes('场景') === true,
    JSON.stringify(blocks.storeFor('session-test').getSnapshot() ?? null))

  faces.scenePreset.value = 'wild'
  const ui4 = await createClient({ inventory: await buildWith({ currentScene: null }), fakes })
  await ui4.settle()
  check('G3b', blocks.storeFor('session-test').getSnapshot() === undefined,
    JSON.stringify(blocks.storeFor('session-test').getSnapshot() ?? null))
  faces.scenePreset.value = null

  // G4：不使用预设 = 切到内置「无」；确认后必须真的解锁
  const noneId = (await listScenes()).find(scene => scene.id === 'all')?.id
  let chosen = null
  const baseForG4 = await buildWith()
  const blocks4 = makeBlocks()
  const fakes4 = { ...fakes, conversation: { blocks: blocks4 } }
  const ui5 = await createClient({
    inventory: () => ({ ...baseForG4, currentScene: chosen }),
    fakes: fakes4,
    // 服务端收到 switch 之后，「当前场景」就变成了它 —— 模拟真实响应。
    onWrite: entry => { if (entry.url.endsWith('/switch')) chosen = entry.body.id },
  })
  await ui5.settle()
  const lockedBefore = blocks4.storeFor('session-test').getSnapshot() !== undefined
  ui5.click(node => node.props.className === 'sp-trigger')
  await ui5.settle()
  const optOutButton = ui5.find(node => node.props.className === 'sp-link' && String(node.props.children) === '不使用预设')
  if (optOutButton === undefined) throw new Error('找不到「不使用预设」入口')
  optOutButton.props.onClick()
  ui5.render()
  await ui5.settle()
  const dialogText = ui5.all(node => node.props.className === 'sp-dialog-text').map(node => String(node.props.children)).join('')
  check('G4a', dialogText.includes('切到「无」'), dialogText.slice(0, 40) || '（没出确认框）')

  const confirm = ui5.find(node => node.props.className === 'sp-btn' && String(node.props.children) === '确认切到「无」')
  if (confirm === undefined) throw new Error('找不到确认按钮')
  confirm.props.onClick()
  await new Promise(resolve => setTimeout(resolve, 60))
  ui5.render()
  await ui5.settle()
  const switchWrite = ui5.writes.find(entry => entry.url.endsWith('/switch'))
  check('G4b', switchWrite?.body?.id === noneId, JSON.stringify(switchWrite?.body ?? null))
  check('G4c', lockedBefore && blocks4.storeFor('session-test').getSnapshot() === undefined,
    `之前锁着=${lockedBefore} 现在=${JSON.stringify(blocks4.storeFor('session-test').getSnapshot() ?? null)}`)
  check('G4d', ui5.triggerLabel() === '无', `按钮文字「${ui5.triggerLabel()}」`)

  // G5：上游新增的 MCP 默认关，但面板里必须有它的开关
  faces.scenePreset.value = 'wild'
  const ui6 = await createClient({ inventory: await buildWith({ currentScene: null }), fakes })
  await ui6.settle()
  await ui6.openOptions('通配场景')
  const newSwitch = ui6.switches.find(s => s.label === 'brand-new-mcp 的 MCP 开关')
  check('G5a', newSwitch !== undefined && newSwitch.checked === false, `有开关=${newSwitch !== undefined} 关=${newSwitch?.checked}`)
  newSwitch.onChange()
  await new Promise(resolve => setTimeout(resolve, 40))
  const mcpPayload = ui6.writes.find(entry => entry.url.endsWith('/update'))?.body?.mcp ?? []
  check('G5b', mcpPayload.includes('brand-new-mcp'), JSON.stringify(mcpPayload))

  // G7：冷启动「还不知道」≠「没选」。
  //
  // 停 dsh 久了，会话恢复（重放日志、拉起 Agent）要更久。这段时间里宿主没有活
  // Agent、客户端也拿不到投影面 —— 两边都只能说「不知道」。界面不许把这句
  // 「不知道」当成「没选」，否则用户会先看到「选择场景」被锁，随后又自己跳成
  // 上次的预设（用户报的正是这个）。
  const blocks7 = makeBlocks()
  const fakes7 = { sessions: { binding: () => undefined }, conversation: { blocks: blocks7 } }
  const ui7 = await createClient({
    inventory: await buildWith({ currentScene: null, currentSceneKnown: false }),
    fakes: fakes7,
  })
  await ui7.settle()
  check('G7a', ui7.triggerLabel() !== '选择场景', `按钮文字「${ui7.triggerLabel()}」`)
  check('G7b', blocks7.storeFor('session-test').getSnapshot() === undefined,
    JSON.stringify(blocks7.storeFor('session-test').getSnapshot() ?? null))
}


// ── 需求 07 D：会话运行中也能切换 ─────────────────────────────
{
  const fakeAgent = {
    id: 's1',
    session: {},
    ctx: { tools: { getAll: () => [], restrict: () => () => {} }, effect: () => () => {} },
  }
  // 回合开着（openTurnStartSeq 非空）时也允许切。
  const midTurn = await bootHost({ home, servers, sceneDir, agent: fakeAgent, boundary: { openTurnStartSeq: 5 } })
  const command = midTurn.commands.get('scene')
  check('G6a', command !== undefined, '注册了 /scene 命令')

  // 先确认命令真的跑起来了：不存在的场景应当报「没有场景」。
  const bogus = await command.handler({ agent: fakeAgent, rawInput: 'no-such-scene' })
  check('G6b', bogus.kind === 'error' && String(bogus.text).includes('没有场景'), String(bogus.text).slice(0, 60))

  // 真正要断言的：不会被「等回合结束」挡掉。
  // 这一条只能断到「不是被闸门拒绝」——写会话日志需要真实 Session 对象，
  // 探针里没有，所以它会因为落盘失败而报别的错。
  const mid = await command.handler({ agent: fakeAgent, rawInput: 'wild' })
  check('G6c', String(mid.text ?? '').includes('等它结束') === false, String(mid.text ?? '').slice(0, 80))
  await midTurn.fiber.dispose()
}

// ── 需求 11：闸门依赖的服务迟到 / 会话迟到恢复 ─────────────
{
  const makeBlocks = () => {
    const stores = new Map()
    return {
      calls: [],
      storeFor(sessionId) {
        if (!stores.has(sessionId)) stores.set(sessionId, { value: undefined, getSnapshot() { return this.value } })
        return stores.get(sessionId)
      },
      set(sessionId, block) {
        const store = this.storeFor(sessionId)
        if (store.getSnapshot()?.reason === block?.reason) return
        this.calls.push({ sessionId, block })
        store.value = block
      },
    }
  }
  const makeSessions = value => ({
    binding: () => ({
      session: { projections: { faceOf: () => ({ getSnapshot: () => value, subscribe: () => () => {} }) } },
    }),
    list: createSnapshotStore([]),
  })

  // K5：`conversation` 服务在本插件之后才注册 —— 闸门必须在它到位后立刻生效。
  // 一次性 get 的写法在这里会永久拿不到 blocks（用户报的「新建对话不拦截」）。
  const blocks5 = makeBlocks()
  const ui5 = await createClient({
    inventory: { ...buildInventory(await host.tool.execute({ action: 'list' })), currentScene: null, currentSceneKnown: true },
    fakes: { sessions: makeSessions(null) },
  })
  await ui5.settle()
  const before5 = blocks5.storeFor('session-test').getSnapshot()
  ui5.provide('conversation', { blocks: blocks5 })
  await ui5.settle()
  const after5 = blocks5.storeFor('session-test').getSnapshot()
  check('K5', before5 === undefined && after5?.reason?.includes('场景') === true,
    `服务到位前=${JSON.stringify(before5 ?? null)} 到位后=${JSON.stringify(after5 ?? null)}`)

  // K6：会话晚一点才恢复（先是「不知道」，随后清单变化 + 投影出现）——
  // 按钮必须自己从「…」恢复成场景名，不需要用户再切一次会话。
  let served = { ...buildInventory(await host.tool.execute({ action: 'list' })), currentScene: null, currentSceneKnown: false }
  const sessions6 = makeSessions(undefined)
  sessions6.binding = () => undefined
  const blocks6 = makeBlocks()
  const ui6 = await createClient({
    inventory: () => served,
    fakes: { sessions: sessions6, conversation: { blocks: blocks6 } },
  })
  await ui6.settle()
  const before6 = ui6.triggerLabel()
  served = { ...served, currentScene: 'wild', currentSceneKnown: true }
  sessions6.binding = () => ({
    session: { projections: { faceOf: () => ({ getSnapshot: () => 'wild', subscribe: () => () => {} }) } },
  })
  sessions6.list.set([{ id: 'session-test' }])
  await new Promise(resolve => setTimeout(resolve, 80))
  ui6.render()
  await ui6.settle()
  check('K6', before6 === '…' && ui6.triggerLabel() === '通配场景',
    `恢复前「${before6}」恢复后「${ui6.triggerLabel()}」`)

  // K7：清单一直没回来，但投影已经明确说「没选」—— 必须照锁。
  // 早退「store.data === undefined 就不锁」会让一次失败的清单请求把闸门整个关掉。
  const blocks7 = makeBlocks()
  const sessions7 = makeSessions(null)
  const ui7 = await createClient({
    inventory: () => undefined,
    fakes: { sessions: sessions7, conversation: { blocks: blocks7 } },
  })
  await ui7.settle()
  check('K7', blocks7.storeFor('session-test').getSnapshot()?.reason?.includes('场景') === true,
    JSON.stringify(blocks7.storeFor('session-test').getSnapshot() ?? null))

  // K8：`sessions` 必须写进 Cordis 的 inject 依赖 —— 一次性 `ctx.get('sessions')`
  // 受注册顺序影响，服务迟到时投影源和会话清单订阅会一起静默失效。
  check('K8', Array.isArray(ui7.plugin?.inject)
    && ui7.plugin.inject.includes('slots') && ui7.plugin.inject.includes('sessions'),
    JSON.stringify(ui7.plugin?.inject))

  // K9：DSH 0.3.0 的 `faceOf` 在绑定存在时**总是**返回一个面，投影还没
  // seed 时 `getSnapshot()` 是 `undefined` —— 那表示「还不知道」，不是「没选」。
  const blocks9 = makeBlocks()
  const ui9 = await createClient({
    inventory: { ...buildInventory(await host.tool.execute({ action: 'list' })), currentScene: null, currentSceneKnown: false },
    fakes: {
      sessions: {
        binding: () => ({
          session: {
            projections: {
              faceOf: () => ({ getSnapshot: () => undefined, subscribe: () => () => {} }),
            },
          },
        }),
      },
      conversation: { blocks: blocks9 },
    },
  })
  await ui9.settle()
  check('K9', ui9.triggerLabel() === '…' && blocks9.storeFor('session-test').getSnapshot() === undefined,
    `按钮文字「${ui9.triggerLabel()}」 锁=${JSON.stringify(blocks9.storeFor('session-test').getSnapshot() ?? null)}`)
}

// 汇总必须放在**所有**断言之后，否则后加的断言不计入退出码（等于白写）。
const failed = results.filter(entry => entry.ok === false)
console.log(`\n${failed.length === 0 ? 'PASS' : `FAIL ${failed.length} 项`}（共 ${results.length} 项）`)
process.exitCode = failed.length === 0 ? 0 : 1
await host.fiber.dispose()
