import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useData } from '../lib/data'
import { f, t } from '../lib/i18n'
import { ELEMENTS, ELEMENT_KEYS, dailyPick, elementKeyOf, powerRank, presetOf, teamDate } from '../lib/game'
import { Hero } from '../components/home/Hero'
import { TeamGrid } from '../components/team/TeamCard'
import { ElIcon, Section, Status, cx } from '../components/ui'
import { CharGrid } from '../components/character/CharGrid'

export function Home() {
  const { data, error } = useData(['characters', 'patterns', 'preset-teams', 'potential-cfg'], ['updates', 'char-meta'])
  const [params, setParams] = useSearchParams()
  const daily = useMemo(() => dailyPick(data?.characters.characters ?? [], 7), [data])
  if (!data) return <Status error={error} />

  const chars = data.characters.characters
  const teams = data['preset-teams'].teams
  const byEl = ELEMENT_KEYS.map(k => ({
    key: k,
    list: teams.filter(x => elementKeyOf(x.tags?.element) === k).sort((a, b) => powerRank(a.tags?.power) - powerRank(b.tags?.power)),
  })).filter(g => g.list.length)
  const current = byEl.find(g => g.key === params.get('el')) ?? byEl[0]
  const latest = [...(data.updates.entries ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id.localeCompare(a.id))[0]

  return (
    <>
      <Hero chars={chars} />
      {latest && (
        <Link to="/updates" className="mt-3 flex items-center gap-3 rounded border border-line bg-panel px-3 py-2 hover:border-ink">
          <span className="shrink-0 text-xs text-dim">{t('更新日志')}</span>
          <span className="min-w-0 flex-1 truncate font-medium">{latest.title}</span>
          <span className="text-xs text-dim tabular-nums">{teamDate(latest)}</span>
        </Link>
      )}
      {current && (
        <Section title={t('配队概览')} extra={<Link className="hover:text-ink" to={`/teams?el=${current.key}`}>{t('查看全部')} ({current.list.length}) →</Link>}>
          <div className="mb-2 flex flex-wrap gap-1">
            {byEl.map(g => (
              <button key={g.key} type="button" aria-pressed={g === current} onClick={() => setParams({ el: g.key }, { replace: true, preventScrollReset: true })}
                className={cx('flex h-8 items-center gap-1.5 rounded-sm border px-3', g === current ? 'border-brand bg-brand font-semibold text-white [&>span]:text-white/85' : 'border-line bg-panel hover:border-brand')}>
                <ElIcon el={g.key} />{t(ELEMENTS[g.key].name)}<span className="text-xs text-dim tabular-nums">{g.list.length}</span>
              </button>
            ))}
          </div>
          <TeamGrid chars={chars} patterns={data.patterns.patterns}
            teams={current.list.slice(0, 6).map(team => ({ team, code: presetOf(team, chars, data['potential-cfg']) }))} />
        </Section>
      )}
      <Section title={t('旅人速览')} extra={<Link className="hover:text-ink" to="/characters">{f('共 {n} 名', { n: chars.length })} →</Link>}>
        <CharGrid chars={daily} meta={data['char-meta']} />
      </Section>
    </>
  )
}
