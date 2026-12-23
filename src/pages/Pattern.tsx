import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { useData } from '../lib/data'
import { t, tx } from '../lib/i18n'
import { ELEMENTS, NOTES, elementLabel, noteKey, translateTerm } from '../lib/game'
import type { DataFiles, Harmony, Pattern as P } from '../lib/types'
import { RichText } from '../components/RichText'
import { BackLink, Empty, ElIcon, Section, Slider, Stars, Status } from '../components/ui'
import { NotFound } from './NotFound'

export function Pattern() {
  const id = useSearchParams()[0].get('id')
  const { data, error } = useData(['patterns', 'disc-skills', 'dict'])
  if (!data) return <Status error={error} />
  const p = data.patterns.patterns.find(x => x.id === id)
  if (!p) return <NotFound />
  return <Detail key={p.id} p={p} ds={data['disc-skills'][p.id] ?? {}} dict={data.dict} />
}

function Notes({ row }: { row?: Record<string, number> }) {
  const entries = Object.entries(row ?? {})
  if (!entries.length) return <span className="text-xs text-dim">{t('无音符需求')}</span>
  return (
    <span className="flex flex-wrap gap-2 text-xs">
      {entries.map(([n, c]) => {
        const k = noteKey(n)
        return <span key={n} className="flex items-center gap-0.5 tabular-nums" title={t(NOTES[k] ?? n)}><img src={`/assets/img/ui/note-${k}.png`} alt={t(NOTES[k] ?? n)} className="size-4" />×{c}</span>
      })}
    </span>
  )
}

function Effect({ icon, color, name, buffs, children }: { icon?: string; color: string; name?: string; buffs?: string[]; children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded border border-line bg-panel p-3">
      {icon && <img src={'/' + icon} alt="" loading="lazy" className="size-11 shrink-0 rounded-sm p-1" style={{ background: color }} />}
      <div className="min-w-0 flex-1 space-y-2">
        <b>{t(name)}</b>
        {children}
        {!!buffs?.length && <div className="flex gap-1">{buffs.map(b => <img key={b} src={'/' + b} alt="" loading="lazy" className="size-6" />)}</div>}
      </div>
    </div>
  )
}

/** 模板里的 {N} 对应逗号分隔的当级参数 */
function Desc({ tpl, values }: { tpl?: string; values?: string }) {
  const list = (values ?? '').split(',')
  return <p className="leading-relaxed whitespace-pre-line"><RichText text={tx(tpl ?? '')} value={n => list[n - 1]} /></p>
}

function HarmonyCard({ h, color, max }: { h: Harmony; color: string; max: number }) {
  const [lv, setLv] = useState(1)
  return (
    <Effect icon={h.skillImg} color={color} name={h.name} buffs={h.buffs}>
      <Slider label={t('协奏等级')} value={lv} max={h.params?.length || max} onChange={setLv} />
      <Desc tpl={h.tpl} values={h.params?.[lv - 1] ?? h.params?.[0]} />
      <Notes row={h.levels?.[Math.min(lv, h.levels.length) - 1]} />
    </Effect>
  )
}

function Detail({ p, ds, dict }: { p: P; ds: DataFiles['disc-skills'][string]; dict: Record<string, string> }) {
  const [lv, setLv] = useState(1)
  const [tier, setTier] = useState(1)
  const color = ELEMENTS[p.element as keyof typeof ELEMENTS]?.color ?? '#777'
  const stat = ds.stat ?? []
  const noteRows = ds.supportNote ?? []
  const tierMax = p.maxLevel || p.melody?.params?.length || 5
  const row = stat[Math.min(lv, stat.length) - 1] ?? []
  // 阶数加成只加攻击：dupe[0] 对应 2 阶
  const bonus = tier < 2 ? 0 : p.melody?.dupe?.[Math.min(tier - 2, p.melody.dupe.length - 1)] ?? 0
  const harmony = p.harmony ?? []
  return (
    <>
      <BackLink to="/patterns" label="返回秘纹图鉴" />
      <div className="mt-2 flex flex-wrap items-start gap-4">
        {p.portrait && <img src={'/' + p.portrait} alt={t(p.name)} className="size-40 rounded border border-line bg-panel object-cover sm:size-52" />}
        <div className="min-w-60 flex-1">
          <h1 className="text-2xl font-bold">{t(p.name)}</h1>
          <dl className="mt-3 grid max-w-md grid-cols-[6rem_1fr] border-t border-line [&>*]:border-b [&>*]:border-line [&>*]:py-1.5 [&>dt]:text-dim">
            <dt>{t('品质')}</dt><dd><Stars n={p.rarity} /></dd>
            <dt>{t('属性')}</dt><dd className="flex items-center gap-1.5"><ElIcon el={p.element} />{elementLabel(p.element)}</dd>
            {!!p.funcs?.length && <><dt>{t('功能')}</dt><dd>{p.funcs.map(x => t(x)).join('、')}</dd></>}
          </dl>
        </div>
      </div>

      <Section title={t('主效果')}>
        {!p.melody?.name ? <Empty>{t('暂无数据')}</Empty> : (
          <>
            <Slider label={t('秘纹等级')} value={lv} max={stat.length || 90} onChange={setLv} />
            <Slider label={t('秘纹阶数')} value={tier} max={tierMax} onChange={setTier} />
            <Effect icon={p.melody.skillImg} color={color} name={p.melody.name} buffs={p.melody.buffs}>
              <Desc tpl={p.melody.tpl} values={p.melody.params?.[tier - 1]} />
              <Notes row={noteRows[Math.max(0, Math.min(Math.floor(lv / 10), noteRows.length - 1))]} />
              <dl className="flex gap-6 border-t border-line pt-2">
                {ds.statKeys?.map((k, i) => row[i] != null && row[i] !== '' && (
                  <div key={k}><dt className="text-xs text-dim">{translateTerm(k, dict)}</dt><dd className="font-semibold tabular-nums">{k === 'ATK' && bonus ? Number(row[i]) + bonus : translateTerm(row[i], dict)}</dd></div>
                ))}
              </dl>
            </Effect>
          </>
        )}
      </Section>

      {/* 3 星秘纹本来就没有协奏效果 */}
      {(harmony.length > 0 || p.rarity > 3) && (
        <Section title={t('协奏效果')}>
          {!harmony.length ? <Empty>{t('暂无数据')}</Empty> : <div className="space-y-2">{harmony.map((h, i) => <HarmonyCard key={i} h={h} color={color} max={tierMax} />)}</div>}
        </Section>
      )}
    </>
  )
}
