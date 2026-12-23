import type { Character, EmblemAttr, EmblemEntry } from './types'
import { ELEMENTS } from './game'
import { t } from './i18n'

export const EMB_LEVELS = ['lv70', 'lv80', 'lv90'] as const
type Level = (typeof EMB_LEVELS)[number]
export interface EmblemConfig { name: string; desc: string; levels: Record<Level, EmblemEntry[]> }
const blank = (name = '', desc = ''): EmblemConfig => ({ name, desc, levels: { lv70: [], lv80: [], lv90: [] } })

/** char-emblems.json 有三代格式，统一成 [{name, desc, levels}] */
export function emblemConfigs(raw: any): EmblemConfig[] {
  const byName = new Map<string, EmblemConfig>()
  const get = (name = '', desc = '') => {
    const key = name.trim()
    let c = byName.get(key)
    if (!c) byName.set(key, (c = blank(key, desc)))
    return c
  }
  if (Array.isArray(raw)) {
    if (raw.some(s => s?.levels)) {
      return raw.map(s => {
        const c = blank(s.name || '', s.desc || '')
        for (const l of EMB_LEVELS) c.levels[l] = Array.isArray(s.levels?.[l]) ? [...s.levels[l]] : []
        return c
      })
    }
    for (const s of raw) {
      const l = (s.level || 'lv70') as Level
      const c = get(s.name)
      if (EMB_LEVELS.includes(l)) c.levels[l] = [...(s.attrs ?? [])]
    }
  } else if (raw && typeof raw === 'object') {
    for (const l of EMB_LEVELS) {
      const item = raw[l]
      if (!item) continue
      const list = Array.isArray(item.emblems) ? item.emblems : Array.isArray(item.attrs) ? [{ attrs: item.attrs }] : []
      for (const e of list) get(e.name, item.desc).levels[l] = [...(e.attrs ?? [])]
    }
  }
  return [...byName.values()]
}

const TONES = {
  green: 'border-[#4a9a5c] text-[#2f7a42] dark:text-[#7fcf92]',
  blue: 'border-[#4a86c8] text-[#2b6aae] dark:text-[#86bdf0]',
  gold: 'border-[#b8901c] text-[#8a6a00] dark:text-[#e3c25a]',
  pink: 'border-[#b4559c] text-[#97387f] dark:text-[#e396cf]',
}
const SCHEMES: Record<string, (keyof typeof TONES)[]> = {
  'g-b-gold-pink': ['green', 'blue', 'gold', 'pink'],
  'green-blue-gold': ['green', 'blue', 'gold'],
  'gold-pink-pink': ['gold', 'pink', 'pink'],
}

export function describeEmblem(entry: EmblemEntry, attrs: EmblemAttr[], char: Character) {
  const e = typeof entry === 'string' ? { id: entry } : entry
  const a = attrs.find(x => x.id === e.id)
  if (!a) return null
  const el = ELEMENTS[char.element]?.name
  const name = el && a.id === 'elemental-pen' ? `${el}系穿透` : el && a.id === 'elemental-dmg' ? `${el}系伤害` : a.cn
  if (a.id === 'potential') {
    const tone = SCHEMES['gold-pink-pink'][(e.lv ?? 0) - 1]
    return { name: t(name) + (e.pot ? ` · ${t(e.pot)}` : ''), value: `+${e.lv || '?'}`, tone: tone ? TONES[tone] : '' }
  }
  const values = a.values ?? []
  const tier = Number(e.tier) >= 1 ? Number(e.tier) : 0
  const scheme = a.scheme || (values.length >= 4 ? 'g-b-gold-pink' : a.group === '特殊' ? 'gold-pink-pink' : 'green-blue-gold')
  const tone = tier ? (SCHEMES[scheme] ?? SCHEMES['g-b-gold-pink'])[tier - 1] : undefined
  return { name: t(name), value: values[tier - 1] ?? values.at(-1) ?? '', tone: tone ? TONES[tone] : '' }
}
