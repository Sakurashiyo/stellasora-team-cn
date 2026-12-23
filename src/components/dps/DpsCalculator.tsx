import { useState } from 'react'
import { useData } from '../../lib/data'
import { f, t } from '../../lib/i18n'
import { DPS_FILES, SKILL_KEYS, calculatorFor, emblemsOf, initialState, saveState, type DpsData, type DpsState } from '../../lib/dps'
import type { Team } from '../../lib/types'
import { DpsTotals } from './DpsPanel'
import { DpsBreakdown } from './DpsBreakdown'
import { Status } from '../ui'

const SKILL_LABEL = { normal: '普攻', main: '主控', support: '援护', ult: '绝招' }
const field = 'h-8 w-full min-w-0 rounded-sm border border-line bg-panel px-2 text-[13px] focus:border-ink focus:outline-none'

export default function DpsCalculator({ team }: { team: Team }) {
  const { data, error, retry } = useData(DPS_FILES)
  return data ? <Calculator data={data} team={team} /> : <Status error={error} onRetry={retry} />
}

/** 失焦或回车才生效，输入过程中不打断 */
function Num({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (v: number) => void }) {
  return (
    <label className="block min-w-0 text-xs text-dim">
      <span className="mb-0.5 block truncate" title={label}>{label}</span>
      <input key={value} type="number" inputMode="numeric" min={min} max={max} defaultValue={value} className={field}
        onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={e => {
          const n = parseInt(e.target.value, 10)
          const v = Number.isNaN(n) ? value : Math.max(min, Math.min(max, n))
          e.target.value = String(v)
          if (v !== value) onCommit(v)
        }} />
    </label>
  )
}

function Calculator({ data, team }: { data: DpsData; team: Team }) {
  const [calc] = useState(() => calculatorFor(data))
  const [st, setSt] = useState(() => initialState(calc, team))
  const [unsaved, setUnsaved] = useState(false)
  const patterns = data.patterns.patterns
  const persist = (state?: DpsState) => {
    setSt(state ?? calc.defaultsFor(team))
    try {
      saveState(team.id, state)
      setUnsaved(false)
    } catch (error) {
      console.warn('无法保存 DPS 参数，本次修改仅在当前页面生效', { teamId: team.id, error })
      setUnsaved(true)
    }
  }
  const update = (mutate: (draft: DpsState) => void) => {
    const next = structuredClone(st)
    mutate(next)
    persist(next)
  }
  const r = calc.compute(team, st)
  const sc = st.scenario
  const discSelect = (kind: 'main' | 'sub', i: number) => (
    <label key={kind + i} className="block min-w-0 text-xs text-dim">
      <span className="mb-0.5 block">{f(kind === 'main' ? '主位 {n}' : '辅位 {n}', { n: i + 1 })}</span>
      <select value={st[kind][i] ?? ''} onChange={e => update(s => { s[kind][i] = e.target.value })} className={field}>
        <option value="">—</option>
        {patterns.map(p => <option key={p.id} value={p.id}>{t(p.name)}</option>)}
      </select>
    </label>
  )

  return (
    <>
      <DpsTotals result={r} calibration={r.rows[0]?.calibration ?? 1} />
      <DpsBreakdown result={r} />
      {unsaved && <p role="status">{t('无法保存，修改仅在当前页面生效')}</p>}
      <details className="mt-2 rounded border border-line bg-panel">
        <summary className="cursor-pointer px-3 py-2 font-semibold">{t('调整计算参数')}</summary>
        <div className="space-y-4 border-t border-line p-3">
          {r.rows.map(({ char }) => {
            const cs = st.chars[char.id]
            const i = team.chars!.indexOf(char.id)
            const cfgs = emblemsOf(data, char.id)
            const pots = Object.keys(team.pots?.[i] ?? {})
            return (
              <fieldset key={char.id} className="min-w-0 border-b border-line pb-4">
                <legend className="mb-1.5 font-bold">{t(char.name)}</legend>
                <div className="grid grid-cols-5 gap-2 sm:max-w-md">
                  <Num label={t('等级')} value={cs.level} min={1} max={90} onCommit={v => update(s => { s.chars[char.id].level = v })} />
                  {SKILL_KEYS.map(k => <Num key={k} label={t(SKILL_LABEL[k])} value={cs.skills[k]} min={1} max={10} onCommit={v => update(s => { s.chars[char.id].skills[k] = v })} />)}
                </div>
                <label className="mt-2 block text-xs text-dim sm:max-w-md">
                  <span className="mb-0.5 block">{t('纹章配置')}</span>
                  <select value={cs.emblemCfg} onChange={e => update(s => { s.chars[char.id].emblemCfg = Number(e.target.value) })} className={field}>
                    <option value={-1}>{t(cfgs.length ? '不使用纹章（无流派推荐）' : '不使用纹章（无推荐）')}</option>
                    {cfgs.map((c, j) => <option key={j} value={j}>{t(c.name) || `#${j + 1}`}</option>)}
                  </select>
                </label>
                {pots.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 text-xs font-semibold">{t('潜能等级')}</div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {pots.map(name => (
                        <Num key={name} label={t(name)} min={1} max={13} value={Number(st.pots[i]?.[name]) || Number(team.pots![i][name]) || 1}
                          onCommit={v => update(s => { (s.pots[i] ??= {})[name] = v })} />
                      ))}
                    </div>
                  </div>
                )}
              </fieldset>
            )
          })}
          <div>
            <div className="mb-1.5 font-bold">{t('推荐秘纹（主属性 / 音符 / 协奏常驻）')}</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[0, 1, 2].map(i => discSelect('main', i))}
              {[0, 1, 2].map(i => discSelect('sub', i))}
            </div>
          </div>
          <div>
            <p className="mb-2 font-semibold">{t('协奏等级')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[0, 1, 2].map(i => <fieldset key={i} className="flex min-w-0 gap-1">
                <legend className="mb-1 text-xs text-dim">{f('主位 {n}', { n: i + 1 })}</legend>
                {[0, 1].map(j => <select key={j} className={field} aria-label={`${t('协奏等级')} ${j + 1}`} value={st.secLv[i][j]}
                  onChange={e => update(s => { s.secLv[i][j] = Number(e.target.value) })}>
                  {[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n ? `Lv ${n}` : t('自动')}</option>)}
                </select>)}
              </fieldset>)}
            </div>
          </div>
          <fieldset className="min-w-0 border-t border-line pt-2">
            <legend className="pr-2 font-bold">{t('战斗条件')}</legend>
            <div className="mb-3 flex flex-wrap gap-2 text-xs">
              {(['首领', '无额外状态', '满条件'] as const).map(mode => <button key={mode} type="button" className="rounded border border-line px-2 py-1 hover:border-brand"
                onClick={() => update(s => {
                  if (mode === '无额外状态') Object.assign(s.scenario, { enemyShield: false, teamShield: 'no', assumeTeamStatuses: false, assumeSelfStates: false })
                  else {
                    s.scenario = calc.defaultsFor(team).scenario
                    if (mode === '满条件') Object.assign(s.scenario, { enemyHpPct: 20, enemyShield: true, teamShield: 'yes' })
                  }
                })}>{t(mode)}</button>)}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Num label={t('敌方防御（默认 500）')} value={st.def} min={0} max={2900} onCommit={v => update(s => { s.def = v })} />
              <Num label={t('敌方属性抗性')} value={st.res} min={0} max={2000} onCommit={v => update(s => { s.res = v })} />
              <Num label={t('敌方生命 %')} value={sc.enemyHpPct} min={0} max={100} onCommit={v => update(s => { s.scenario.enemyHpPct = v })} />
              <Num label={t('我方生命 %')} value={sc.teamHpPct} min={0} max={100} onCommit={v => update(s => { s.scenario.teamHpPct = v })} />
              {([['enemyTier', '敌人类型', { normal: '普通', elite: '精英', boss: '首领' }], ['teamShield', '我方护盾', { auto: '自动', yes: '有', no: '无' }]] as const).map(([key, label, options]) => (
                <label key={key} className="text-xs text-dim">{t(label)}
                  <select className={field + ' mt-0.5'} value={sc[key]} onChange={e => update(s => { s.scenario[key] = e.target.value })}>
                    {Object.entries(options).map(([v, text]) => <option key={v} value={v}>{t(text)}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs">
              {([['brk', '破韧 ×1.5'], ['enemyShield', '敌方护盾'], ['assumeTeamStatuses', '计入队伍施加的状态'], ['assumeSelfStates', '计入自身状态']] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1">
                  <input type="checkbox" checked={key === 'brk' ? st.brk : sc[key]} onChange={e => update(s => {
                    if (key === 'brk') s.brk = e.target.checked
                    else s.scenario[key] = e.target.checked
                  })} />{t(label)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-dim">{f('当前防御区系数：×{n}', { n: r.defFactor.toFixed(3) })}</span>
            <button type="button" onClick={() => persist()} className="rounded border border-line px-3 py-2 hover:border-ink">{t('恢复队伍默认')}</button>
          </div>
        </div>
      </details>
      <details className="mt-2 text-xs leading-relaxed text-dim">
        <summary className="cursor-pointer underline">{t('伤害期望是怎么算的？（点开看说明）')}</summary>
        <p>{t('按命中时间轴和冷却估算各类倍率，结合面板、潜能、天赋、协奏、暴击、防御与抗性计算。未模拟走位、能量和实际增益覆盖时间。')}</p>
        <p>{t('前 30 秒从 25% 线性升到满输出，1 分钟和 3 分钟分别按 48.75 秒和 168.75 秒满输出估算。')}</p>
      </details>
    </>
  )
}
