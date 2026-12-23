import { param, t } from './i18n'
import type { Character, ElementKey, Potential, PotentialCfg, RoleKey, Team } from './types'

export const ELEMENTS: Record<ElementKey, { name: string; color: string }> = {
  water: { name: '水', color: '#2b8ae6' }, fire: { name: '火', color: '#e5533a' }, wind: { name: '风', color: '#2f9e58' },
  earth: { name: '土', color: '#b0761f' }, light: { name: '光', color: '#c69a00' }, dark: { name: '暗', color: '#8a55d6' },
}
export const ELEMENT_KEYS = Object.keys(ELEMENTS) as ElementKey[]
export const elementKeyOf = (cn?: string) => ELEMENT_KEYS.find(k => ELEMENTS[k].name === cn)
export const ROLES: Record<RoleKey, string> = { vanguard: '先锋', balanced: '均衡', support: '辅助' }
export const NOTES: Record<string, string> = {
  focus: '专注之音', stamina: '体力之音', light: '光之音', earth: '地之音', luck: '幸运之音', power: '强攻之音',
  technique: '技巧之音', dark: '暗之音', burst: '暴发之音', water: '水之音', fire: '火之音', ultimate: '绝招之音', wind: '风之音',
}
const NOTE_BY_EN: Record<string, string> = {
  Focus: 'focus', Stamina: 'stamina', Lux: 'light', Terra: 'earth', Luck: 'luck', Pummel: 'power', Skill: 'technique',
  Umbra: 'dark', Burst: 'burst', Aqua: 'water', Ignis: 'fire', Ultimate: 'ultimate', Ventus: 'wind',
}
export const noteKey = (name: string) => NOTE_BY_EN[/^Melody of ([A-Za-z]+)$/.exec(name.trim())?.[1] ?? ''] ?? name

export const STYLES = ['普攻流', '技伤流', '绝招流', '印记流', '仆从流', '混伤流']
export const POWERS = ['力大砖飞，跨属执法', '环境优解，对策使用', '中规中矩，常规配队', '未来可期，静静等待', '数值过低，时代淘汰', '娱乐配队，仅供参考']
export const SCENES = ['单体环境', '群体环境', '新手向']
const LEGACY_POWER: Record<string, number> = { T0: 0, 'T0.5': 0, T1: 1, 'T1.5': 1, T2: 2, 'T2.5': 2, T3: 4 }
export function normPower(v?: string) {
  const s = String(v ?? '').trim()
  return POWERS.includes(s) ? s : POWERS[LEGACY_POWER[s.toUpperCase()]] ?? ''
}
export const powerRank = (v?: string) => {
  const i = POWERS.indexOf(normPower(v))
  return i < 0 ? POWERS.length : i
}
export const scenesOf = (team: Team) => (team.tags?.scene ?? []).filter(s => SCENES.includes(s))

export function teamDate(team: { date?: string }) {
  const m = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(String(team.date ?? '').trim())
  return m ? `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}` : '2026/09/25'
}
function timeOf(team: Team) {
  if (team.date) return Date.parse(teamDate(team)) || 0
  return typeof team.updatedAt === 'number' ? team.updatedAt : Date.parse(team.updatedAt ?? '') || 0
}
/** 配队列表默认排序：强度 → 日期（新的在前）→ 元素 */
export function sortTeams(list: Team[]) {
  const el = (x: Team) => {
    const k = elementKeyOf(x.tags?.element)
    return k ? ELEMENT_KEYS.indexOf(k) : 9
  }
  return [...list].sort((a, b) => powerRank(a.tags?.power) - powerRank(b.tags?.power) || timeOf(b) - timeOf(a) || el(a) - el(b))
}

export const isCore = (p?: Potential) => !!p && (p.type === '核心潜能' || !!p.flow?.includes('核心'))
export const potMax = (p: Potential) => (isCore(p) ? 13 : 9)
export const potRarity = (p?: Potential) => p?.rarity ?? (isCore(p) ? 'core' : p?.type === '彩潜能' ? 'rare' : 'common')

/** 队伍潜能有两种存法：{名称: 等级} 或旧的 {分组: [名称]} */
export function normPots(sel: Record<string, number | string[]> | undefined, char?: Character) {
  const out: Record<string, number> = {}
  if (!sel || !char) return out
  for (const [k, v] of Object.entries(sel)) {
    if (typeof v === 'number') out[k] = v
    else if (Array.isArray(v)) {
      for (const name of v) {
        const p = char.potentials.find(x => x.name === name)
        if (p) out[name] = p.flow?.includes('核心') ? 1 : 6
      }
    }
  }
  return out
}
export const potTotal = (team: Team) =>
  (team.pots ?? []).reduce((s, p) => s + Object.values(p ?? {}).reduce<number>((a, v) => a + (typeof v === 'number' ? v : 0), 0), 0)

// ===== 预设码：位布局必须与游戏一致（3×32 位旅人编号 + 核心 1 位 + 普通 3 位 + 通用 3 位） =====
export function packPreset(team: Team, chars: Character[], cfg: PotentialCfg) {
  const bits: number[] = []
  const write = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1) }
  const entries = [0, 1, 2].map(i => {
    const ch = chars.find(c => c.id === team.chars?.[i])
    const sel: Record<number, number> = {}
    for (const [name, lv] of Object.entries(team.pots?.[i] ?? {})) {
      const p = ch?.potentials.find(x => x.name === name)
      if (p) sel[p.potId] = lv as number
    }
    return { id: ch?.sid ?? 0, sel }
  })
  if (entries.every(e => !e.id)) return ''
  entries.forEach(e => write(e.id >>> 0, 32))
  entries.forEach((e, k) => {
    const c = cfg.chars[String(e.id)]
    if (!c) return
    for (const id of k === 0 ? c.mainCore : c.assistCore) write(e.sel[id] != null ? 1 : 0, 1)
    for (const id of [...(k === 0 ? c.mainNormal : c.assistNormal), ...c.common]) {
      write(e.sel[id] != null ? Math.min(7, Math.floor(e.sel[id]) || 1) : 0, 3)
    }
  })
  let s = ''
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] || 0)
    s += String.fromCharCode(b)
  }
  return btoa(s)
}

/** 只保留旅人 + 潜能部分（前 27 字节） */
export function trimPreset(code: string) {
  try {
    const s = code.replace(/\s+/g, '')
    let b64 = s.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '')
    while (b64.length % 4) b64 += '='
    const raw = atob(b64)
    return raw.length <= 27 ? s : btoa(raw.slice(0, 27))
  } catch {
    return code
  }
}
export const presetOf = (team: Team, chars: Character[], cfg?: PotentialCfg) => {
  const code = team.presetCode?.trim() || (cfg ? packPreset(team, chars, cfg) : '')
  return code ? trimPreset(code) : ''
}

let dictKeys: string[] | null = null
/** 数据里的英文标签 → 中文（词组优先，单词兜底） */
export function translateTerm(value: unknown, dict: Record<string, string>) {
  const text = String(value ?? '').trim()
  const local = text ? param(text) : null
  if (local != null) return local
  if (!text || dict[text]) return dict[text] ?? text
  if (!/[A-Za-z]/.test(text)) return text
  dictKeys ??= Object.keys(dict).sort((a, b) => b.length - a.length)
  let out = text
  for (const k of dictKeys) if (k.length >= 4 && out.includes(k)) out = out.split(k).join(dict[k])
  return out.replace(/[A-Za-z][A-Za-z']*/g, w => (Object.hasOwn(dict, w) ? dict[w] : w))
}

/** 首页旅人：本地凌晨 3 点换一批，同一天内固定 */
export function dailyPick<T>(list: T[], n: number) {
  const d = new Date(Date.now() - 3 * 3600_000)
  let a = (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()) >>> 0
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr.slice(0, n)
}
export const elementLabel = (k?: string) => (k && k in ELEMENTS ? t(ELEMENTS[k as ElementKey].name) : t('无'))
