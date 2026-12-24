import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'

// 数据、图片、字体仍放在仓库根目录的 assets/（更新脚本写的就是那里），这里只做映射，不复制第二份
const ROOT = path.resolve(import.meta.dirname, '..')
const SHARED = ['data', 'img', 'fonts']
const I18N = path.join(ROOT, 'assets/i18n')

// 保持旧站词典不变，开发和生产使用相同的分片。
function translations(lang: string) {
  const source = JSON.parse(fs.readFileSync(path.join(I18N, `${lang}.json`), 'utf8'))
  return (['names', 'texts'] as const).map(part => {
    const entries = source[part]
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || !Object.values(entries).every(v => typeof v === 'string')) {
      throw new Error(`翻译数据无效：${lang}.${part}`)
    }
    return { fileName: `assets/i18n/${lang}.${part}.json`, source: JSON.stringify(entries) }
  })
}
const PRIVATE = /(^|[\\/])(_backup|_original)([\\/]|$)/
const MIME: Record<string, string> = {
  '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
}

function sharedAssets(): Plugin {
  return {
    name: 'shared-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url || '').split('?')[0])
        // 仅开发服务器读取独立配置，打包继续使用共享数据。
        if (url === '/assets/data/auth.json') {
          const local = path.join(import.meta.dirname, '.admin-auth.local')
          if (fs.existsSync(local)) {
            res.setHeader('Cache-Control', 'no-store')
            res.setHeader('Content-Type', 'application/json')
            res.end(fs.readFileSync(local))
            return
          }
        }
        const match = /^\/assets\/i18n\/(en|ja)\.(names|texts)\.json$/.exec(url)
        if (match) {
          const part = translations(match[1]).find(item => '/' + item.fileName === url)!
          res.setHeader('Content-Type', MIME['.json'])
          res.end(part.source)
          return
        }
        const file = path.join(ROOT, url)
        const ok = SHARED.some(d => file.startsWith(path.join(ROOT, 'assets', d) + path.sep))
        if (!ok || PRIVATE.test(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
        res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream')
        fs.createReadStream(file).pipe(res)
      })
    },
    generateBundle() {
      for (const lang of ['en', 'ja']) {
        for (const file of translations(lang)) this.emitFile({ type: 'asset', ...file })
      }
    },
    closeBundle() {
      for (const d of SHARED) {
        fs.cpSync(path.join(ROOT, 'assets', d), path.resolve(import.meta.dirname, 'dist/assets', d), {
          recursive: true,
          filter: src => !PRIVATE.test(src),
        })
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), sharedAssets()],
  // 打包产物放 static/，避免和共享的 assets/ 混在一起
  build: { assetsDir: 'static' },
})
