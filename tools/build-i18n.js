/**
 * build-i18n.js —— 从 ss-data 生成日语 / 英语对照表
 *
 * 产出：assets/i18n/ja.json、en.json
 *   names  游戏内专有名词（旅人、秘纹、潜能、技能、势力等） 中文 → 目标语言
 *   texts  描述模板（保留 &ParamN&、{N}、@@术语@@ 占位符）       中文 → 目标语言
 *
 * 键就是站点数据里的中文原文，按 sid / potId 对应到上游，
 * 所以站点数据本身不用改，前端只在显示时替换。
 *
 * 用法：node tools/build-i18n.js [ss-data目录]（要在 build-data.js、build-skills.js 之后跑）
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SD = process.argv[2] || path.join(__dirname, 'ss-data');
const DATA = path.join(ROOT, 'assets', 'data');
const rd = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const site = f => rd(path.join(DATA, f));

const LANGS = {
  ja: { field: 'JP', dir: 'JP/language/ja_JP' },
  en: { field: '', dir: 'EN/language/en_US' }
};

// 与 build-data.js 的清洗保持一致
function clean(s) {
  return String(s || '')
    .replace(/\s*Param\d+\s*:[^\u0000-\u001f]*?(?=$|[\u000b\n])/g, ' ')
    .replace(/\((?:ScriptParameterValue|CommonData|EffectValue|BuffValue|HitDamage|LaminatedNum|HiddenParam\d*|AttributeType\d*|OnceAdditionalAttribute[A-Za-z]*|EffectType[A-Za-z0-9]*)[^)]*\)/g, ' ')
    .replace(/<color=[^>]*>/g, '').replace(/<\/color>/g, '')
    .replace(/#{1,2}([^#]{1,40})#\d+#/g, (m, t) => '@@' + t.trim() + '@@')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const chars = site('characters.json').characters;
const pats = site('patterns.json').patterns;
const skills = site('character-skills.json');
const potLv = site('potential-levels.json');
const discSkills = site('disc-skills.json');
const charBin = rd(path.join(SD, 'character.json'));
const discBin = rd(path.join(SD, 'disc.json'));

// 译文引用了原文没有的参数时，填数值可能错位，记下来供检查
const holes = s => String(s).match(/&Param\d+&|\{\d+\}/g) || [];

for (const [lang, cfg] of Object.entries(LANGS)) {
  const names = {}, texts = {};
  const warnings = [];
  const name = (zh, to) => { if (zh && to && zh !== to) names[zh] = to; };
  const text = (zh, raw, where) => {
    const to = clean(raw);
    if (!zh || !to) return;
    const own = holes(zh);
    if (holes(to).some(h => !own.includes(h))) warnings.push(where);
    texts[zh] = to;
  };
  const pick = (o, base) => o && o[base + cfg.field];
  const langFile = n => rd(path.join(SD, cfg.dir, n + '.json'));
  const zhFile = n => rd(path.join(SD, 'CN/language/zh_CN', n + '.json'));

  // 按相同键配对的语言文件（术语、势力、标签、音符名、旅人名）
  for (const n of ['Word', 'Force', 'CharacterTag', 'DiscTag', 'SubNoteSkill', 'Character']) {
    const zh = zhFile(n), to = langFile(n);
    for (const k of Object.keys(zh)) if (/\.1$/.test(k)) name(clean(zh[k]), clean(to[k]));
  }

  const charNames = {};
  for (const c of chars) {
    const s = charBin[String(c.sid)];
    if (!s) continue;
    const toName = langFile('Character')['Character.' + c.sid + '.1'] || (lang === 'en' ? s.name : null);
    name(c.name, toName);
    if (toName) charNames[c.sid] = toName;

    const upstreamPots = {};
    Object.values(s.potential || {}).forEach(g => g.forEach(p => { upstreamPots[p.id] = p; }));
    for (const p of c.potentials || []) {
      const u = upstreamPots[p.potId];
      if (!u) continue;
      name(p.name, pick(u, 'name'));
      text(p.desc, pick(u, 'desc'), 'potential ' + p.potId);
      const lv = (potLv[c.id] || {})[p.potId];
      if (lv && lv.desc) text(lv.desc, pick(u, 'desc'), 'potential-level ' + p.potId);
    }

    for (const [k, one] of Object.entries(skills[c.id] || {})) {
      const u = s[k];
      if (!u) continue;
      name(one.name, pick(u, 'name'));
      text(one.desc, pick(u, 'desc'), 'skill ' + c.sid + ' ' + k);
    }

  }

  for (const p of pats) {
    const d = discBin[String(p.sid)];
    if (!d) continue;
    const discTitle = lang === 'en' ? d.name : langFile('Item')['Item.' + p.sid + '.1'];
    name(p.name, discTitle);

    const ms = d.mainSkill || {};
    name(p.melody && p.melody.name, pick(ms, 'name'));
    if (p.melody && p.melody.tpl) text(p.melody.tpl, pick(ms, 'desc'), 'melody ' + p.sid);

    const secs = [d.secondarySkill1, d.secondarySkill2].filter(Boolean);
    (p.harmony || []).forEach((h, i) => {
      const sec = secs.find(x => (x.nameCN || x.name) === h.name) || secs[i];
      if (!sec) return;
      name(h.name, pick(sec, 'name'));
      text(h.tpl, pick(sec, 'desc'), 'harmony ' + p.sid);
    });

    const ds = discSkills[p.id] || {};
    if (ds.main) name(ds.main.name, pick(ms, 'name'));
    [['h1', d.secondarySkill1], ['h2', d.secondarySkill2]].forEach(([k, sec]) => {
      if (!ds[k] || !sec) return;
      name(ds[k].name, pick(sec, 'name'));
      text(ds[k].desc, pick(sec, 'desc'), 'disc-skill ' + p.sid + ' ' + k);
    });
  }

  const outDir = path.join(ROOT, 'assets', 'i18n');
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, lang + '.json');
  fs.writeFileSync(file, JSON.stringify({ names, texts }), 'utf8');

  const missingChars = chars.filter(c => !charNames[c.sid]).map(c => c.name);
  const missingPats = pats.filter(p => !names[p.name]).map(p => p.name);
  console.log(lang + ': 名词 ' + Object.keys(names).length + ' / 描述 ' + Object.keys(texts).length + ' / ' + Math.round(fs.statSync(file).size / 1024) + ' KB');
  if (missingChars.length) console.log('  没有译名的旅人: ' + missingChars.join(' '));
  if (missingPats.length) console.log('  没有译名的秘纹(' + missingPats.length + '): ' + missingPats.slice(0, 12).join(' '));
  if (warnings.length) console.log('  多出占位符(' + warnings.length + '): ' + warnings.slice(0, 12).join(', '));
}
