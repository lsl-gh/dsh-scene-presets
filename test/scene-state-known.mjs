/**
 * 回归测试：场景状态的「未知 / 没选 / 已选」三态（需求 09 + 10）。
 *
 * 走真实 GET 路由 `/api/scene-presets`，断言 `currentScene` + `currentSceneKnown`。
 * 关键一条：会话活着但投影还没 fold 到它时，`stateOf()` 返回 undefined ——
 * 那**不等于**「日志里没记录」，必须仍然算「已知」。
 *
 * 跑法：
 *   ELECTRON_RUN_AS_NODE=1 /opt/dsh-desktop/deepseek-harness test/scene-state-known.mjs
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
  const res = await route.fetch(new Request('http://dsh.invalid/api/scene-presets?sessionId=s1'))
  return res.json()
}

let bad = 0
const cases = [
  // ① 会话活着，但投影还没 fold 到它（真实 `stateOf` 返回 undefined）：
  //    这是「已知」——日志里没记录就是没选，必须锁住输入框。
  //    用户报的「新建会话不拦截」「大部分会话停在…」都是这一条。
  {
    label: '会话活着·投影未 fold',
    opts: { agent: fakeAgent, loggedScene: undefined },
    want: { currentScene: null, currentSceneKnown: true },
  },
  // ② 会话活着，日志里记着场景：显示场景名。
  {
    label: '会话活着·日志有场景',
    opts: { agent: fakeAgent, loggedScene: 'wild' },
    want: { currentScene: 'wild', currentSceneKnown: true },
  },
  // ③ 会话没恢复（没有活 Agent）：真的不知道，不许冒充「没选」。
  {
    label: '会话未恢复',
    opts: { agent: undefined, loggedScene: undefined },
    want: { currentScene: null, currentSceneKnown: false },
  },
]

for (const item of cases) {
  const boot = await bootHost({ home, servers: [], sceneDir, ...item.opts })
  const body = await ask(boot)
  const ok = body.currentScene === item.want.currentScene && body.currentSceneKnown === item.want.currentSceneKnown
  if (!ok) bad += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${item.label} → currentScene=${JSON.stringify(body.currentScene)} known=${body.currentSceneKnown}`)
  await boot.fiber.dispose()
}

// ④ 按需登记：连续问两次，第二次必须仍然「已知」（登记后不再走回读）。
{
  const boot = await bootHost({ home, servers: [], sceneDir, agent: fakeAgent, loggedScene: undefined })
  const first = await ask(boot)
  const second = await ask(boot)
  const ok = first.currentSceneKnown === true && second.currentSceneKnown === true
  if (!ok) bad += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} 按需登记 → 第一次=${first.currentSceneKnown} 第二次=${second.currentSceneKnown}`)
  await boot.fiber.dispose()
}

console.log(bad === 0 ? 'PASS 全部通过' : `FAIL ${bad} 项`)
process.exitCode = bad === 0 ? 0 : 1
