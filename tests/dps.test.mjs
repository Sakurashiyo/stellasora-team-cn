import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import data from '../../tools/dps-input.js'
import { createEngine } from '../src/lib/dps-engine.mjs'

const engine = createEngine(data)
const { teams } = JSON.parse(readFileSync(new URL('../../assets/data/team-dps-summary.json', import.meta.url), 'utf8'))

test('默认参数与总览一致，反向遍历重复计算不污染缓存', () => {
  const before = JSON.stringify(data)
  assert.equal(Object.keys(teams).length, data.presetTeams.length)
  for (const team of [...data.presetTeams, ...data.presetTeams.slice().reverse()]) {
    const result = engine.compute(team, engine.defaultsFor(team))
    const summary = teams[team.id]
    for (const key of ['dps', 'dmg60', 'dmg180']) {
      assert.ok(Math.abs(result[key] / summary[key] - 1) < 1e-10, `${team.id} ${key} 请重新生成总览`)
    }
    assert.equal(result.rows[0].calibration, summary.calibration)
    assert.deepEqual(summary.members.map(m => m.id), team.chars)
    result.rows.forEach((row, i) => {
      const member = summary.members[i]
      assert.ok(Math.abs(row.dps - member.dps) < 1e-5)
      assert.equal(row.parts[member.type], Math.max(...Object.values(row.parts)))
    })
  }
  assert.equal(JSON.stringify(data) === before, true)
})

test('旧版保存参数补齐新战斗条件，保留零防御与手动技能等级', () => {
  const team = data.presetTeams[0]
  const id = team.chars[0]
  const saved = { def: 0, chars: { [id]: { skills: { normal: 7 } } } }
  const state = engine.mergedState(team, saved)
  assert.equal(state.def, 0)
  assert.equal(state.res, 250)
  assert.equal(state.chars[id].skills.normal, 7)
  assert.equal(state.scenario.enemyTier, 'boss')
  assert.deepEqual(state.secLv, [[0, 0], [0, 0], [0, 0]])
  assert.ok(engine.compute(team, state).dps > 0)
})
