/**
 * 配队「打桩 · 理论伤害期望」，算法照搬旧版 assets/js/dps.js（改公式时两边要一起改）。
 * 默认值来自配队：潜能、推荐秘纹；技能等级 / 纹章按队伍流派匹配。
 * 用户的调整只存在本机 localStorage（ss_dps_v1，与旧版通用）。
 */
import { emblemConfigs } from './emblem'
import type { Character, DataFiles, Team } from './types'

export type DpsData = Pick<DataFiles, 'characters' | 'character-skills' | 'character-stats' | 'potential-levels' | 'disc-skills' | 'char-builds' | 'emblems' | 'char-emblems' | 'dps-data'>
export const SKILL_KEYS = ['normal', 'main', 'support', 'ult'] as const
export type SkillKey = (typeof SKILL_KEYS)[number]
export interface CharState { level: number; skills: Record<SkillKey, number>; emblemCfg: number }
export interface DpsState { def: number; chars: Record<string, CharState>; pots: Record<string, number>[]; main: string[]; sub: string[] }
export interface DpsRow { char: Character; atk: number; critRate: number; critDmg: number; dps: number }
export interface DpsResult { dps: number; dmg60: number; dmg180: number; rows: DpsRow[]; defFactor: number }

const LS_KEY = 'ss_dps_v1'
const ROT = { normal: 3, main: 8, support: 15 } // 秒 / 次
const ULT_CD = 30 // 固定输出轴：绝招按 30 秒一次

function readAll(): Record<string, any> {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {} } catch { return {} }
}
function writeAll(m: Record<string, any>) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(m)) } catch { /* 隐私模式 */ }
}
export const saveState = (id: string, st: DpsState) => writeAll({ ...readAll(), [id]: st })
export function clearState(id: string) {
  const m = readAll()
  delete m[id]
  writeAll(m)
}

const toNum = (v: unknown) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0 }
const pct = (v: string) => { const n = parseFloat(v); return !Number.isFinite(n) ? 0 : v.includes('%') ? n / 100 : n }

const STYLE_KEYS: Record<string, string[]> = { 普攻流: ['普攻'], 技伤流: ['技伤', '主控'], 绝招流: ['绝招'], 印记流: ['印记'], 仆从流: ['仆从', '召唤'], 混伤流: ['混伤', '主控'] }
export const emblemsOf = (data: DpsData, id: string) => emblemConfigs(data['char-emblems'].emblems?.[id])

export function defaultsFor(data: DpsData, team: Team): DpsState {
  const keys = STYLE_KEYS[team.tags?.style ?? ''] ?? []
  const match = (name: string | undefined, words: string[]) => words.some(k => (name ?? '').includes(k))
  const st: DpsState = {
    def: 500,
    chars: {},
    pots: (team.pots ?? []).map(p => ({ ...(p as Record<string, number>) })),
    main: (team.mainPatterns ?? []).filter((x): x is string => !!x).slice(0, 3),
    sub: (team.subPatterns ?? []).filter((x): x is string => !!x).slice(0, 3),
  }
  for (const cid of team.chars ?? []) {
    const char = data.characters.characters.find(c => c.id === cid)
    if (!char) continue
    const build = (data['char-builds'].builds?.[char.id] ?? []).find(b => match(b.name, keys))
    const skills = { normal: 1, main: 1, support: 1, ult: 1 }
    for (const k of SKILL_KEYS) if (build?.skills?.[k]) skills[k] = build.skills[k]
    const cfgs = emblemsOf(data, char.id)
    let ci = cfgs.findIndex(c => match(c.name, keys))
    // 流派匹配不到时按站位挑一套推荐，再没有就用第一套
    if (ci < 0 && cfgs.length) {
      const pos = team.chars!.indexOf(cid) === 0 ? ['主控', '前台', '前排', '站场'] : ['后排', '后台', '援护', '辅助']
      ci = Math.max(0, cfgs.findIndex(c => match(c.name, pos)))
    }
    st.chars[char.id] = { level: 90, skills, emblemCfg: ci }
  }
  return st
}

/** 队伍默认值 + 本机保存过的调整 */
export function mergedState(data: DpsData, team: Team): DpsState {
  const def = defaultsFor(data, team)
  const saved = readAll()[team.id]
  if (!saved) return def
  const chars: DpsState['chars'] = {}
  for (const [cid, d] of Object.entries(def.chars)) {
    const s = saved.chars?.[cid] ?? {}
    chars[cid] = {
      level: Number(s.level) || d.level,
      skills: { ...d.skills, ...s.skills },
      emblemCfg: s.emblemCfg !== undefined ? Number(s.emblemCfg) : d.emblemCfg,
    }
  }
  return {
    def: saved.def != null && saved.def !== '' ? Number(saved.def) : 500,
    chars,
    pots: saved.pots || def.pots,
    main: saved.main || def.main,
    sub: saved.sub || def.sub,
  }
}

type Acc = Record<string, number>
interface Extra { potAdd: Record<string, number>; skillAdd: Record<string, number> }

const EMBLEM_STAT: Record<string, [string, number]> = {
  atk: ['atkFlat', 1], 'atk-pct': ['atkPct', 100], 'crit-rate': ['critRate', 100], 'crit-dmg': ['critDmg', 100], 'skill-dmg': ['skill', 100],
  'ultimate-dmg': ['ult', 100], 'minion-dmg': ['minion', 100], 'auto-attack-dmg': ['normal', 100], 'elemental-dmg': ['elemental', 100],
  'elemental-pen': ['pen', 1], 'mark-dmg': ['mark', 100], hp: ['hpFlat', 1], 'hp-pct': ['hpPct', 100],
}
const EMBLEM_SKILL: Record<string, string> = { 'main-skill': 'main', 'support-skill': 'support', ultimate: 'ult', 'auto-attack': 'normal' }

/** 一整套纹章 = 70 / 80 / 90 三档共 9 个，全部计入 */
function emblemBonuses(data: DpsData, levels: Record<string, any[]>, acc: Acc, extra: Extra) {
  const attrs = data.emblems.attrs ?? []
  for (const e of ['lv70', 'lv80', 'lv90'].flatMap(l => levels[l] ?? [])) {
    if (!e?.id) continue
    if (e.id === 'potential') { extra.potAdd[e.pot] = (extra.potAdd[e.pot] || 0) + (Number(e.lv) || 0); continue }
    const values = attrs.find(a => a.id === e.id)?.values ?? []
    if (!values.length) continue
    const n = toNum(values[Math.max(0, Math.min((Number(e.tier) || 1) - 1, values.length - 1))])
    if (!n) continue
    const stat = EMBLEM_STAT[e.id]
    if (stat) acc[stat[0]] = (acc[stat[0]] || 0) + n / stat[1]
    const skill = EMBLEM_SKILL[e.id]
    if (skill) extra.skillAdd[skill] = (extra.skillAdd[skill] || 0) + (Number(e.tier) || 0)
  }
}

const POT_LABELS: Record<string, string> = {
  'Skill DMG': 'skill', 'Ultimate DMG': 'ult', 'Minion DMG': 'minion', 'Auto Attack DMG': 'normal', 'Normal Attack DMG': 'normal', 'Elemental DMG': 'elemental',
  'Umbra DMG': 'elemental', 'Lux DMG': 'elemental', 'Aqua DMG': 'elemental', 'Ignis DMG': 'elemental', 'Ventus DMG': 'elemental', 'Terra DMG': 'elemental',
}
/** 没有逐级加成数据时，从潜能参数里认增伤标签 */
function potentialBonuses(data: DpsData, char: Character, pots: Record<string, number>, acc: Acc) {
  const levels = data['potential-levels'][char.id] ?? {}
  for (const p of char.potentials) {
    const lv = Number(pots[p.name] || 0)
    const params = levels[p.potId]?.params
    if (!lv || !params) continue
    for (let i = 0; i < params.length; i++) {
      const key = params[i]?.length === 1 ? POT_LABELS[String(params[i][0])] : undefined
      const arr = params[i + 1]
      if (!key || !arr?.length) continue
      const raw = String(arr[Math.max(0, Math.min(lv - 1, arr.length - 1))])
      const v = raw.includes('%') ? toNum(raw) : 0
      if (v > 0 && v < 500) acc[key] += v / 100
    }
  }
}

function charBase(data: DpsData, char: Character, level: number) {
  const out = { atk: 0, hp: 0, critRate: 0.05, critDmg: 1.5, cd: { main: 0, support: 0 } }
  const extra = data['dps-data'].chars?.[char.id]
  if (extra?.stats?.length) {
    let best: number[] | undefined
    for (const r of extra.stats) if (r && Number(r[0]) <= level) best = r
    best ??= extra.stats[0]
    out.atk = Number(best![1]) || 0
    out.hp = Number(best![4]) || 0
    out.critRate = Number(best![2]) || 0.05
    out.critDmg = Number(best![3]) || 1.5
    out.cd.main = Number(extra.cd?.main) || 0
    out.cd.support = Number(extra.cd?.support) || 0
    return out
  }
  const rows = data['character-stats'][char.id] ?? []
  let best: number[] | undefined
  for (const r of rows) if (r && Number(r[0]) <= level) best = r
  out.atk = Number((best ?? rows[0])?.[2]) || 0
  return out
}

/** 没有分段倍率时的兜底：参数百分比求和 */
function skillMult(data: DpsData, char: Character, key: string, lv: number) {
  const params = data['character-skills'][char.id]?.[key]?.params
  if (!params) return 0
  const idx = Math.max(0, Math.min((Number(lv) || 1) - 1, 30))
  let total = 0
  for (const arr of params) {
    if (!Array.isArray(arr) || !arr.length) continue
    const raw = String(arr[Math.min(idx, arr.length - 1)])
    if (!raw.includes('%')) continue
    const v = pct(raw)
    if (v > 0 && v < 50) total += v
  }
  return total
}

const NOTE_STAT: Record<string, [string, number]> = {
  'Melody of Pummel': ['atkPct', 0.003], 'Melody of Luck': ['critRate', 0.001], 'Melody of Burst': ['critDmg', 0.0046], 'Melody of Stamina': ['hpPct', 0.003],
  'Melody of Focus': ['normal', 0.012], 'Melody of Skill': ['skill', 0.0046], 'Melody of Ultimate': ['ult', 0.01],
  'Melody of Aqua': ['elem:water', 0.003], 'Melody of Ignis': ['elem:fire', 0.003], 'Melody of Ventus': ['elem:wind', 0.003],
  'Melody of Terra': ['elem:earth', 0.003], 'Melody of Lux': ['elem:light', 0.003], 'Melody of Umbra': ['elem:dark', 0.003],
}
const NOTE_ID: Record<string, string> = {
  'Melody of Pummel': '90011', 'Melody of Luck': '90012', 'Melody of Burst': '90013', 'Melody of Stamina': '90014', 'Melody of Focus': '90015',
  'Melody of Skill': '90016', 'Melody of Ultimate': '90017', 'Melody of Aqua': '90018', 'Melody of Ignis': '90019', 'Melody of Ventus': '90020',
  'Melody of Terra': '90021', 'Melody of Lux': '90022', 'Melody of Umbra': '90023',
}
const SCOPE_STAT: Record<string, string> = {
  skillDmg: 'skill', normalDmg: 'normal', ultDmg: 'ult', minionDmg: 'minion', markDmg: 'mark', allDmg: 'allDmg', atkPct: 'atkPct', hpPct: 'hpPct',
  critRate: 'critRate', critDmg: 'critDmg', skillCritRate: 'skillCritRate', skillCritDmg: 'skillCritDmg', normalCritRate: 'normalCritRate', normalCritDmg: 'normalCritDmg',
  ultCritRate: 'ultCritRate', ultCritDmg: 'ultCritDmg', markCritRate: 'markCritRate', markCritDmg: 'markCritDmg', minionCritRate: 'minionCritRate', minionCritDmg: 'minionCritDmg',
}
const FX_KEYS = ['atkFlat', 'atkPct', 'hpFlat', 'hpPct', 'critRate', 'critDmg', 'skill', 'ult', 'minion', 'normal', 'mark', 'elemental', 'dmgMultiplier', 'allDmg', 'vulnSum', 'atkSpeed']

/** 秘纹：主属性 + 主调里全队类的第一段效果（默认 80 级） */
function discBonuses(data: DpsData, ids: string[]) {
  const sum = { atk: 0, atkPct: 0, elemental: 0, skill: 0, ult: 0, normal: 0 }
  for (const pid of ids) {
    const ds = data['disc-skills'][pid]
    const stat = ds?.stat ?? []
    if (!ds || !stat.length) continue
    const row = stat[Math.min(79, stat.length - 1)] ?? []
    const keys = ds.statKeys ?? []
    if ((keys[0] || 'ATK') === 'ATK') sum.atk += Number(row[0]) || 0
    const second = String(row[1] ?? '')
    if (second.includes('%')) {
      const k = String(keys[1] ?? '')
      const v = Number(second.replace(/[^0-9.-]/g, '')) / 100
      if (k === 'Skill DMG') sum.skill += v
      else if (k === 'Ultimate DMG') sum.ult += v
      else if (k === 'Normal Attack DMG') sum.normal += v
      else if (/DMG/i.test(k)) sum.elemental += v
    }
    // 阶数：活动 5 星 / 4 星 / 3 星按满阶 6，其余 5 星按 1 阶
    const info = data['dps-data'].patterns?.[pid] ?? {}
    const star = Number(info.star) || 0
    const stage = (star > 0 && star < 5) || info.event ? 6 : 1
    if (stage >= 2) sum.atk += Number(ds.dupeAtk?.[stage - 2]) || 0
    const eff = info.mainEff
    if (!eff?.desc || !eff.params) continue
    const stages = String(eff.params).split('/')
    const value = parseFloat(String(stages[Math.min(stage - 1, stages.length - 1)] || '').split(',')[0])
    const first = String(eff.desc).replace(/<[^>]+>/g, '').split('\u000b')[0] || ''
    if (!Number.isFinite(value) || !/(队伍中|全队)/.test(first)) continue
    if (/攻击力提升/.test(first)) sum.atkPct += value / 100
    else if (/伤害提升/.test(first)) {
      if (/技能伤害/.test(first)) sum.skill += value / 100
      else if (/绝招伤害/.test(first)) sum.ult += value / 100
      else if (/普攻伤害/.test(first)) sum.normal += value / 100
      else if (/(系|属性)伤害/.test(first)) sum.elemental += value / 100
    }
  }
  return sum
}

export function compute(data: DpsData, team: Team, st: DpsState): DpsResult {
  const chars = data.characters.characters
  const extraData = data['dps-data']
  const disc = discBonuses(data, [...st.main, ...st.sub].filter(Boolean))

  // 辅位秘纹的音符（阶段 8）
  const notes: Acc = {}
  const elemNotes: Acc = {}
  const teamNotes: Acc = {}
  for (const pid of st.sub) {
    const row = data['disc-skills'][pid]?.supportNote?.[8]
    if (!row) continue
    for (const [melody, count] of Object.entries(row)) {
      const stat = NOTE_STAT[melody]
      if (stat) {
        const v = Math.min(99, Number(count) || 0) * stat[1]
        const [bag, key] = stat[0].startsWith('elem:') ? [elemNotes, stat[0].slice(5)] : [notes, stat[0]]
        bag[key] = (bag[key] || 0) + v
      }
      const id = NOTE_ID[melody]
      if (id) teamNotes[id] = (teamNotes[id] || 0) + (Number(count) || 0)
    }
  }
  // 协奏：按队内音符数判断主位秘纹每条协奏的激活等级
  const active: { level: number; effects: any[] }[] = []
  for (const pid of st.main) {
    const sec = extraData.patterns?.[pid]?.sec
    for (const hk of ['h1', 'h2']) {
      const h = sec?.[hk]
      if (!h?.reqs) continue
      let level = 0
      h.reqs.forEach((req: Record<string, number>, i: number) => {
        if (Object.entries(req ?? {}).every(([k, v]) => !((teamNotes[k] || 0) < Number(v)))) level = i + 1
      })
      if (level > 0) active.push({ level, effects: h.effects })
    }
  }

  const def = st.def == null ? 500 : Math.max(0, Number(st.def) || 0)
  const defFactor = def > 0 ? Math.max(0, (3000 - def) / (3000 + 4 * def)) : 1
  const rows: DpsRow[] = []
  let total = 0

  ;(team.chars ?? []).forEach((cid, i) => {
    const char = chars.find(c => c.id === cid)
    if (!char) return
    const cs: Partial<CharState> = st.chars[char.id] ?? {}
    const base = charBase(data, char, Math.max(1, Math.min(90, Number(cs.level) || 90)))
    const acc: Acc = { atkFlat: 0, atkPct: 0, hpFlat: 0, hpPct: 0, critRate: 0, critDmg: 0, skill: 0, ult: 0, minion: 0, normal: 0, mark: 0, elemental: 0 }
    const add = (k: string, v: number) => { acc[k] = (acc[k] || 0) + v }
    const extra: Extra = { potAdd: {}, skillAdd: {} }
    const cfg = emblemsOf(data, char.id)[cs.emblemCfg ?? 0] // -1 = 不使用纹章
    if (cfg) emblemBonuses(data, cfg.levels, acc, extra)

    const info = extraData.chars?.[char.id] ?? {}
    const addFx = (src: any) => {
      if (!src) return
      for (const k of FX_KEYS) if (typeof src[k] === 'number' && Number.isFinite(src[k])) add(k, src[k])
      if (typeof src.elementPen === 'number') add('pen', src.elementPen)
    }
    addFx(info.talentAcc)
    const pots = st.pots[i] ?? {}
    if (info.potFx) {
      for (const name of new Set([...Object.keys(pots), ...Object.keys(extra.potAdd)])) {
        const lv = (Number(pots[name]) || 0) + (extra.potAdd[name] || 0)
        if (!Number(pots[name]) && !extra.potAdd[name]) continue
        const pot = char.potentials.find(p => p.name === name)
        const fx = pot && info.potFx[String(pot.potId)]
        if (fx?.length) addFx(fx[Math.max(1, Math.min(fx.length, lv)) - 1])
      }
    } else potentialBonuses(data, char, pots, acc)

    for (const k of ['atkPct', 'hpPct', 'critRate', 'critDmg', 'normal', 'skill', 'ult']) add(k, notes[k] || 0)
    add('elemental', elemNotes[char.element] || 0)
    add('elemental', disc.elemental)
    add('skill', disc.skill)
    add('ult', disc.ult)
    add('normal', disc.normal)

    const position = i === 0 ? 'main' : 'support'
    for (const { level, effects } of active) {
      for (const ef of effects) {
        const sc = ef.scope || {}
        if (sc.minion || sc.enemy || sc.affiliations?.length) continue
        if (sc.positions?.length && !sc.positions.includes(position)) continue
        if (sc.elements?.length && !sc.elements.includes(char.element)) continue
        if (sc.classes?.length && !sc.classes.includes(char.role)) continue
        const v = ef.values?.[level - 1]
        if (!v) continue
        if (ef.stat === 'elementDmg') { if (!ef.element || ef.element === char.element) add('elemental', v) }
        else if (SCOPE_STAT[ef.stat]) add(SCOPE_STAT[ef.stat], v)
      }
    }

    const critRate = Math.max(0, Math.min(1, base.critRate + acc.critRate))
    const critDmg = base.critDmg + acc.critDmg
    const critExp = 1 + critRate * Math.max(0, critDmg - 1)
    // 少数纯生命模板按最大生命结算
    const atk = info.hpScale ? (base.hp + acc.hpFlat) * (1 + acc.hpPct) : (base.atk + acc.atkFlat + disc.atk) * (1 + acc.atkPct + disc.atkPct)

    const lv = Object.fromEntries(SKILL_KEYS.map(k => [k, (Number(cs.skills?.[k]) || 1) + (extra.skillAdd[k] || 0)])) as Record<SkillKey, number>
    const cdMain = base.cd.main || ROT.main
    const cdSupport = base.cd.support || ROT.support
    const dmgMult = 1 + (acc.dmgMultiplier || 0)
    const vuln = 1 + (acc.vulnSum || 0)
    const elem = 1 + (acc.elemental || 0)
    let perSec = 0
    if (info.skillHits) {
      const bonus: Acc = { normal: acc.normal, skill: acc.skill, ult: acc.ult, mark: acc.mark, minion: acc.minion }
      for (const [key, cd, level] of [['normalAtk', ROT.normal, lv.normal], ['skill', cdMain, lv.main], ['supportSkill', cdSupport, lv.support], ['ultimate', ULT_CD, lv.ult]] as const) {
        for (const [type, arr] of Object.entries<number[]>(info.skillHits[key] ?? {})) {
          const mult = arr[Math.max(0, Math.min((level || 1) - 1, arr.length - 1))] || 0
          perSec += mult * (1 / cd) * (1 + (bonus[type] || 0) + (acc.allDmg || 0)) * elem * dmgMult * vuln
        }
      }
    } else {
      const m = (k: string, level: number) => skillMult(data, char, k, level)
      perSec = (m('normalAtk', lv.normal) / ROT.normal * (1 + acc.normal) + m('skill', lv.main) / cdMain * (1 + acc.skill)
        + m('supportSkill', lv.support) / cdSupport * (1 + acc.skill) + m('ultimate', lv.ult) / ULT_CD * (1 + acc.ult)) * elem * dmgMult * vuln
    }
    const dps = atk * perSec * critExp * defFactor
    total += dps
    rows.push({ char, atk, critRate, critDmg, dps })
  })

  // 暖机：前 30 秒从稳态的 25% 线性爬到 100%
  const ramp = total * (0.25 * 30 + 0.75 * 30 / 2)
  return { dps: total, dmg60: ramp + total * 30, dmg180: ramp + total * 150, rows, defFactor }
}
