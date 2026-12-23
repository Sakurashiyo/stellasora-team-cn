import { useEffect, useState } from 'react'
import type { DataFiles } from './types'

type Key = keyof DataFiles
// 这些文件缺失时页面照常显示
const OPTIONAL: Key[] = ['char-meta', 'char-builds', 'emblems', 'char-emblems', 'updates', 'dps-data']
const cache = new Map<Key, Promise<unknown>>()

function load(key: Key) {
  let p = cache.get(key)
  if (!p) {
    p = fetch(`/assets/data/${key}.json`, { cache: 'no-cache' }) // 每次向服务器校验，没变就用本地缓存（304）
      .then(r => {
        if (!r.ok) throw new Error(`${key}.json: HTTP ${r.status}`)
        return r.json()
      })
      .catch(err => {
        if (OPTIONAL.includes(key)) return {}
        cache.delete(key)
        throw err
      })
    cache.set(key, p)
  }
  return p
}

/** 按页面声明需要的数据文件；全部到齐前返回 null */
export function useData<K extends Key>(keys: readonly K[]) {
  const [state, setState] = useState<{ data: Pick<DataFiles, K> | null; error: string }>({ data: null, error: '' })
  const sig = keys.join()
  useEffect(() => {
    let alive = true
    Promise.all(keys.map(load)).then(
      vals => alive && setState({ data: Object.fromEntries(keys.map((k, i) => [k, vals[i]])) as Pick<DataFiles, K>, error: '' }),
      err => alive && setState({ data: null, error: String(err.message || err) }),
    )
    return () => { alive = false }
  }, [sig])
  return state
}
