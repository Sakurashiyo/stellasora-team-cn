import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'

// 数据、图片、字体仍放在仓库根目录的 assets/（更新脚本写的就是那里），这里只做映射，不复制第二份
const ROOT = path.resolve(import.meta.dirname, '..')
const SHARED = ['data', 'img', 'fonts', 'i18n']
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
        const file = path.join(ROOT, url)
        const ok = SHARED.some(d => file.startsWith(path.join(ROOT, 'assets', d) + path.sep))
        if (!ok || PRIVATE.test(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
        res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream')
        fs.createReadStream(file).pipe(res)
      })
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
