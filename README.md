# 星塔旅人配队一览（React 版）

《星塔旅人 / Stella Sora》的玩家自制资料站：旅人图鉴、秘纹图鉴、配队方案、预设码复制和 DPS 估算，支持简体中文、英语、日语。

这是对仓库根目录旧版（原生 HTML / CSS / JS）的前端重写。两版共用同一份数据和图片，旧版说明见[根目录 README](../README.md)。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```bash
cd web
npm install
npm run dev       # 开发服务器
npm run build     # 类型检查 + 打包到 web/dist
npm run preview   # 预览打包结果
```

## 技术栈

React 19、React Router 8、Tailwind CSS 4、TypeScript、Vite 8。

## 目录

```
web/
├── public/_headers      Cloudflare Pages 缓存与安全策略
├── src/
│   ├── pages/           各页面
│   ├── components/      卡片、页头、DPS 面板等组件
│   ├── lib/             数据读取、多语言、预设码、DPS 计算、登录、埋点
│   ├── assets/          潜能卡底图与星星（SVG）
│   └── index.css        主题颜色与全局样式
└── vite.config.ts       把仓库根目录的 assets/ 接进开发和打包流程
```

## 数据

数据、图片、字体和游戏名词翻译都在仓库根目录的 `assets/`，`web/` 里没有副本。开发时直接读取，打包时复制到 `dist/assets/`。

更新数据仍用原来的脚本（`tools/UPDATE-DATA.bat` 等）。线上的数据需要重新构建部署后才会更新。

## 页面

| 路径 | 内容 |
|---|---|
| `/` | 横幅、最新更新、按属性的配队概览、今日旅人 |
| `/characters`、`/character?id=` | 旅人图鉴与详情（数值、技能、潜能、加点、纹章） |
| `/patterns`、`/pattern?id=` | 秘纹图鉴与详情（主效果、协奏效果） |
| `/teams`、`/team?id=` | 配队列表与详情（预设码、潜能、秘纹、DPS 估算） |
| `/updates` | 更新日志 |

旧版的 `xxx.html?…` 链接会跳转到对应的新路径。

## 开发须知

- **多语言**：代码和数据里一律用中文作为键。界面词条在 `src/lib/messages.json`，格式为 `"中文": ["English", "日本語"]`；游戏名词和描述在 `assets/i18n/<语言>.json`。漏掉词条时页面显示中文。
- **DPS 估算**：`src/lib/dps.ts` 移植自 `assets/js/dps.js`。旧版还在用的话，改公式要两边一起改。本机调整过的参数存在 `localStorage` 的 `ss_dps_v1`，与旧版通用。
- **技能加点缺省**：`char-builds.json` 里没有匹配队伍流派的加点时，DPS 按技能 1 级计算。
- **管理员登录**：用 `assets/data/auth.json` 里的 PBKDF2 哈希在浏览器里校验。该文件是公开可下载的，这个登录不能当作安全边界。

## 部署（尚未在线上验证）

Cloudflare Pages 建议设置：

| 项 | 值 |
|---|---|
| 根目录 | `web` |
| 构建命令 | `npm run build` |
| 输出目录 | `dist` |

切换前要处理：

- 仓库根目录的 `functions/`（统计接口 `/api/*`）不在 `web/` 下，按上面的设置不会被部署，需要迁移过来。
- 统计接口依赖的 KV 绑定 `STATS` 和相关环境变量要确认仍然有效。

## 旧版有、新版还没有的功能

- 管理员编辑（配队、加点、纹章、更新日志）和统计页。目前登录后只是不计入访问统计。
- 维护页开关。
- 首页与列表页的预渲染、`sitemap.xml`、`robots.txt`、IndexNow。

## 声明

本站为玩家自制的非官方资料整理工具，与游戏官方无任何关联。站内游戏素材版权归原发行商所有，仅用于资料展示，本站不以任何形式盈利。
