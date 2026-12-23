import { useState } from 'react'
import { useData } from '../lib/data'
import { f, lang, t } from '../lib/i18n'
import { SKILL_KEYS, clearState, compute, emblemsOf, mergedState, saveState, type DpsData, type DpsState } from '../lib/dps'
import type { Pattern, Team } from '../lib/types'
import { Section, Status } from './ui'

const SKILL_LABEL = { normal: '普攻', main: '主控', support: '援护', ult: '绝招' }
const num = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 2 })
const field = 'h-8 w-full min-w-0 rounded-sm border border-line bg-panel px-2 text-[13px] focus:border-ink focus:outline-none'

export function DpsPanel({ team }: { team: Team }) {
  const { data, error, retry } = useData(['characters', 'patterns', 'character-skills', 'character-stats', 'potential-levels', 'disc-skills', 'char-builds', 'emblems', 'char-emblems', 'dps-data'])
  return (
    <Section title={t('DPS 估算（理论推测）')} extra={t('按固定输出轴估算 · 不代表实战 · 仅保存在本机')}>
      {data ? <Calculator data={data} patterns={data.patterns.patterns} team={team} /> : <Status error={error} onRetry={retry} />}
    </Section>
  )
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

function Calculator({ data, patterns, team }: { data: DpsData; patterns: Pattern[]; team: Team }) {
  const [st, setSt] = useState(() => mergedState(data, team))
  const update = (mutate: (draft: DpsState) => void) => {
    const next = structuredClone(st)
    mutate(next)
    saveState(team.id, next)
    setSt(next)
  }
  const reset = () => { clearState(team.id); setSt(mergedState(data, team)) }
  const r = compute(data, team, st)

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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_1fr]">
        {([['稳态 DPS（满层）', r.dps], ['1 分钟伤害期望', r.dmg60], ['3 分钟伤害期望', r.dmg180]] as const).map(([label, v], i) => (
          <div key={label} className={i ? 'rounded border border-line bg-panel px-3 py-2' : 'col-span-2 rounded border border-brand bg-brand px-3 py-2 text-white sm:col-span-1'}>
            <div className="text-xs opacity-70">{t(label)}</div>
            <div className="text-lg font-bold whitespace-nowrap tabular-nums min-[360px]:text-2xl">{num.format(Math.round(v))}</div>
          </div>
        ))}
      </div>

      <ul className="mt-2 divide-y divide-line rounded border border-line bg-panel">
        {r.rows.map(row => {
          const share = r.dps > 0 ? row.dps / r.dps : 0
          const hp = data['dps-data'].chars?.[row.char.id]?.hpScale
          return (
            <li key={row.char.id} className="flex items-center gap-3 px-3 py-2">
              {row.char.portrait && <img src={'/' + row.char.portrait} alt="" className="size-10 shrink-0 rounded-sm object-cover" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="truncate">{t(row.char.name)}</b>
                  <span className="shrink-0 text-xs text-dim tabular-nums">{t('单人 DPS')} <b className="text-[13px] text-ink">{num.format(Math.round(row.dps))}</b> · {(share * 100).toFixed(1)}%</span>
                </div>
                <div className="my-1 h-1.5 overflow-hidden rounded-full bg-sunk"><div className="h-full bg-brand" style={{ width: `${share * 100}%` }} /></div>
                <div className="text-xs text-dim tabular-nums">{t(hp ? '生命结算' : '攻击')} {num.format(Math.round(row.atk))} · {t('暴击')} {(row.critRate * 100).toFixed(1)}% × {(row.critDmg * 100).toFixed(0)}%</div>
              </div>
            </li>
          )
        })}
      </ul>

      <details className="mt-2 rounded border border-line bg-panel">
        <summary className="cursor-pointer px-3 py-2 font-semibold">{t('调整计算参数')}</summary>
        <div className="space-y-4 border-t border-line p-3">
          {r.rows.map(({ char }) => {
            const cs = st.chars[char.id]
            const i = team.chars!.indexOf(char.id)
            const cfgs = emblemsOf(data, char.id)
            const pots = Object.keys(team.pots?.[i] ?? {})
            if (!cs) return null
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
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40"><Num label={t('敌方防御（默认 500）')} value={st.def} min={0} max={2900} onCommit={v => update(s => { s.def = v })} /></div>
            <span className="pb-2 text-xs text-dim">{f('当前防御区系数：×{n}', { n: r.defFactor.toFixed(3) })}</span>
            <button type="button" onClick={reset} className="ml-auto h-8 rounded-sm border border-line px-3 text-xs hover:border-ink">{t('恢复队伍默认')}</button>
          </div>
        </div>
      </details>

      <p className="mt-3 text-xs leading-relaxed text-dim">
        <b className="text-ink">{t('免责声明：')}</b>{t('本页所有数值')}<b>{t('仅为理论推测')}</b>{t('，没有模拟实战中的走位、吃拐、爆发窗口、破韧与 buff 覆盖；')}<b>{t('实际 DPS 还请玩家自行测试')}</b>{t('，本页数字只适合用来大致比较。')}
      </p>
      <details className="mt-1 text-xs text-dim">
        <summary className="cursor-pointer py-1 underline">{t('伤害期望是怎么算的？（点开看说明）')}</summary>
        <ul className="list-disc space-y-1 pt-1 pl-5 leading-relaxed">
          {EXPLAIN.map(([title, ...body]) => <li key={title}><b className="text-ink">{t(title)}</b>{body.map(s => t(s)).join('')}</li>)}
        </ul>
      </details>
    </>
  )
}

const EXPLAIN = [
  ['一句话：', '每个人每秒大约打出「面板 × 每秒技能倍率 × 暴击折算 × 增伤 × 防御系数」，三个人加起来就是全队 DPS。'],
  ['面板怎么来：', '取角色 90 级的基础攻击（', '尘沙（源初）比较特殊，是按生命上限结算，所以用生命代替攻击', '）与基础暴击/暴伤，再加上纹章、潜能、天赋、音符、秘纹主属性等加成；攻击类加成先加固定值再乘百分比。具体按当前配队的推荐配置匹配，没推荐技能就按 1 级、纹章留空，可在上面展开修改（只存在本机浏览器）。'],
  ['技能倍率：', '每个技能按游戏数据里每个伤害类型（普攻 / 技能 / 绝招 / 印记 / 仆从）的倍率相加，并乘上数据里写明的重复次数（如 ×7）。'],
  ['释放频率（固定输出轴）：', '普攻按每 3 秒打完一套估算；主控技按自身冷却放一次；援护技按自身冷却放一次；绝招按 30 秒一次。也就是默认「技能好了就放、一直站着打」，', '不模拟吃拐、爆发窗口、破韧、走位与卡刀'],
  ['暴击：', '按「1 + 暴击率 ×（暴伤 − 1）」折算成平均伤害（暴击率、暴伤按角色面板 + 各类加成，分伤害类型的暴击也各自计算）。'],
  ['增伤：', '按伤害类型（普攻/技能/绝招/印记/仆从）的增伤与属性增伤分开相乘，互相是乘法关系；其余还有易伤、全伤倍率等会被叠加。'],
  ['防御：', '敌人防御默认 500，减伤系数 = （3000 − 防御）÷（3000 + 4 × 防御），500 时就是 ×0.5；可以在上面改。'],
  ['1 分钟 / 3 分钟：', '按实测打桩曲线做了简单暖机拟合——前 30 秒从稳态的 25% 慢慢升到 100%，之后按稳态算（1 分钟 ≈ 稳态 DPS × 48.75，3 分钟 ≈ 稳态 DPS × 168.75）。'],
  ['已计入：', '基础面板与暴击、纹章、潜能的逐级加成、天赋、秘纹主属性 / 音符 / 协奏常驻、各类增伤与全伤倍率、易伤、攻速（只作用于普攻循环）。'],
  ['没有计入：', '命座（默认 0 命）、实战走位 / 吃拐 / 爆发与破韧时机、未被数据写明的多次或持续伤害段数、抗性与穿透换算（穿透只做了 250 上限，不再往伤害里折算）、部分潜能与天赋里文字描述很模糊的效果。'],
  ['提醒：', '因此这里的数字', '仅供横向参考、不代表真实打桩', '；同一套配置可能比实测低或高。', '实际 DPS 还请玩家自行测试。'],
]
