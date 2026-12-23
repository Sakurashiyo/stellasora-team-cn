import { useData } from '../lib/data'
import { t } from '../lib/i18n'
import { teamDate } from '../lib/game'
import type { UpdateEntry } from '../lib/types'
import { Empty, PageHead, Status } from '../components/ui'

/** 正文里的 [图:id] 决定图片位置；没引用到的图片排在最后 */
function Body({ entry }: { entry: UpdateEntry }) {
  const images = (entry.images ?? []).filter(im => im?.src).map((im, i) => ({ ...im, key: String(im.id ?? 'i' + i) }))
  const parts = String(entry.body ?? '').split(/\[图:([^\]]+)\]/)
  const used = new Set(parts.filter((_, i) => i % 2))
  const fig = (im: (typeof images)[number]) => (
    <figure key={im.key} className="my-2">
      {/* 带版本号，避免坏图被长缓存 */}
      <img src={(im.src.startsWith('data:') ? '' : '/') + im.src + (im.src.startsWith('data:') ? '' : `?v=${encodeURIComponent(entry.updatedAt || entry.id)}`)} alt={im.caption ?? ''} loading="lazy" className="max-h-[70vh] max-w-full rounded border border-line" />
      {im.caption && <figcaption className="mt-1 text-xs text-dim">{im.caption}</figcaption>}
    </figure>
  )
  return (
    <div className="max-w-3xl leading-relaxed">
      {parts.map((s, i) => {
        if (i % 2) { const im = images.find(x => x.key === s); return im ? fig(im) : null }
        return s.split(/\n{2,}/).filter(x => x.trim()).map((x, j) => <p key={`${i}-${j}`} className="my-2 whitespace-pre-line">{x.trim()}</p>)
      })}
      {images.filter(im => !used.has(im.key)).map(fig)}
    </div>
  )
}

export function Updates() {
  const { data, error } = useData(['updates'])
  if (!data) return <Status error={error} />
  const entries = [...(data.updates.entries ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id.localeCompare(a.id))
  return (
    <>
      <PageHead title={t('更新日志')} />
      {!entries.length && <Empty>{t('还没有更新日志')}</Empty>}
      <div className="divide-y divide-line rounded border border-line bg-panel empty:hidden">
        {entries.map((e, i) => (
          <details key={e.id} open={i === 0} className="group">
            <summary className="flex cursor-pointer items-baseline gap-4 px-3 py-2.5 hover:bg-sunk/50">
              <time className="w-24 shrink-0 text-xs text-dim tabular-nums">{teamDate(e)}</time>
              <span className="flex-1 font-semibold">{e.title}</span>
              <span className="text-dim group-open:rotate-90">›</span>
            </summary>
            <div className="border-t border-line px-3 py-2 sm:pl-31"><Body entry={e} /></div>
          </details>
        ))}
      </div>
    </>
  )
}
