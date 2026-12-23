import { t } from '../lib/i18n'
import { potRarity } from '../lib/game'
import type { Potential } from '../lib/types'
import { FitText } from './FitText'
import { cx } from './ui'

// 标记的描边色
const EDGE = { core: '#e0399f', rare: '#6a48d8', common: '#d17800' }

const MARKS: Record<string, { shape: string; dot?: string }> = {
  Round: { shape: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z' },
  Diamond: { shape: 'M12 2 19 12 12 22 5 12Z', dot: 'M12 8 15 12 12 16 9 12Z' },
  Triangle: { shape: 'M12 4 21 19.500H3Z' },
}

function Mark({ pot, className }: { pot: Potential; className: string }) {
  const m = pot.corner ? MARKS[pot.corner] : undefined
  if (!m) return null
  const edge = EDGE[potRarity(pot)]
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" strokeLinejoin="round" className={cx('absolute left-1/2 -translate-x-1/2 -translate-y-1/2', className)}>
      <path d={m.shape} stroke={edge} strokeWidth="4.600" fill={edge} />
      <path d={m.shape} stroke="#fff" strokeWidth="2.200" />
      {m.dot && <path d={m.dot} fill="#fff" />}
    </svg>
  )
}

const Icon = ({ pot, className }: { pot?: Potential; className: string }) =>
  pot?.icon ? <img src={'/' + pot.icon} alt={t(pot.name)} loading="lazy" className={cx('object-contain drop-shadow-[0_1px_2px_rgb(0_0_0/0.3)]', className)} /> : null

/** 方形图标 + 底图 */
export function PotIcon({ pot, className = 'size-16 rounded-lg' }: { pot?: Potential; className?: string }) {
  return (
    <span className={cx('pot-art relative block shrink-0 overflow-hidden', `pot-${potRarity(pot)}`, className)}>
      <Icon pot={pot} className="size-full p-[3%]" />
      {pot && <Mark pot={pot} className="top-[84%] w-[24%]" />}
    </span>
  )
}

export function PotCard({ pot, name, level }: { pot?: Potential; name: string; level: number }) {
  const rarity = potRarity(pot)
  const core = rarity === 'core'
  return (
    <div className={cx('pot-art relative aspect-[2/3] overflow-hidden rounded-lg bg-white shadow-[0_1px_4px_rgb(30_40_80/0.3)]', core && 'pot-full border-2 border-[#9d7bea]', `pot-${rarity}`)}>
      {!core && <div className="absolute inset-x-0 top-[68%] bottom-0 bg-white" />}
      <Icon pot={pot} className="absolute top-[3%] left-[-1%] aspect-square w-[102%]" />
      {pot && <Mark pot={pot} className="top-[62%] w-[20%]" />}
      <span className="absolute top-0 left-0 h-[12%] w-[36%] bg-white text-center text-sm leading-[1.3] font-bold text-[#2b3a5c] tabular-nums [clip-path:polygon(0_0,100%_0,82%_100%,0_100%)]">{level}</span>
      <span className={cx('absolute inset-x-0 bottom-0 flex h-[28%] items-center px-1 text-center leading-tight font-bold',
        core ? 'text-[#1c2650] [paint-order:stroke_fill] [-webkit-text-stroke:3.5px_#fff]' : 'text-[#1c2650]')}>
        <FitText text={t(name)} max={13} />
      </span>
    </div>
  )
}
