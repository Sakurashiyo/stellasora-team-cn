import { Link, useSearchParams } from 'react-router'
import { DpsReport } from '../components/DpsReport'
import { useData } from '../lib/data'
import { f, t } from '../lib/i18n'
import { ELEMENTS, ELEMENT_KEYS, POWERS, SCENES, STYLES, elementKeyOf, normPower, presetOf, scenesOf, sortTeams } from '../lib/game'
import { TeamGrid } from '../components/TeamCard'
import { Empty, ElIcon, FilterBox, FilterRow, PageHead, Status } from '../components/ui'

export function Teams({ report = false }: { report?: boolean }) {
  const { data, error, retry } = useData(['characters', 'patterns', 'preset-teams', 'potential-cfg'])
  const [params, setParams] = useSearchParams()
  if (!data) return <Status error={error} onRetry={retry} />
  const get = (k: string) => params.get(k) ?? ''
  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) if (v) next.set(k, v); else next.delete(k)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const set = (k: string) => (v: string) => update({ [k]: v })

  const chars = data.characters.characters
  const cfg = data['potential-cfg']
  const all = data['preset-teams'].teams
  const q = get('q').trim()
  const lower = q.toLowerCase()
  const code = q.replace(/\s+/g, '')
  const matches = sortTeams(all).filter(x => {
    if (get('el') && elementKeyOf(x.tags?.element) !== get('el')) return false
    if (get('style') && x.tags?.style !== get('style')) return false
    if (get('power') && normPower(x.tags?.power) !== get('power')) return false
    if (get('scene') && !scenesOf(x).includes(get('scene'))) return false
    if (!q) return true
    if (code.length >= 12 && presetOf(x, chars, cfg) === code) return true
    const names = (x.chars ?? []).flatMap(id => {
      const c = chars.find(c => c.id === id)
      return c ? [c.name, t(c.name)] : []
    })
    return [x.name ?? '', ...names].some(s => s.toLowerCase().includes(lower))
  })

  // 输入完整旅人名时，元素筛选自动跳过去
  const search = (v: string) => {
    const c = chars.find(c => [c.name, t(c.name)].some(n => n.toLowerCase() === v.trim().toLowerCase()))
    update(c && !report ? { q: v, el: c.element } : { q: v })
  }
  const filtered = ['q', 'el', 'style', 'power', 'scene'].some(get)

  return (
    <>
      <PageHead title={t(report ? 'DPS 总览' : '配队方案')} note={f('当前 {n} / {total}', { n: matches.length, total: all.length })}>
        {report && (
          <Link className="rounded border border-brand px-3 py-1 text-accent" to={{ pathname: '/teams', search: params.toString() }}>
            {t('配队方案')}
          </Link>
        )}
        <div className="flex w-full items-center gap-2 sm:w-80">
          <input type="search" list="trekkers" value={get('q')} onChange={e => search(e.target.value)} placeholder={t('搜索旅人、队伍名或预设码')}
            className="h-8 min-w-0 flex-1 rounded-sm border border-line bg-panel px-2.5 focus:border-ink focus:outline-none" />
          <datalist id="trekkers">{chars.map(c => <option key={c.id} value={t(c.name)} />)}</datalist>
          {filtered && <button type="button" onClick={() => setParams({}, { replace: true })} className="text-xs whitespace-nowrap text-dim underline hover:text-ink">{t('清除筛选')}</button>}
        </div>
      </PageHead>
      <FilterBox>
        <FilterRow label={t('元素')} value={get('el')} onChange={set('el')} options={ELEMENT_KEYS.map(k => ({ value: k, label: <><ElIcon el={k} size={14} />{t(ELEMENTS[k].name)}</> }))} />
        <FilterRow label={t('流派')} value={get('style')} onChange={set('style')} options={STYLES.map(v => ({ value: v, label: t(v) }))} />
        <FilterRow label={t('强度')} value={get('power')} onChange={set('power')} options={POWERS.map(v => ({ value: v, label: t(v) }))} />
        <FilterRow label={t('适用场合')} value={get('scene')} onChange={set('scene')} options={SCENES.map(v => ({ value: v, label: t(v) }))} />
      </FilterBox>
      {!matches.length ? <Empty>{t('没有符合条件的结果')}</Empty> : report
        ? <DpsReport teams={matches} chars={chars} />
        : <TeamGrid teams={matches} chars={chars} patterns={data.patterns.patterns} cfg={cfg} />}
    </>
  )
}
