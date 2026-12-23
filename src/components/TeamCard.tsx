import { Link } from 'react-router'
import { t } from '../lib/i18n'
import { elementKeyOf, normPower, potTotal, presetOf, scenesOf } from '../lib/game'
import type { Character, Pattern, PotentialCfg, Team } from '../lib/types'
import { CopyButton, ElIcon, cx } from './ui'

interface Props { team: Team; chars: Character[]; patterns: Pattern[]; cfg?: PotentialCfg }

export function TeamGrid({ teams, ...rest }: { teams: Team[] } & Omit<Props, 'team'>) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-4">
      {teams.map(team => <TeamCard key={team.id} team={team} {...rest} />)}
    </ul>
  )
}

const tagCls = 'rounded-sm bg-sunk px-1.5 py-0.5 text-[11px] text-dim'

function TeamCard({ team, chars, patterns, cfg }: Props) {
  const to = `/team?id=${team.id}`
  const tags = team.tags ?? {}
  const el = elementKeyOf(tags.element)
  const power = normPower(tags.power)
  const scenes = scenesOf(team)
  const picked = [0, 1, 2].map(i => chars.find(x => x.id === team.chars?.[i]))
  const discs = (label: string, ids: (string | null)[] | undefined, border: string, chip: string) => (
    <div>
      <div className={cx('mb-1 rounded-sm text-center text-[11px] leading-5 font-semibold', chip)}>{label}</div>
      <div className="grid grid-cols-3 gap-1">
        {[0, 1, 2].map(i => {
          const p = patterns.find(x => x.id === ids?.[i])
          return (
            <span key={i} className={cx('block aspect-square overflow-hidden rounded border-2 bg-sunk', border)}>
              {p?.portrait && <img src={'/' + p.portrait} alt={t(p.name)} title={t(p.name)} loading="lazy" className="size-full object-cover" />}
            </span>
          )
        })}
      </div>
    </div>
  )
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-line bg-panel">
      <Link to={to} className="group block flex-1">
        <div className="flex items-center gap-1.5 border-b border-line bg-sunk/60 px-3 py-2">
          {el && <ElIcon el={el} size={20} />}
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold group-hover:text-accent">{team.name || t('队伍')}</span>
          <span className="shrink-0 text-xs text-dim">{t('潜能总等级')} <b className="text-sm text-accent tabular-nums">{potTotal(team)}</b></span>
        </div>
        <div className="space-y-2 p-3">
          <div className="grid grid-cols-3 gap-2">
            {picked.map((c, i) => (
              <span key={i} className="relative block aspect-square overflow-hidden rounded-md bg-sunk">
                {c?.portrait && <img src={'/' + c.portrait} alt={t(c.name)} loading="lazy" className="size-full scale-110 object-cover" />}
                {c && <span className="absolute inset-x-0 bottom-0 truncate bg-[rgb(20_40_75/0.72)] px-1 text-center text-[11px] leading-5 font-semibold text-white">{t(c.name)}</span>}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {discs(t('主位秘纹'), team.mainPatterns, 'border-[#ff699d]/60', 'bg-[#ff699d]/15 text-[#b52d61] dark:text-[#ff9dbf]')}
            {discs(t('辅位秘纹'), team.subPatterns, 'border-[#4a9eff]/60', 'bg-[#4a9eff]/15 text-[#1d66b8] dark:text-[#93c5ff]')}
          </div>
          <div className="flex min-h-5 flex-wrap gap-1">
            {power && <span className={cx(tagCls, '!bg-[#ffc13d]/20 font-semibold !text-[#8a6400] dark:!text-[#ffd166]')}>{t(power)}</span>}
            {tags.style && <span className={tagCls}>{t(tags.style)}</span>}
            {scenes.map(x => <span key={x} className={tagCls}>{t(x)}</span>)}
          </div>
        </div>
      </Link>
      <div className="grid grid-cols-2 gap-2 px-3 pb-3">
        <Link to={to} className="flex h-8 items-center justify-center rounded-md border border-line text-xs hover:border-brand hover:text-accent">{t('查看')}</Link>
        <CopyButton text={presetOf(team, chars, cfg)} className="h-8 rounded-md !border-brand !bg-brand font-semibold text-white hover:brightness-110 disabled:!border-line disabled:!bg-sunk disabled:!text-dim" />
      </div>
    </li>
  )
}
