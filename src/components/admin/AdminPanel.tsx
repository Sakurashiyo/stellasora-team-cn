import { Formation } from './Formation'
import type { DataFiles, Team } from '../../lib/types'
import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { useData } from '../../lib/data'
import { t } from '../../lib/i18n'
import { Status, cx } from '../ui'
import { writeLocal, download, fields, load, type Draft, type Kind, type Row } from './drafts'
import teamIcon from '../../assets/home/team.webp'
import newsIcon from '../../assets/home/news.webp'

const button = 'rounded-md border border-line px-3 py-2 text-xs font-semibold hover:border-brand disabled:opacity-50'
const input = 'block w-full rounded-md border border-line bg-panel p-2 text-sm text-ink'

export default function AdminPanel({ close, initialKind, teamId }: { close: () => void; initialKind: Kind; teamId: string | null }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<Kind>(initialKind)
  const { data, error, retry } = useData(['preset-teams', 'updates', 'characters', 'patterns', 'potential-cfg'])
  const [repo, setRepo] = useState(() => localStorage.getItem('station:repository') ?? '')
  const [branch, setBranch] = useState(() => localStorage.getItem('station:branch') ?? 'main')
  const [configured, setConfigured] = useState(false)
  const valid = /^[a-zA-Z0-9-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(repo) && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/.test(branch) && !branch.includes('..')
  const dirty = useRef(false)
  const leave = () => !dirty.current || window.confirm(t('放弃未保存的修改？'))
  useEffect(() => {
    ref.current!.showModal()
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  return createPortal(
    <dialog ref={ref} aria-labelledby="admin-heading" onCancel={e => { e.preventDefault(); if (leave()) close() }}
      style={{ width: 'min(1200px, 96vw)', maxWidth: '96vw', maxHeight: '94dvh' }} className="m-auto overflow-y-auto whitespace-normal rounded-2xl border border-line bg-bg text-sm text-ink shadow-xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-panel px-4 py-3">
        <div><h2 id="admin-heading" className="text-lg font-bold">{t('本地编辑台')}</h2>
          <p className="mt-1 text-xs text-dim">{t('草稿保存在浏览器中。写入本地前会自动备份。')}</p></div>
        <button className={button + ' shrink-0'} onClick={() => { if (leave()) close() }}>{t('关闭')}</button>
      </div>
      {data ? <div className="p-3 sm:p-5">
        <details className="mb-3 rounded-lg border border-line bg-panel p-3 text-xs">
          <summary className="cursor-pointer font-bold text-accent">{t('仓库设置')}{valid && ' · ' + repo + ' / ' + branch}</summary>
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e => {
            e.preventDefault()
            if (!valid) return
            localStorage.setItem('station:repository', repo)
            localStorage.setItem('station:branch', branch)
            setConfigured(true)
          }}>
            <label className="min-w-0 flex-1 basis-48">GitHub<input className={input} required placeholder="owner/repository" value={repo} onChange={e => { setRepo(e.target.value.trim()); setConfigured(false) }} /></label>
            <label className="min-w-0 flex-1 basis-32">{t('分支')}<input className={input} required value={branch} onChange={e => { setBranch(e.target.value.trim()); setConfigured(false) }} /></label>
            <button className={button} disabled={!valid}>{t(configured ? '已保存至本机' : '保存设置')}</button>
          </form>
          <p className="mt-2 text-dim">{t('填写自己的仓库。导出后在 GitHub 上传同名文件，核对差异后提交。')}</p>
        </details>
        <div className="mb-4 grid grid-cols-2 gap-3">
          {(['preset-teams','updates'] as const).map(k => {
            const teams = k === 'preset-teams'
            return <button key={k} aria-pressed={kind === k} onClick={() => {
              if (k !== kind && leave()) { dirty.current = false; setKind(k) }
            }} className="flex items-center gap-2 rounded-xl border border-line bg-panel p-2 font-bold aria-pressed:border-brand aria-pressed:bg-brand/10 sm:px-4">
              <img src={teams ? teamIcon : newsIcon} alt="" className="size-8 object-contain" />
              {t(teams ? '配队方案' : '更新日志')}<span className="ml-auto text-accent">{teams ? data[k].teams.length : (data.updates.entries?.length ?? 0)}</span>
            </button>
          })}
        </div>
        <Editor data={data} teamId={teamId} upload={valid ? 'https://github.com/' + repo + '/upload/' + branch + '/assets/data' : ''} key={kind} kind={kind} source={data[kind]} rows={kind === 'updates' ? (data.updates.entries ?? []) : data['preset-teams'].teams}
          mark={v => { dirty.current = v }} leave={leave} />
      </div> : <Status error={error} onRetry={retry} />}
    </dialog>, document.body
  )
}

function Editor({ data, kind, rows, source, mark, leave, teamId, upload }: {
  data: Pick<DataFiles, 'characters' | 'patterns' | 'potential-cfg'>
  teamId: string | null; upload: string
  kind: Kind; rows: Row[]; source: object; mark: (v: boolean) => void; leave: () => boolean
}) {
  const teams = kind === 'preset-teams'
  const key = 'station:drafts:v1:' + kind
  const [store, setStore] = useState(() => {
    try { return load(key) } catch { return null }
  })
  const [writing, setWriting] = useState(false)
  const direct = teams && !!teamId && rows.some(r => String(r.id) === teamId)
  const [showList, toggleList] = useState(!direct)
  const [query, search] = useState('')
  const [only, filter] = useState(false)
  const [current, select] = useState<Draft | undefined>(() => {
    if (!teams || !teamId) return undefined
    const row = rows.find(r => String(r.id) === teamId)
    return store?.rows.find(d => String(d.id) === teamId) ?? (row && fields(row, true))
  })
  const [message, feedback] = useState('')
  const [revision, revise] = useState(0)
  if (!store) return <p role="alert">{t('本地草稿读取失败，请检查浏览器存储。')}</p>
  const saved = store.rows
  const drafts = new Map(saved.map(d => [d.id, d]))
  const all = [...saved, ...rows.filter(r => !drafts.has(r.id)).map(r => fields(r, teams))]
  const visible = all
    .filter(d => (!only || drafts.has(d.id)) && (d.title + ' ' + d.text).toLowerCase().includes(query.trim().toLowerCase()))
  const original = all.find(d => d.id === current?.id)
  const modified = (d: Draft) => !original || d.title !== original.title || d.text !== original.text || d.date !== original.date || JSON.stringify(d.formation) !== JSON.stringify(original.formation)
  const changed = !!current && modified(current)
  function open(d: Draft) {
    if (!leave()) return
    select(d); feedback(''); mark(false)
    if (direct) toggleList(false)
  }
  function change(d: Draft) {
    select(d)
    feedback('')
    mark(modified(d))
  }
  function save(d: Draft) {
    if (!d.title.trim()) { feedback('标题不能为空'); return }
    if (d.formation && d.formation.chars?.filter(Boolean).length !== 3) { feedback('请选择三名旅人'); return }
    if (teams && d.formation) {
      const now = new Date()
      const date = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('/')
      d = {...d, formation:{...d.formation,date,updatedAt:now.getTime()}}
    }
    if (!persist([d, ...saved.filter(x => x.id !== d.id)])) return
    select(d); mark(false); feedback('已保存至本机')
  }
  function persist(next: Draft[]) {
    const raw = JSON.stringify(next)
    try {
      if (localStorage.getItem(key) !== store!.raw) { feedback('其他窗口已更新草稿，请重新打开编辑台。'); return false }
      localStorage.setItem(key, raw)
    } catch { feedback('草稿保存失败，请检查浏览器存储。'); return false }
    setStore({ raw, rows: next })
    return true
  }
  function discard(id: string) {
    if (!window.confirm(t('丢弃这条草稿？未导出的修改会丢失。'))) return
    if (!persist(saved.filter(x => x.id !== id))) return
    const row = rows.find(r => r.id === id)
    select(row && fields(row, teams)); revise(revision + 1); mark(false); feedback('草稿已丢弃')
  }
  return <div className={cx('grid min-w-0 gap-4', showList && 'md:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]')}>
    {showList && <div className="min-w-0">
      <input type="search" className={input} aria-label={t('搜索标题或内容')} placeholder={t('搜索标题或内容')} value={query} onChange={e => search(e.target.value)} />
      <label className="my-2 flex items-center gap-2 text-xs text-dim"><input type="checkbox" checked={only} onChange={e => filter(e.target.checked)} />{t('仅看草稿')} ({saved.length})</label>
      <div className="max-h-36 overflow-y-auto rounded-lg border border-line bg-panel md:h-[50dvh] md:max-h-[600px]">
        {visible.map(d => <button key={d.id} aria-pressed={current?.id === d.id} onClick={() => open(d)} className="flex w-full items-center gap-2 border-b border-line p-3 text-left hover:bg-sunk aria-pressed:bg-brand/15">
          <span className="truncate">{d.title || d.id}</span>{drafts.has(d.id) && <small className="ml-auto shrink-0 text-accent">{t('草稿')}</small>}
        </button>)}
        {!visible.length && <p className="p-3 text-dim">{t('没有符合条件的结果')}</p>}
      </div>
    </div>}
    <div className="min-w-0 rounded-xl border border-line bg-panel p-2 sm:p-4">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {direct && <button className={button} aria-expanded={showList} onClick={() => toggleList(!showList)}>{t('配队方案')} {showList ? '−' : '+'}</button>}
        {current && <strong className="min-w-0 break-words text-base">{current.title}</strong>}
        {teams && <button type="button" className={button} onClick={()=>{
          const id = 't_' + crypto.randomUUID()
          open({id,title:'',text:'',date:'',isNew:true,formation:{id,chars:[null,null,null],pots:[{},{},{}],mainPatterns:Array(3).fill(null),subPatterns:Array(3).fill(null),mainBackup:Array(5).fill(null),subBackup:Array(5).fill(null)}})
        }}>{t('新建配队')}</button>}
        {!teams && <button className={button} onClick={() => {
          const now = new Date()
          open({ id: 'local-' + crypto.randomUUID(), title: '', text: '', date: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,10) })
        }}>{t('新建日志')}</button>}
        <button className={button + ' ml-auto'} disabled={!!changed} onClick={() => {
          try { download(kind, source, rows, saved) } catch (e) { if (e instanceof Error) feedback(e.message); else throw e }
        }}>{t('导出 JSON')}</button>
        {import.meta.env.DEV && 'showDirectoryPicker' in window && <button className={button} title={t('请选择项目的 assets/data 文件夹')} disabled={writing || changed || !saved.length} onClick={async () => {
          setWriting(true)
          feedback('')
          try {
            if (localStorage.getItem(key) !== store.raw) { feedback('其他窗口已更新草稿，请重新打开编辑台。'); return }
            feedback(await writeLocal(kind, source, rows, saved))
          } catch (e) {
            if (!(e instanceof DOMException && e.name === 'AbortError')) feedback('写入失败，请检查目录和权限')
          } finally { setWriting(false) }
        }}>{t('备份并写入本地')}</button>}
        {upload && !changed && <a href={upload} target="_blank" rel="noopener noreferrer" className={button + ' text-accent'}>{t('前往 GitHub 上传')}</a>}
      </div>
      {current ? <form className="space-y-3" onSubmit={e => { e.preventDefault(); save(current) }}>
        <label className="block text-xs font-semibold text-dim">{t('标题')}<input required className={cx(input, 'mt-1 font-normal')} value={current.title} onChange={e => change({ ...current, title: e.target.value })} /></label>
        {teams && <Formation key={current.id + ':' + revision} team={current.formation ?? rows.find(x=>x.id===current.id) as Team} chars={data.characters.characters} discs={data.patterns.patterns} cfg={data['potential-cfg']} update={formation=>change({...current,formation})} />}
        {!teams && <label className="block">{t('日期')}<input required type="date" className={input} value={current.date} onChange={e => change({ ...current, date: e.target.value })} /></label>}
        <label className="block">{t(teams ? '队伍简介' : '正文')}<textarea rows={14} className={cx(input, 'min-h-[32dvh] resize-y leading-7 md:min-h-[38dvh] !text-base')} value={current.text} onChange={e => change({ ...current, text: e.target.value })} /></label>
        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-line bg-panel py-2">
          {drafts.has(current.id) && <button type="button" className={cx(button, 'mr-auto')} onClick={() => discard(current.id)}>{t('丢弃草稿')}</button>}
          <span role="status" className="text-xs text-accent">{message ? t(message) : changed && t('未保存')}</span>
          <button className={cx(button, 'bg-brand text-white')} disabled={!changed}>{t('保存草稿')}</button></div>
      </form> : <p className="py-16 text-center text-dim">{t('选择一条记录开始编辑')}</p>}
      {!current && <p role="status" className="mt-2 text-xs text-accent">{message && t(message)}</p>}
    </div>
  </div>
}
