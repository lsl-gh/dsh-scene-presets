/**
 * 回归测试：场景状态的「未知 / 没选 / 已选」三态（需求 09）。
 *
 * 走真实 GET 路由 `/api/scene-presets`，只断言响应体里的
 * `currentScene` + `currentSceneKnown` —— 界面据此决定要不要提示「选择场景」。
 *
 * 跑法：
 *   ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/dsh-desktop test/scene-state-known.mjs
 */
import { join } from 'node:path'
import { homedir } from 'node:os'
import { tempSceneDir, bootHost } from './harness.mjs'
const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
const sceneDir = tempSceneDir({ 'wild.yaml': 'id: wild\nname: 通配场景\n' })
const fakeAgent = {
  id: 's1', session: {},
  ctx: { tools: { getAll: () => [], restrict: () => () => {} }, effect: () => () => {} },
}
const ask = async boot => {
  const route = boot.routes.get('/api/scene-presets')
  if (route === undefined) throw new Error('没有注册 /api/scene-presets 路由')
  const res = await route.fetch(new Request('http://dsh.invalid/api/scene-presets?sessionId=s1'))
  return res.json()
}
const cases = [
  // 冷启动：会话没恢复（没有活 Agent）、日志也读不回 → 不知道
  { label: '冷启动', opts: { agent: undefined, loggedScene: undefined }, want: { currentScene: null, currentSceneKnown: false } },
  // 已恢复但日志里确实没记过场景 → 已知 = 没选
  { label: '已恢复·没选', opts: { agent: fakeAgent, loggedScene: null }, want: { currentScene: null, currentSceneKnown: true } },
  // 已恢复且日志里有场景 → 已知 = wild
  { label: '已恢复·选了', opts: { agent: fakeAgent, loggedScene: 'wild' }, want: { currentScene: 'wild', currentSceneKnown: true } },
]
let bad = 0
for (const item of cases) {
  const boot = await bootHost({ home, servers: [], sceneDir, ...item.opts })
  const body = await ask(boot)
  const ok = body.currentScene === item.want.currentScene && body.currentSceneKnown === item.want.currentSceneKnown
  if (!ok) bad += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${item.label} → currentScene=${JSON.stringify(body.currentScene)} known=${body.currentSceneKnown}`)
  await boot.fiber.dispose()
}
process.exitCode = bad === 0 ? 0 : 1
