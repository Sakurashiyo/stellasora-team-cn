import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import data from '../../tools/dps-input.js'
import { createEngine } from '../src/lib/dps-engine.mjs'

const engine = createEngine(data)

test('训练木桩按实测记录复现小禾单发和累计伤害', () => {
  for (const [level, normal, crit, hits, crits, total] of [
    [31, 10167, 15811, 102, 9, 1087830],
    [5, 2110, 3194, 90, 2, 192068],
  ]) {
    const high = level === 31
    const atk = high ? 13927 * 2.165 : 8497 * 1.558
    const multiplier = data.hitSchedule.chars.xiaohe.skillHits.normalAtk.normal[6]
    const raw = atk * multiplier * (high ? 1.108 * 2.065 : 1.072 * 1.009)
      * engine.defenseFactor(500, 0) * engine.resistanceFactor(250, 0, 0)
    const shot = engine.normalHit(raw, high ? 1.5552 : 1.5138)
    assert.equal(shot.normal, normal)
    assert.equal(shot.crit, crit)
    assert.equal((hits - crits) * shot.normal + crits * shot.crit, total)
  }
})

test('木桩与配队共用养成输入，技能修改同步生效', () => {
  for (const team of data.presetTeams) {
    const state = engine.defaultsFor(team)
    const before = structuredClone(state)
    const result = engine.compute(team, state, true)
    assert.ok(Number.isFinite(result.dps) && result.dps > 0, team.name)
    assert.deepEqual(state, before)
    assert.ok(result.rows.every(row => !('shot' in row)))
  }
})

test('所有角色均有木桩动画周期，整套连招不重复乘段数', () => {
  for (const { id } of data.characters) {
    const c = engine.attackCycle(id, undefined, true)
    assert.equal(c.source, 'animation', id)
    assert.ok(Number.isInteger(c.ms) && c.ms > 0 && Number.isInteger(c.casts) && c.casts > 0, id)
  }
  assert.deepEqual(engine.attackCycle('feilengcui', undefined, true), { ms: 6033, casts: 1, source: 'animation' })
  assert.deepEqual(engine.attackCycle('hupo', undefined, true), { ms: 4417, casts: 12, source: 'animation' })
  assert.equal(engine.attackCycle('unknown', undefined, true).source, 'estimate')
})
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

test('角色普攻周期独立，手动值跨模式保存，非法值回退', () => {
  const team = data.presetTeams.find(t => t.chars[0] !== 'xiaohe')
  const id = team.chars[0]
  const state = engine.defaultsFor(team)
  const baseline = engine.attackCycle(id, undefined, true)
  const auto = createEngine({ ...data, hitSchedule: { chars: { [id]: { ...data.hitSchedule.chars[id], normalCycle: { ms: 2000, casts: 1 } } } } })
  assert.equal(auto.attackCycle(id, undefined, true).source, 'measured')
  assert.equal(auto.attackCycle(id, undefined, false).ms, 2000)
  const base = engine.compute(team, state, true).rows[0]
  const measured = auto.compute(team, state, true).rows[0]
  assert.ok(base.basicDps > 0 && Math.abs(measured.basicDps / base.basicDps - baseline.ms / (2000 * baseline.casts)) < 1e-8)
  assert.deepEqual(engine.attackCycle('xiaohe', undefined, true), { ms: 5200, casts: 6, source: 'animation' })
  assert.equal(engine.attackCycle('xiaohe', { ms: 4000, casts: 6 }, true).source, 'custom')
  assert.equal(engine.attackCycle(id, { ms: 0, casts: 2 }, true).source, 'animation')
  state.chars[id].cycle = { ms: 2000, casts: 3 }
  const saved = engine.mergedState(team, state)
  for (const mode of [true, false]) {
    const cycle = engine.attackCycle(id, saved.chars[id].cycle, mode)
    assert.equal(cycle.casts * 1000 / cycle.ms, 1.5)
    assert.equal(cycle.source, 'custom')
  }
})

test('木桩锁定属性，按动画和协奏等级计算，保留原配队', () => {
  const team = data.presetTeams.find(t => t.chars.join() === 'xiaohe,gerui,leafia')
  const patterns = data.noteEffects.patterns
  const p009 = { ...patterns.p009, h1: { ...patterns.p009.h1, reqs: [{}, {}], effects: [] } }
  const engine = createEngine({ ...data, noteEffects: { ...data.noteEffects, patterns: { ...patterns, p009 } } })
  const state = engine.defaultsFor(team)
  state.def = 0
  state.main = ['p009']
  state.secLv = [[2, 0]]
  state.chars.xiaohe.skills.normal = 7
  state.chars.xiaohe.emblemCfg = -1
  const before = structuredClone(state)
  const result = engine.compute(team, state, true)
  const row = result.rows[0]
  assert.equal(row.defFactor, 0.5)
  assert.equal(row.erAmend, 0.75)
  assert.equal(result.dmg60, result.dps * 60)
  assert.equal(result.dmg180, result.dps * 180)
  assert.ok(result.rows.every(r => r.calibration === 1))
  assert.ok(Math.abs(row.perTypeRate.normal - row.extra.normal - 0.393 * 6 / 5.2) < 1e-9)
  const auto = engine.compute(team, { ...state, secLv: [[1, 0]] }, true)
  assert.ok(Math.abs(row.mods.elementDmg - auto.rows[0].mods.elementDmg - 0.025) < 1e-9)
  assert.deepEqual(state, before)
  assert.equal(engine.compute(team, state).rows[0].defFactor, 1)
})

test('优叶观测点按十秒五次计，不重复计入三十秒变体', () => {
  const team = data.presetTeams.find(t => t.chars.join() === 'xiaohe,gerui,leafia')
  const state = engine.defaultsFor(team)
  state.chars.leafia.skills.support = 10
  const row = engine.compute(team, state, true).rows[2]
  assert.ok(Math.abs(row.perTypeRate.normal - row.extra.normal - (3.27 + 5 * 3.97) / row.cd.support) < 1e-8)
})
