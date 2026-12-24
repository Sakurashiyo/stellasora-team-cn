import type { Team } from '../../lib/types'
export type Kind = 'preset-teams' | 'updates'
export type Row = { id: string; name?: string; title?: string; description?: string; date?: string; body?: string }
export type Draft = { isNew?: boolean; formation?: Team; id: string; title: string; text: string; date: string }
export function fields(row: Row, teams: boolean): Draft {
  return { id: row.id, title: (teams ? row.name : row.title) ?? '', text: (teams ? row.description : row.body) ?? '', date: row.date ?? '' }
}
export function load(key: string) {
  const raw = localStorage.getItem(key)
  const rows: unknown = raw === null ? [] : JSON.parse(raw)
  if (!Array.isArray(rows) || rows.some(r => !r || !['id','title','text','date'].every(k => typeof r[k] === 'string') || !r.id || !r.title.trim())) {
    throw new Error('本地草稿格式错误')
  }
  return { raw, rows: rows as Draft[] }
}
function serialize(kind: Kind, source: object, rows: Row[], drafts: Draft[]) {
  const teams = kind === 'preset-teams'
  const byId = new Map(drafts.map(d => [d.id, d]))
  const result = rows.map(row => {
    const draft = byId.get(row.id)
    if (!draft) return row
    byId.delete(row.id)
    return teams ? { ...row, ...draft.formation, id: row.id, name: draft.title, description: draft.text }
      : { ...row, title: draft.title, date: draft.date, body: draft.text }
  })
  for (const d of byId.values()) {
    if (teams && d.isNew && d.formation?.id === d.id && d.id.startsWith('t_')) {
      result.unshift({ ...d.formation, name: d.title, description: d.text })
      continue
    }
    if (teams || !d.id.startsWith('local-')) throw new Error('原始数据已变化，请重新核对草稿。')
    result.unshift({ id: d.id, title: d.title, date: d.date, body: d.text })
  }
  // 旧版站点靠 updatedAt 判断文件是否比本机缓存新
  const data = { ...source, [teams ? 'teams' : 'entries']: result, updatedAt: new Date().toISOString() }
  return JSON.stringify(data, null, 2) + '\n'
}
export function download(kind: Kind, source: object, rows: Row[], drafts: Draft[]) {
  const url = URL.createObjectURL(new Blob([serialize(kind, source, rows, drafts)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.download = kind + '.json'
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface DirectoryPicker { showDirectoryPicker(options: { mode: 'readwrite' }): Promise<FileSystemDirectoryHandle> }
export async function writeLocal(kind: Kind, source: object, rows: Row[], drafts: Draft[]) {
  const output = serialize(kind, source, rows, drafts)
  const root = await (window as Window & typeof globalThis & DirectoryPicker).showDirectoryPicker({ mode: 'readwrite' })
  if (root.name !== 'data') return '请选择项目的 assets/data 文件夹'
  const file = await root.getFileHandle(kind + '.json')
  const original = await file.getFile()
  const before = await original.text()
  if (JSON.stringify(JSON.parse(before)) !== JSON.stringify(source)) return '文件已变化，请刷新并核对草稿'
  const folder = await root.getDirectoryHandle('_backup', { create: true })
  const backup = await folder.getFileHandle(kind + '-' + Date.now() + '-' + crypto.randomUUID() + '.json', { create: true })
  const copy = await backup.createWritable()
  await copy.write(original)
  await copy.close()
  if (await (await file.getFile()).text() !== before) return '文件已变化，请刷新并核对草稿'
  const writer = await file.createWritable()
  await writer.write(output)
  await writer.close()
  return '已备份并写入，请刷新页面'
}
