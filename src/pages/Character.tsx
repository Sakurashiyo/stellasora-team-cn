import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useData } from '../lib/data'
import { t, tx } from '../lib/i18n'
import { ELEMENTS, ROLES, isCore, potMax, translateTerm } from '../lib/game'
import { EMB_LEVELS, describeEmblem, emblemConfigs } from '../lib/emblem'
import type { Character as Char, DataFiles, Potential, Skill } from '../lib/types'
import { PotIcon } from '../components/Potential'
import { RichText } from '../components/RichText'
import { BackLink, Empty, ElIcon, Section, Slider, Stars, Status, cx } from '../components/ui'
import { NotFound } from './NotFound'

const BUILD_SKILLS = [['normal', '普攻'], ['main', '主控技'], ['support', '援护技'], ['ult', '绝招']] as const
const SKILL_ORDER = ['normalAtk', 'skill', 'supportSkill', 'ultimate']
const at = <T,>(list: T[] | undefined, lv: number) => list?.[Math.max(0, Math.min(lv - 1, list.length - 1))]

export function Character() {
  const id = useSearchParams()[0].get('id')
  const { data, error } = useData(
    ['characters', 'character-skills', 'character-stats', 'potential-levels', 'dict'],
    ['char-meta', 'char-builds', 'emblems', 'char-emblems'],
  )
  if (!data) return <Status error={error} />
  const char = data.characters.characters.find(c => c.id === id)
  if (!char) return <NotFound />
  return <Detail key={char.id} char={char} data={data} />
}

type Data = Pick<DataFiles, 'char-meta' | 'character-skills' | 'character-stats' | 'potential-levels' | 'char-builds' | 'emblems' | 'char-emblems' | 'dict'>

function Detail({ char, data }: { char: Char; data: Data }) {
  const stats = data['character-stats'][char.id] ?? []
  const [level, setLevel] = useState(1)
  const row = at(stats, level)
  const skills = SKILL_ORDER.map(k => data['character-skills'][char.id]?.[k]).filter((s): s is Skill => !!s)
  const builds = data['char-builds'].builds?.[char.id] ?? []
  const emblems = emblemConfigs(data['char-emblems'].emblems?.[char.id])
  const term = (v: unknown) => translateTerm(v, data.dict)

  return (
    <>
      <BackLink to="/characters" label="返回旅人图鉴" />
      <div className="mt-2 flex flex-wrap gap-4">
        {char.portrait && <img src={'/' + char.portrait} alt={t(char.name)} className="size-36 rounded border border-line bg-panel object-cover sm:size-48" />}
        <div className="min-w-60 flex-1">
          <h1 className="text-2xl font-bold">{t(char.name)}</h1>
          <dl className="mt-3 grid max-w-md grid-cols-[6rem_1fr] border-t border-line [&>*]:border-b [&>*]:border-line [&>*]:py-1.5 [&>dt]:text-dim">
            <dt>{t('属性')}</dt><dd className="flex items-center gap-1.5"><ElIcon el={char.element} />{t(ELEMENTS[char.element]?.name)}</dd>
            <dt>{t('职业')}</dt><dd>{t(ROLES[char.role || 'balanced'])}</dd>
            <dt>{t('星级')}</dt><dd><Stars n={char.rarity} /></dd>
            {char.affiliation && <><dt>{t('所属')}</dt><dd>{term(char.affiliation)}</dd></>}
            {char.attackType && <><dt>{t('攻击距离')}</dt><dd>{t(char.attackType)}</dd></>}
            <dt>{t('加强')}</dt><dd>{t(data['char-meta'].chars?.[char.id]?.strengthened ? '已加强' : '未加强')}</dd>
          </dl>
        </div>
      </div>

      <Section title={t('基础数值')}>
        {row ? (
          <>
            <Slider label={t('等级')} value={level} max={stats.length} onChange={setLevel} />
            <div className="grid max-w-md grid-cols-4 divide-x divide-line rounded border border-line bg-panel text-center">
              {[['等级', row[0]], ['生命', row[1]], ['攻击', row[2]], ['防御', row[3]]].map(([k, v]) => (
                <div key={k} className="py-2"><div className="text-xs text-dim">{t(String(k))}</div><div className="text-lg font-semibold tabular-nums">{v}</div></div>
              ))}
            </div>
          </>
        ) : <Empty>{t('暂无数据')}</Empty>}
      </Section>

      <Skills char={char} skills={skills} term={term} />

      {builds.length > 0 && (
        <Section title={t('技能加点')}>
          <div className="overflow-x-auto rounded border border-line bg-panel">
            <table className="w-full text-left">
              <thead className="border-b border-line text-xs text-dim">
                <tr><th className="px-3 py-1.5 font-normal">{t('流派')}</th>{BUILD_SKILLS.map(([k, l]) => <th key={k} className="w-20 px-2 text-center font-normal">{t(l)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {builds.map((b, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2"><div className="font-medium">{t(b.name)}</div>{b.desc && <div className="text-xs text-dim">{b.desc}</div>}</td>
                    {BUILD_SKILLS.map(([k]) => {
                      const n = Math.max(1, Math.min(10, Math.round(Number(b.skills?.[k])) || 1))
                      return <td key={k} className={cx('px-2 text-center text-base tabular-nums', n >= 8 ? 'font-bold' : n <= 1 && 'text-dim')}>{n}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {emblems.length > 0 && (
        <Section title={t('纹章')}>
          <div className="grid gap-2 lg:grid-cols-2">
            {emblems.map((c, i) => (
              <div key={i} className="rounded border border-line bg-panel">
                <div className="border-b border-line px-3 py-1.5"><b>{t(c.name) || `#${i + 1}`}</b>{c.desc && <span className="ml-2 text-xs text-dim">{c.desc}</span>}</div>
                {EMB_LEVELS.filter(l => c.levels[l].length).map(l => (
                  <div key={l} className="flex gap-3 px-3 py-1.5">
                    <span className="w-9 shrink-0 text-xs leading-5 text-dim">{l.replace('lv', 'Lv')}</span>
                    <div className="flex flex-wrap gap-1">
                      {c.levels[l].map((e, j) => {
                        const d = describeEmblem(e, data.emblems.attrs ?? [], char)
                        return d && <span key={j} className={cx('rounded-xs border-l-2 bg-sunk/60 px-1.5 text-xs leading-5', d.tone || 'border-line')}>{d.name} <b className="tabular-nums">{d.value}</b></span>
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Potentials char={char} levels={data['potential-levels'][char.id] ?? {}} term={term} />
    </>
  )
}

function Skills({ char, skills, term }: { char: Char; skills: Skill[]; term: (v: unknown) => string }) {
  const max = Math.max(1, ...skills.flatMap(s => (s.params ?? []).map(p => p.length)))
  const [lv, setLv] = useState(1)
  return (
    <Section title={t('技能')}>
      {!skills.length ? <Empty>{t('暂无数据')}</Empty> : <Slider label={t('技能等级')} value={lv} max={max} onChange={setLv} />}
      <div className="divide-y divide-line rounded border border-line bg-panel empty:hidden">
        {skills.map(s => (
          <div key={s.name} className="flex gap-3 p-3">
            {s.icon && <img src={`/assets/img/hd/charskill/${s.icon}.webp`} alt="" loading="lazy" className="size-11 shrink-0 rounded-sm p-1" style={{ background: ELEMENTS[char.element]?.color }} />}
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs text-dim">{t(s.label)}</span><b>{t(s.name)}</b>
                {s.cd && <span className="text-xs text-dim">CD {s.cd}</span>}
              </div>
              <p className="mt-1 leading-relaxed whitespace-pre-line">
                <RichText text={tx(s.desc)} value={n => { const v = at(s.params?.[n - 1], lv); return v == null ? undefined : term(v) }} />
              </p>
            </div>
          </div>
        ))}
      </div>
    </Section>
  )
}

function Potentials({ char, levels, term }: { char: Char; levels: Record<string, { params: string[][] }>; term: (v: unknown) => string }) {
  const [side, setSide] = useState<'前排' | '后排'>('前排')
  const [lv, setLv] = useState<Record<number, number>>({})
  // 满级预设：核心 10 / 其他 6（滑条上限是 13 / 9）
  const preset = (max: boolean) => setLv(Object.fromEntries(char.potentials.map(p => [p.potId, max ? (isCore(p) ? 10 : 6) : 1])))
  const groups = [[`${side}核心`, '核心潜能'], [`${side}特有`, '特有潜能'], ['通用', '通用潜能']]
    .map(([flow, label]) => ({ label, items: char.potentials.filter(p => p.flow === flow) }))
    .filter(g => g.items.length)
  const btn = 'h-7 rounded-sm border border-line px-3 text-xs hover:border-ink'

  const card = (p: Potential) => {
    const params = levels[p.potId]?.params
    const cur = lv[p.potId] ?? 1
    const pick = (list?: string[]) => { const v = at(list, cur); return v == null ? undefined : term(v) }
    // 「1%/2%/3%」序列依次对应数值型参数
    const numeric = (params ?? []).filter(a => a.length > 1 && /^[0-9.]+%?$/.test(a[0]))
    return (
      <div key={p.potId} className="flex gap-3 rounded border border-line bg-panel p-3">
        <PotIcon pot={p} className="size-16 self-start rounded-lg" />
        <div className="min-w-0 flex-1">
          <b>{t(p.name)}</b>
          {params && (
            <div className="my-1 flex items-center gap-2 text-xs">
              <input type="range" min={1} max={potMax(p)} value={cur} aria-label={t('等级')} onChange={e => setLv({ ...lv, [p.potId]: Number(e.target.value) })} className="w-32" />
              <span className="tabular-nums">Lv <b>{cur}</b><span className="text-dim">/{potMax(p)}</span></span>
            </div>
          )}
          <p className="leading-relaxed whitespace-pre-line">
            <RichText text={tx(p.desc)} value={n => pick(params?.[n - 1])} series={i => pick(numeric[i])} />
          </p>
        </div>
      </div>
    )
  }

  return (
    <Section title={t('潜能')}>
      {!char.potentials.length ? <Empty>{t('暂无数据')}</Empty> : (
        <>
          <div className="mb-3 flex flex-wrap justify-between gap-2">
            <div className="flex gap-1">
              {(['前排', '后排'] as const).map(s => (
                <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)} className={cx(btn, side === s && 'border-ink bg-ink text-bg')}>{t(s === '前排' ? '主控' : '援护')}</button>
              ))}
            </div>
            <div className="flex gap-1">
              <button type="button" onClick={() => preset(false)} className={btn}>{t('初始')}</button>
              <button type="button" onClick={() => preset(true)} className={btn}>{t('满级')}</button>
            </div>
          </div>
          {groups.map(g => (
            <div key={g.label} className="mb-4">
              <h3 className="mb-1.5 text-xs text-dim">{t(g.label)}</h3>
              <div className="grid gap-2 lg:grid-cols-2">{g.items.map(card)}</div>
            </div>
          ))}
        </>
      )}
    </Section>
  )
}
