import type { DpsResult, DpsRow } from '../../lib/dps'
import { DAMAGE_TYPES } from '../../lib/types'
import { t } from '../../lib/i18n'
import { amount, damageLabels } from './DpsPanel'

const colors = { normal: '#4396dd', skill: '#0ba69c', ult: '#955cdb', mark: '#e39525', minion: '#e2648c' }
const percent = (n: number) => `${(n * 100).toFixed(1)}%`
const ratio = (n: number) => `×${n.toFixed(3)}`

function DamageRing({ row }: { row: DpsRow }) {
  if (!row.dps) return null
  let end = 0
  const slices = DAMAGE_TYPES.map(key => {
    const start = end
    end += row.parts[key] / row.dps * 100
    return `${colors[key]} ${start}% ${end}%`
  })
  return (
    <div aria-hidden="true" className="grid size-24 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${slices.join(',')})` }}>
      <div className="grid size-16 place-items-center rounded-full bg-panel font-bold">{amount(row.dps)}</div>
    </div>
  )
}

function Modifiers({ row }: { row: DpsRow }) {
  const { panel, mods } = row
  return (
    <div className="mt-3 grid gap-3 rounded bg-sunk/50 p-2 text-xs lg:grid-cols-2">
      <div>
        <table className="w-full text-right [&_td]:py-1">
          <thead><tr><th className="text-left">{t('属性值')}</th><th>{t('基础值')}</th><th>{t('加成')}</th><th>{t('最终值')}</th></tr></thead>
          <tbody>{([['atk', '攻击'], ['hp', '生命'], ['critRate', '暴击率'], ['critDmg', '暴击伤害']] as const).map(([key, label]) => {
            const stat = panel[key]
            const format = key === 'atk' || key === 'hp' ? Math.round : percent
            return <tr key={key}><td className="text-left">{t(label)}</td><td>{format(stat.base)}</td><td>{percent(stat.totalPct)}</td><td>{format(stat.final)}</td></tr>
          })}</tbody>
        </table>
        <p className="mt-2 text-dim">{t('元素穿透')} {Math.round(mods.PEN)} · {t('防御')} {ratio(row.defFactor)} · {t('抗性')} {ratio(row.erAmend)}</p>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-3 sm:flex-row">
        <DamageRing row={row} />
        <div className="w-full min-w-0">
          {DAMAGE_TYPES.filter(k => row.parts[k] > 0).map(k => (
            <div key={k} className="flex flex-wrap items-center justify-between gap-x-2 py-1">
              <b><span className="mr-1 inline-block size-2 rounded-full" style={{ background: colors[k] }} />{t(damageLabels[k])}</b>
              <span>{amount(row.parts[k])} DPS · {percent(row.parts[k] / row.dps)}</span>
              <span className="w-full text-dim">{t('增伤')} {ratio(mods.slotDmg[k])} · {t('技能强度')} {ratio(mods.skillIntensity[k])}</span>
            </div>
          ))}
          <p className="mt-2 text-dim">{t('元素伤害')} {ratio(mods.elementDmg)} · {t('全伤倍率')} {ratio(mods.dmgMultiplier)}</p>
        </div>
      </div>
    </div>
  )
}

export function DpsBreakdown({ result }: { result: DpsResult }) {
  return (
    <div className="divide-y divide-line rounded border border-line bg-panel tabular-nums">
      {result.rows.map(row => (
        <details key={row.char.id} className="p-3">
          <summary className="flex cursor-pointer items-center gap-3">
            <img src={'/' + row.char.portrait} alt="" className="size-11 shrink-0 rounded object-cover" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap justify-between gap-x-2"><b>{t(row.char.name)}</b><span>{amount(row.dps)} DPS · {percent(result.dps ? row.dps / result.dps : 0)}</span></div>
              <div className="my-1 flex h-2 overflow-hidden rounded bg-sunk">
                {DAMAGE_TYPES.map(k => <span key={k} title={`${t(damageLabels[k])} ${amount(row.parts[k])}`} style={{ background: colors[k], width: `${result.dps ? 100 * row.parts[k] / result.dps : 0}%` }} />)}
              </div>
              <div className="flex flex-wrap justify-between gap-1 text-xs text-dim"><span>{t('暴击率')} {percent(row.critRate)} · {t('暴击伤害')} {percent(row.critDmg)}</span><span className="text-accent">{t('面板与伤害构成')} ⌄</span></div>
            </div>
          </summary>
          <Modifiers row={row} />
        </details>
      ))}
    </div>
  )
}
