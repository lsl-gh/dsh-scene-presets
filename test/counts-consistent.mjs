/**
 * 回归测试：面板行尾的数字，必须和勾选页里能数出来的开关一致。
 *
 * 期望值来自独立真相源（Host 的 inventory），而「显示为几个开」是从真实渲染
 * 出来的 Switch 里数的 —— 不是用测试自己的匹配逻辑推的，否则就是同义反复。
 *
 * 断言：
 *   B 行尾技能数 = 显示为「开」的技能数（白名单里的 * 通配要被认出来）
 *   C 行尾 MCP 数  = 显示为「开」的 MCP 数（profile 里没有的名字不该算）
 *   D 首屏就能看到已选项（已生效的排在前面）
 *   E1/E2/E3 白名单里混进一个「上游不存在」的名字后，一级页 / 二级页 / 开关 三处仍是同一个数
 *   F 写回按上游对账（落盘的数组里没有幽灵）
 *
 * 跑法：
 *   ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/counts-consistent.mjs
 */
import { join } from 'node:path'
import { homedir } from 'node:os'
import { bootHost, createClient, skillNames } from './harness.mjs'

const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const profile = process.env.DSH_PROFILE ?? 'desktop'

// ── 1. 真相源：真实 profile + 真实技能库跑 Host 的 inventory ──
const host = await bootHost({ home, profile })
const listed = await host.tool.execute({ action: 'list' })
const daily = listed.scenes.find(scene => scene.id === 'daily')
if (daily === undefined) throw new Error('没有 daily 场景')

const inventory = {
  sceneDir: listed.sceneDir,
  currentScene: null,
  agentPreset: 'standard',
  servers: host.servers,
  skills: skillNames(home),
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
const ui = await createClient({ inventory })
console.log('=== 清单里四行的行尾文字')
for (const text of ui.rowTexts()) console.log('  ', text)

// 一级页的行尾文字只在面板刚打开、还没进二级页时存在。
const rowsBefore = await ui.openOptions('日常')

const mcpSwitches = ui.switches.filter(s => String(s.label ?? '').endsWith('的 MCP 开关'))
const skillSwitches = ui.switches.filter(s => String(s.label ?? '').endsWith('的技能开关'))
const mcpOn = mcpSwitches.filter(s => s.checked === true)
const skillOn = skillSwitches.filter(s => s.checked === true)

const rowDailyText = rowsBefore.find(text => text.includes('个 MCP'))
const rowMcp = Number(/^(\d+) 个 MCP/u.exec(rowDailyText)?.[1])
const rowSkill = Number(/·\s*(\d+) 个技能/u.exec(rowDailyText)?.[1])

console.log('\n=== 勾选页实测（真实渲染出来的开关）')
console.log('  MCP 开关:', mcpSwitches.length, '个（可见），其中开', mcpOn.length)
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

// ── 3. 第二轮：白名单里混进一个上游不存在的名字 ──────────────
//
// 二级页标题曾经拿白名单原文长度当「已选」，与真开关数是两个表达式。
// 注入幽灵后两个数必然分岔 —— 不依赖用户自己的 yaml 里恰好有没有残留
// （清完文件后那种断言会变成永远绿的空断）。
const GHOST = 'ghost-not-in-profile'
if ((daily.linkedServers ?? []).includes(GHOST)) throw new Error(`${GHOST} 不该出现在 linkedServers 里`)

ui.setInventory({
  ...inventory,
  scenes: inventory.scenes.map(scene => scene.id === 'daily'
    ? { ...scene, mcp: [...(scene.mcp ?? []), GHOST] }
    : scene),
})
ui.writes.length = 0
await ui.remount('session-test')

const ghostRows = await ui.openOptions('日常')
const ghostRowText = ghostRows.find(text => text.includes('个 MCP'))
const rowMcpGhost = Number(/^(\d+) 个 MCP/u.exec(ghostRowText)?.[1])

const mcpGroupText = ui.groupTexts().find(text => text.startsWith('MCP 服务器'))
const titlePicked = Number(/（(\d+) \//u.exec(mcpGroupText)?.[1])

const ghostMcpSwitches = ui.switches.filter(s => String(s.label ?? '').endsWith('的 MCP 开关'))
const ghostMcpOn = ghostMcpSwitches.filter(s => s.checked === true)
const ghostHasSwitch = ghostMcpSwitches.some(s => String(s.label ?? '').startsWith(GHOST))

console.log('\n=== 第二轮：白名单里带一个上游不存在的名字（' + GHOST + '）')
console.log('  一级页行尾:', ghostRowText)
console.log('  二级页标题:', mcpGroupText)
console.log('  亮着的 MCP 开关:', ghostMcpOn.length, '个')
console.log('  幽灵名字有没有开关:', ghostHasSwitch ? '有（不该有）' : '没有')

const e1 = rowMcpGhost === titlePicked
const e2 = titlePicked === ghostMcpOn.length
const e3 = ghostHasSwitch === false
console.log(`[E1] 一级页 ${rowMcpGhost} == 二级页标题 ${titlePicked} → ${e1 ? 'PASS' : 'FAIL'}`)
console.log(`[E2] 二级页标题 ${titlePicked} == 亮着的开关 ${ghostMcpOn.length} → ${e2 ? 'PASS' : 'FAIL'}`)
console.log(`[E3] 上游不存在的名字没有开关 → ${e3 ? 'PASS' : 'FAIL'}`)

// ── 4. 写回按上游对账 ────────────────────────────────────────
const firstSwitch = ghostMcpSwitches.find(s => s.checked === true)
if (firstSwitch === undefined) throw new Error('找不到一个亮着的 MCP 开关')
firstSwitch.onChange()
await new Promise(resolve => setTimeout(resolve, 40))

const write = ui.writes.find(entry => entry.url.endsWith('/update'))
const writtenMcp = Array.isArray(write?.body?.mcp) ? write.body.mcp : undefined
const fOk = writtenMcp !== undefined && !writtenMcp.includes(GHOST)
console.log(`[F] 写回的 mcp 数组：${writtenMcp === undefined ? '（没有写回）' : JSON.stringify(writtenMcp)}`)
console.log(`    不含幽灵 → ${fOk ? 'PASS' : 'FAIL'}`)

const allPassed = passed && e1 && e2 && e3 && fOk
console.log('\n' + (allPassed ? 'PASS 两级页面的数字与开关全部一致' : 'FAIL 仍有数字与开关对不上'))
process.exitCode = allPassed ? 0 : 1
await host.fiber.dispose()
