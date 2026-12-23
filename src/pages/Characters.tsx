import { Link, useSearchParams } from 'react-router'
import { useData } from '../lib/data'
import { f, t } from '../lib/i18n'
import { ELEMENTS, ELEMENT_KEYS, ROLES } from '../lib/game'
import type { Character, DataFiles } from '../lib/types'
import { FitText } from '../components/FitText'
import { Empty, ElIcon, FilterBox, FilterRow, PageHead, Stars, Status } from '../components/ui'

// 卡片底边的色条：5 星紫青，4 星金
const STRIPE: Record<number, string> = {
  5: 'bg-[linear-gradient(90deg,#b77cf0,#8f9cf5_50%,#6fe0ea)]',
  4: 'bg-[linear-gradient(90deg,#f4a93a,#ffd45c_50%,#ffe9a0)]',
}

/** 仿游戏的旅人卡：属性在左上、职业色带在右上、星级和名字压在立绘底部 */
export function CharGrid({ chars, meta }: { chars: Character[]; meta: DataFiles['char-meta'] }) {
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7 lg:gap-2.5">
      {chars.map(c => (
        <li key={c.id}>
          <Link to={`/character?id=${c.id}`} className="group relative block">
            <span className="absolute -top-1.5 -left-1.5 z-10 drop-shadow-[0_2px_2px_rgb(0_0_0/0.35)] [&>img]:size-7.5 sm:[&>img]:size-9.5"><ElIcon el={c.element} size={38} /></span>
            <div className="overflow-hidden rounded-lg border border-line bg-panel group-hover:border-ink">
            <div className="relative aspect-[4/5] bg-sunk">
              {c.portrait && <img src={'/' + c.portrait} alt="" loading="lazy" className="size-full object-cover" />}
              <span className="absolute top-1.5 right-0 max-w-[calc(100%-2rem)] sm:max-w-[calc(100%-2.5rem)] truncate bg-[linear-gradient(90deg,#a78bf0,#6f9cf0)] py-0.5 pr-1 pl-2.5 text-[10px] sm:pr-1.5 sm:pl-3 sm:text-[11px] leading-4 font-bold text-white [clip-path:polygon(8px_0,100%_0,100%_100%,0_100%)]">
                {t(ROLES[c.role || 'balanced'])}
              </span>
              {meta.chars?.[c.id]?.strengthened && <span className="absolute top-8 right-0 bg-[#191918]/85 px-1.5 text-[10px] leading-4 text-white">{t('加强')}</span>}
              <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(transparent,rgb(255_255_255/0.88)_45%,#fff)] px-1.5 pt-5 pb-1 text-[#1c2650]">
                <Stars n={c.rarity} />
                <FitText text={t(c.name)} max={16} className="font-bold" />
              </div>
            </div>
            <div className={`h-1.5 ${STRIPE[c.rarity] ?? STRIPE[4]}`} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function Characters() {
  const { data, error } = useData(['characters'], ['char-meta'])
  const [params, setParams] = useSearchParams()
  if (!data) return <Status error={error} />
  const get = (k: string) => params.get(k) ?? ''
  const set = (k: string) => (v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v); else next.delete(k)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const all = data.characters.characters
  const meta = data['char-meta']
  const list = all
    .filter(c => (!get('el') || c.element === get('el')) && (!get('role') || (c.role || 'balanced') === get('role')) && (!get('star') || String(c.rarity) === get('star'))
      && (!get('buff') || String(!!meta.chars?.[c.id]?.strengthened) === get('buff')))
    .sort((a, b) => b.sid - a.sid)
  return (
    <>
      <PageHead title={t('旅人图鉴')} note={f('当前 {n} / {total}', { n: list.length, total: all.length })} />
      <FilterBox>
        <FilterRow label={t('属性')} value={get('el')} onChange={set('el')} options={ELEMENT_KEYS.map(k => ({ value: k, label: <><ElIcon el={k} size={14} />{t(ELEMENTS[k].name)}</> }))} />
        <FilterRow label={t('职业')} value={get('role')} onChange={set('role')} options={Object.entries(ROLES).map(([v, l]) => ({ value: v, label: t(l) }))} />
        <FilterRow label={t('星级')} value={get('star')} onChange={set('star')} options={[5, 4].map(n => ({ value: String(n), label: <Stars n={n} /> }))} />
        <FilterRow label={t('加强')} value={get('buff')} onChange={set('buff')} options={[{ value: 'true', label: t('已加强') }, { value: 'false', label: t('未加强') }]} />
      </FilterBox>
      {list.length ? <CharGrid chars={list} meta={meta} /> : <Empty>{t('没有符合条件的结果')}</Empty>}
    </>
  )
}
