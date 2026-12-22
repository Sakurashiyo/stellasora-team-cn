/**
 * build-ja-font.js —— 生成日语界面用的字体 assets/fonts/NotoSansJP-subset.woff2
 *
 * MiSans 子集不含假名，回退到系统字体时各设备观感差别很大（Windows 的 Yu Gothic UI 会把假名压窄），
 * 所以自带一份 Noto Sans JP（SIL OFL 许可，可随站点分发），只保留日语界面用到的字。
 * 可变字重，一个文件覆盖全部粗细；只有切到日语时浏览器才会下载。
 *
 * 用法：node tools/build-ja-font.js [NotoSansJP 可变字体.ttf]
 *       不给路径时用 Windows 自带的 C:/Windows/Fonts/NotoSansJP-VF.ttf
 * 依赖：同 subset-fonts.js（在本目录 npm install subset-font）
 *
 * 什么时候重跑：build-i18n.js 生成了新内容之后（没重跑时，新出现的汉字会用系统字体显示）。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCE = process.argv[2] || 'C:/Windows/Fonts/NotoSansJP-VF.ttf';
const OUT = path.join(ROOT, 'assets', 'fonts', 'NotoSansJP-subset.woff2');

let subsetFont;
try {
  subsetFont = require('subset-font');
} catch (e) {
  try { subsetFont = require(path.join(__dirname, '_fonttmp', 'node_modules', 'subset-font')); }
  catch (e2) {
    console.error('[缺少依赖] 请先在本目录执行：npm install subset-font --no-audit --no-fund');
    process.exit(1);
  }
}

const chars = new Set();
const add = t => { for (const ch of String(t)) chars.add(ch); };
add(fs.readFileSync(path.join(ROOT, 'assets', 'i18n', 'ja.json'), 'utf8'));
add(fs.readFileSync(path.join(ROOT, 'assets', 'js', 'i18n.js'), 'utf8'));
// ASCII、日文标点、全部平假名与片假名、全角符号（以后新增的假名词不用重跑）
for (const [from, to] of [[0x20, 0x7e], [0x3000, 0x30ff], [0xff00, 0xff9f]]) {
  for (let c = from; c <= to; c++) chars.add(String.fromCodePoint(c));
}
add('…—–·×÷±≈→←↑↓★☆✓✕✦“”‘’');

(async () => {
  if (!fs.existsSync(SOURCE)) { console.error('[缺少字体] ' + SOURCE); process.exit(1); }
  const out = await subsetFont(fs.readFileSync(SOURCE), [...chars].join(''), { targetFormat: 'woff2' });
  fs.writeFileSync(OUT, out);
  console.log(chars.size + ' 个字符 -> ' + path.relative(ROOT, OUT) + '  ' + Math.round(out.length / 1024) + ' KB');
})();
