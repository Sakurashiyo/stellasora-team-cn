import { Link } from 'react-router'
import { t } from '../../lib/i18n'
import type { Character } from '../../lib/types'
import { cx } from '../ui'

const btn = 'flex h-9 items-center rounded-sm border px-4 text-[13px] font-semibold whitespace-nowrap'

/** 首页横幅：左边标题和入口，右边是最新几位旅人的斜切立绘 */
export function Hero({ chars }: { chars: Character[] }) {
  const newest = chars.filter(c => c.portrait).sort((a, b) => b.sid - a.sid).slice(0, 5)
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-line bg-panel md:h-56 md:flex-row">
      <div className="flex flex-1 flex-col justify-center px-5 py-5 md:px-8">
        <div className="text-xs text-dim">{t('星塔旅人 · 配队与图鉴')}</div>
        <h1 className="mt-1.5 text-2xl font-bold md:text-[28px]">{t('星塔旅人配队一览')}</h1>
        <p className="mt-1 text-[13px] text-dim">{t('快速找到配队方案 · 一键导入预设码')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/teams" className={cx(btn, 'border-brand bg-brand text-white shadow-[0_3px_0_rgb(31_53_96/0.3)] hover:brightness-110')}>{t('浏览配队方案')}</Link>
          <Link to="/characters" className={cx(btn, 'border-line bg-panel hover:border-brand')}>{t('旅人图鉴')}</Link>
          <Link to="/updates" className={cx(btn, 'border-line bg-panel hover:border-brand')}>{t('更新日志')}</Link>
        </div>
      </div>
      <div className="flex h-32 shrink-0 gap-[3px] md:h-auto md:w-[46%]">
        {newest.map((c, i) => (
          <Link key={c.id} to={`/character?id=${c.id}`} title={t(c.name)}
            className={cx('group relative min-w-0 flex-1 overflow-hidden bg-sunk [clip-path:polygon(22px_0,100%_0,calc(100%-22px)_100%,0_100%)]', i > 0 && '-ml-[19px]', i === newest.length - 1 && '![clip-path:polygon(22px_0,100%_0,100%_100%,0_100%)]')}>
            <img src={'/' + c.portrait} alt={t(c.name)} className="size-full scale-110 object-cover transition-[filter] group-hover:brightness-110" />
          </Link>
        ))}
      </div>
    </div>
  )
}
