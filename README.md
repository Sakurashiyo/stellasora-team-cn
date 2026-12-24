# 星塔旅人配队一览（React 版）

《星塔旅人 / Stella Sora》的玩家自制资料站：旅人图鉴、秘纹图鉴、配队方案、预设码复制和 DPS 估算，支持简体中文、英语、日语。

这是对仓库根目录旧版（原生 HTML / CSS / JS）的前端重写。两版共用同一份数据和图片，旧版说明见[根目录 README](../README.md)。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```bash
cd web
npm install
npm run dev       # 开发服务器
npm test          # 共享数据检查、DPS 回归与总览一致性
npm run build     # 类型检查 + 打包到 web/dist
npm run preview   # 预览打包结果
```

在 web 目录运行 ` npm run admin:password ` 并输入两次新密码，设置或重设本地编辑台密码。开发服务器下次登录时读取 .admin-auth.local，仅保存盐和密码校验信息。生产构建和预览沿用原配置。

## 技术栈

React 19、React Router 8、Tailwind CSS 4、TypeScript、Vite 8。

## 目录

```
web/
├── public/_headers      Cloudflare Pages 缓存与安全策略
├── src/
│   ├── pages/           各页面
│   ├── components/
│   │   ├── ui/          通用控件、富文本与文字缩放
│   │   ├── layout/      站点布局、页头控件与管理员登录
│   │   ├── home/        首页横幅
│   │   ├── character/   旅人卡片网格、技能与潜能
│   │   ├── pattern/     秘纹卡片、阶数与属性
│   │   ├── team/        配队卡片与网格
│   │   └── dps/         DPS 面板、计算器、明细与报告
│   ├── lib/             数据读取、多语言、预设码、DPS 计算、登录、埋点
│   ├── assets/          潜能卡底图与星星（SVG）
│   └── index.css        主题颜色与全局样式
└── vite.config.ts       把仓库根目录的 assets/ 接进开发和打包流程
```

## 数据

数据、图片、字体和游戏名词翻译都在仓库根目录的 `assets/`。开发时直接读取，打包时复制到 `dist/assets/`。Vite 在开发和打包时将英文、日文词典拆为 `<语言>.names.json` 和 `<语言>.texts.json`。名称随页面加载，长描述在首次进入旅人或秘纹详情时加载。新增使用 `tx()` 的页面时，给 `useData` 的第三个参数传入 `'texts'`。

更新数据仍用原来的脚本（`tools/UPDATE-DATA.bat` 等）。线上的数据需要重新构建部署后才会更新。

## 页面

| 路径 | 内容 |
|---|---|
| `/` | 横幅、最新更新、按属性的配队概览、今日旅人 |
| `/characters`、`/character?id=` | 旅人图鉴与详情（数值、技能、潜能、加点、纹章） |
| `/patterns`、`/pattern?id=` | 秘纹图鉴与详情（主效果、协奏效果） |
| `/teams`、`/team?id=` | 配队列表与详情（预设码、潜能、秘纹、DPS 估算） |
| `/dps-report` | 按默认配队对比 DPS，支持搜索、筛选和跳转详情 |
| `/updates` | 更新日志 |

旧版的 `xxx.html?…` 链接会跳转到对应的新路径。

## 开发须知

- **多语言**：代码和数据里一律用中文作为键。界面词条在 `src/lib/messages.json`，格式为 `"中文": ["English", "日本語"]`；游戏名词和描述在 `assets/i18n/<语言>.json`。漏掉词条时页面显示中文。
- **DPS 估算**：`src/lib/dps-engine.mjs` 自上游 `65d4c50` 提取计算逻辑，供 React、回归检查和总览生成脚本共用。根目录旧版 `assets/js/dps.js` 保持独立。公式及数据重建步骤见 [计算说明](../tools/DPS_CALCULATION.md)。
- **默认快照**：配队或公式变动后，在 `web` 下运行 `node ../tools/build-dps-report.js`，再运行 `npm test` 和 `npm run build`。详情页按需加载完整计算器，读取本机 `ss_dps_v1`，不会改变总览排名。
- **技能加点缺省**：按流派、站位、首套推荐依次匹配，仍无推荐的技能按 1 级计算。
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

- 管理员编辑（配队、加点、纹章、更新日志）和统计页。已支持本地编辑配队标题、简介及更新日志，保存浏览器草稿并导出 JSON。线上发布仍需服务端鉴权。
- 维护页开关。
- 首页与列表页的预渲染、`sitemap.xml`、`robots.txt`、IndexNow。

## 声明

本站为玩家自制的非官方资料整理工具，与游戏官方无任何关联。站内游戏素材版权归原发行商所有，仅用于资料展示，本站不以任何形式盈利。

登录后可从配队详情页直接编辑当前队伍，从更新日志页进入日志编辑。管理台的仓库设置只保存 owner/repository 和分支。保存草稿并导出 JSON 后，点击「前往 GitHub 上传」进入目标分支 assets/data 目录，上传文件并核对差异，提交后按自己的部署流程发布。

本地开发时，支持目录选择的浏览器可点击「备份并写入本地」，选择项目 assets/data 目录。自动备份至 _backup 后写入当前栏目全部已保存草稿。外部文件变动会阻止覆盖。
