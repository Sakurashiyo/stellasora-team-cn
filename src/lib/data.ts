import { useEffect, useState } from 'react'
import { languageReady } from './i18n'
import { DAMAGE_TYPES, type DataFiles } from './types'

type Key = keyof DataFiles
type OptionalKey = 'char-meta' | 'char-builds' | 'emblems' | 'char-emblems' | 'updates'
const cache = new Map<Key, Promise<unknown>>()
const resolved = new Map<Key, unknown>()
const readyTranslations = new Set<'names' | 'texts'>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validData(key: Key, data: unknown) {
  if (!isRecord(data)) return false
  if (key === 'dps-data') return isRecord(data.chars) && isRecord(data.patterns)
  if (key === 'note-effects') return isRecord(data.patterns)
  if (['dps-scope', 'talent-scope', 'hit-schedule', 'pot-extra'].includes(key)) return isRecord(data.chars)
  if (key === 'team-dps-summary') {
    return isRecord(data.teams) && Object.values(data.teams).every(row =>
      isRecord(row) && [row.dps, row.dmg60, row.dmg180, row.calibration].every(n => typeof n === 'number' && n > 0 && Number.isFinite(n))
      && Array.isArray(row.members) && row.members.every(m => m && typeof m.id === 'string'
        && Number.isFinite(m.dps) && Number.isFinite(m.share) && DAMAGE_TYPES.includes(m.type)))
  }
  return true
}

function load(key: Key) {
  let p = cache.get(key)
  if (!p) {
    p = fetch(`/assets/data/${key}.json`, { cache: 'no-cache' }) // 每次向服务器校验，没变就用本地缓存（304）
      .then(r => {
        if (!r.ok) throw new Error(`${key}.json: HTTP ${r.status}`)
        return r.json()
      })
      .then(data => {
        if (!validData(key, data)) {
          throw new Error(`${key}.json: invalid data`)
        }
        resolved.set(key, data)
        return data
      })
      .catch(err => {
        cache.delete(key)
        throw err
      })
    cache.set(key, p)
  }
  return p
}

// 同一份加点数据在旅人页可选，在 DPS 计算中必需。降级结果不能进入共享缓存。
function loadOptional(key: OptionalKey) {
  return load(key).catch(error => {
    console.warn('可选数据加载失败，暂不展示相关内容', { key, error })
    return {}
  })
}

export function useData<K extends Key, O extends OptionalKey = never>(required: readonly K[], optional: readonly O[] = [], translations: 'names' | 'texts' = 'names') {
  type Data = Pick<DataFiles, K | O>
  const [state, setState] = useState<{ data: Data | null; error: string }>(() => {
    const keys = [...required, ...optional]
    const ready = readyTranslations.has(translations) && keys.every(key => resolved.has(key))
    return { data: ready ? Object.fromEntries(keys.map(key => [key, resolved.get(key)])) as Data : null, error: '' }
  })
  const [attempt, setAttempt] = useState(0)
  const sig = `${required.join()}|${optional.join()}`
  useEffect(() => {
    let alive = true
    const keys = [...required, ...optional]
    const requests = [...required.map(load), ...optional.map(loadOptional)]
    Promise.all([languageReady(translations === 'texts'), Promise.all(requests)]).then(
      ([, vals]) => {
        readyTranslations.add('names')
        readyTranslations.add(translations)
        if (alive) setState({ data: Object.fromEntries(keys.map((k, i) => [k, vals[i]])) as Data, error: '' })
      },
      err => alive && setState({ data: null, error: String(err instanceof Error ? err.message : err) }),
    )
    return () => { alive = false }
  }, [sig, attempt, translations])
  function retry() {
    setState({ data: null, error: '' })
    setAttempt(n => n + 1)
  }
  return { ...state, retry }
}
