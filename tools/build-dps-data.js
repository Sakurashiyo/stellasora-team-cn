/**
 * build-dps-data.js —— 从原始 ss-data 导出伤害计算所需的补充数据
 * 输出 assets/data/dps-data.json：
 *   chars[siteCharId] = { cd: { main, support, ult }（秒）, stats: [[Level, ATK, CritRate, CritDmg], ...] }
 * 读：tools/ss-data/character.json（原始深数据）+ assets/data/characters.json（站内 sid 映射）
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'ss-data', 'character.json'), 'utf8'));
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/characters.json'), 'utf8')).characters || [];

function pctNum(v) {
  if (v == null) return 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
  if (!isFinite(n)) return 0;
  return String(v).indexOf('%') >= 0 ? n / 100 : n;
}
function secNum(v) {
  if (v == null) return 0;
  const n = parseFloat(String(v));
  return isFinite(n) ? n : 0;
}
const discRaw = JSON.parse(fs.readFileSync(path.join(__dirname, 'ss-data', 'disc.json'), 'utf8'));
const siteP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/patterns.json'), 'utf8')).patterns || [];
// 纯生命模板（技能按生命上限结算）：从原始技能描述里自动识别（最大生命 / Max HP），不再写死角色 id
function hpScaling(r) {
  try {
    const txt = ['normalAtk', 'skill', 'supportSkill', 'ultimate'].map(function (k) { const s = r && r[k]; return s ? String(s.descCN || '') + ' ' + String(s.desc || '') : ''; }).join(' ');
    return /造成[^。；]{0,80}?最大生命|dealing[^.]{0,80}?Max HP/i.test(txt);   // 只有「造成…最大生命…伤害」才算生命模板（护盾/回血不算）
  } catch (e) { return false; }
}
// 只保留非零数值字段并保留 5 位小数，减小 dps-data.json 体积
function compactAcc(acc) {
  if (!acc) return null;
  const o = {};
  // 合理性上限：部分潜能的 tooltip 配对被 fx 库解错，会出现 critDmg +2340%、dmgMultiplier +800% 这类离谱值，裁剪到可信范围
  const CAPS = { atkPct: 3, hpPct: 3, critRate: 1, critDmg: 2, skill: 3, ult: 3, normal: 3, minion: 3, mark: 3, elemental: 3, allDmg: 3, dmgMultiplier: 1, vulnSum: 0.5, skillCritRate: 0.6, skillCritDmg: 2 };
  Object.keys(acc).forEach(function (k) { let v = acc[k]; if (typeof v === 'number' && v && isFinite(v)) { if (CAPS[k] !== undefined && v > CAPS[k]) v = CAPS[k]; o[k] = Math.round(v * 100000) / 100000; } });
  if (acc.vuln && typeof acc.vuln === 'object') { let s = 0; Object.keys(acc.vuln).forEach(function (k) { if (typeof acc.vuln[k] === 'number' && isFinite(acc.vuln[k])) s += acc.vuln[k]; }); s = Math.min(s, 0.5); if (s) o.vulnSum = Math.round(s * 100000) / 100000; }
  return o;
}
const out = { generatedAt: new Date().toISOString(), chars: {}, patterns: {} };
let ok = 0, miss = 0;
site.forEach(function (c) {
  const r = raw[String(c.sid)];
  if (!r) { miss++; return; }
  const cd = {
    main: secNum(r.skill && r.skill.cooldown),
    support: secNum(r.supportSkill && r.supportSkill.cooldown),
    ult: secNum(r.ultimate && r.ultimate.cooldown),
    normal: 0
  };
  // 等级 → 取该等级里基础数值最高的一行（突破会重复同一等级，取最高）
  const byLv = {};
  (r.stat || []).forEach(function (row) {
    if (!row || !row.Level) return;
    const lv = Number(row.Level);
    const rec = [lv, Number(row.ATK) || 0, pctNum(row['Crit Rate']), pctNum(row['Crit DMG']), Number(row.HP) || 0];
    if (!byLv[lv] || rec[1] > byLv[lv][1]) byLv[lv] = rec;
  });
  // 天赋 / 命座原始节点（effectType + params + 中文描述），供后续接入命座乘区
  const tal = (r.talent || []).map(function (group) {
    return { name: group.nameCN || group.name || '', boosts: (group.boost || []).map(function (b) {
      return { effectType: b.effectType || [], params: b.params || [], descCN: String(b.descCN || '').replace(/<[^>]+>/g, '').replace(/&Param(\d+)&/g, '{$1}') };
    }) };
  });
  out.chars[c.id] = { sid: c.sid, cd: cd, hpScale: hpScaling(r), talents: tal, stats: Object.keys(byLv).map(function (k) { return byLv[k]; }).sort(function (a, b) { return a[0] - b[0]; }) };
  ok++;
});
// 秘纹：星级 + 是否活动秘纹（source 含 Event）→ 默认等级/阶数用
siteP.forEach(function (p) { const r = discRaw[String(p.sid)]; if (!r) return; const src = (r.source || []).map(function (x) { return String(x).toLowerCase(); }); out.patterns[p.id] = { star: Number(p.rarity) || 0, event: src.indexOf('event') >= 0, mainEff: (r.mainSkill ? { desc: String(r.mainSkill.descCN || ''), params: String(r.mainSkill.params || '') } : null) }; });
// ===== v4：用 HitDamage 解码库把每个技能拆成「伤害类型 → 每级总倍率」 =====
let hitsLib = null;
try { hitsLib = require('./dps-hit-lib.js'); } catch (e) { hitsLib = null; }
const TYPE_MAP = { 'Auto Attack': 'normal', 'Skill': 'skill', 'Ultimate': 'ult', 'Mark': 'mark', 'Minion': 'minion' };
function summarizeHits(rawChar) {
  const res = {};
  const d = hitsLib.buildCharacterHits(rawChar);
  ['normalAtk', 'skill', 'supportSkill', 'ultimate'].forEach(function (slot) {
    const s = d.skills[slot]; if (!s) return;
    const o = {};
    s.hits.forEach(function (h) {
      if (h.missing || !h.fractionByLevel) return;
      const tk = h.damageType && h.damageType.key; const short = TYPE_MAP[tk]; if (!short) return;
      const rep = (h.repeatFromDesc && Number(h.repeatFromDesc) > 0) ? Number(h.repeatFromDesc) : 1;
      const arr = h.fractionByLevel;
      const dst = o[short] || (o[short] = new Array(13).fill(0));
      for (let i = 0; i < 13; i++) { const v = arr[Math.min(i, arr.length - 1)] || 0; dst[i] += v * rep; }
    });
    Object.keys(o).forEach(function (k) { o[k] = o[k].map(function (v) { return Math.round(v * 100000) / 100000; }); });
    res[slot] = o;
  });
  return res;
}
if (hitsLib) {
  let hc = 0;
  site.forEach(function (c) {
    const r = raw[String(c.sid)]; if (!r || !out.chars[c.id]) return;
    try { out.chars[c.id].skillHits = summarizeHits(r); hc++; } catch (e) { /* 缺表等：该角色退回旧版倍率求和 */ }
  });
  console.log('skillHits decoded: ' + hc + ' / ' + site.length);
}

// ===== v5：用 fx 的 EffectId 解码库导出每个潜能的逐级加成 + 天赋静态加成 =====
let fxLib = null;
try { fxLib = require('./dps-effect-lib.js'); } catch (e) { fxLib = null; }
if (fxLib) {
  let fxTables = null;
  try { fxTables = fxLib.loadTables(path.join(__dirname, 'ss-data', 'EN/bin')); } catch (e) { fxTables = null; }
  const plAll = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/potential-levels.json'), 'utf8'));
  let fxCount = 0;
  site.forEach(function (c) {
    const r = raw[String(c.sid)]; if (!r || !out.chars[c.id]) return;
    try {
      const row = plAll[c.id] || {};
      const potFx = {};
      Object.keys(row).forEach(function (pid) {
        const max = Math.min(13, Number(row[pid].max) || 1);
        const arr = [];
        for (let lv = 1; lv <= max; lv++) {
          const o = {}; o[pid] = lv;
          const res = fxLib.extractCharBonuses(r, row, { tables: fxTables, charId: c.id, levels: o, includeTalents: false });
          let acc = null;
          try { acc = fxLib.toDpsAcc(res.bonuses || [], { applyStacks: true }); } catch (e2) { acc = null; }
          arr.push(compactAcc(acc));
        }
        potFx[pid] = arr;
      });
      let talAcc = null;
      try {
        const resT = fxLib.extractCharBonuses(r, row, { tables: fxTables, charId: c.id, levels: {}, includeTalents: true });
        talAcc = compactAcc(fxLib.toDpsAcc(resT.bonuses || [], { applyStacks: true }));
      } catch (e3) { talAcc = null; }
      out.chars[c.id].potFx = potFx;
      out.chars[c.id].talentAcc = talAcc;
      fxCount++;
    } catch (e) { /* 单角色失败：dps.js 退回旧启发式 */ }
  });
  console.log('potFx exported: ' + fxCount + ' / ' + site.length);
}

// ===== v6：导出协奏（副调）的无条件常驻效果 + 需求等级 =====
let noteLib = null;
try { noteLib = require('./dps-note-lib.js'); } catch (e) { noteLib = null; }
if (noteLib) {
  let nc = 0;
  siteP.forEach(function (p) {
    const r = discRaw[String(p.sid)]; if (!r || !out.patterns[p.id]) return;
    try {
      const d = noteLib.describePatternNotes(r, null, path.join(__dirname, 'ss-data'));
      const sec = {};
      ['h1', 'h2'].forEach(function (k) {
        const s = d[k]; if (!s || !s.levels || !s.unconditionalEffects || !s.unconditionalEffects.length) return;
        sec[k] = {
          effects: s.unconditionalEffects.map(function (e) { return { stat: e.stat, element: e.element || e.damageElement || null, values: (e.values || []).map(function (v) { return Math.round(v * 100000) / 100000; }), scope: e.scope || null }; }),
          reqs: s.levels.map(function (lv) { return lv.requirements || {}; })
        };
      });
      if (sec.h1 || sec.h2) { out.patterns[p.id].sec = sec; nc++; }
    } catch (e) { /* skip */ }
  });
  console.log('pattern secondaries exported: ' + nc + ' / ' + siteP.length);
}

fs.writeFileSync(path.join(ROOT, 'assets/data/dps-data.json'), JSON.stringify(out), 'utf8');
console.log('dps-data: chars ' + ok + ' / ' + site.length + ', missing raw ' + miss + ', patterns ' + Object.keys(out.patterns).length);
const sample = out.chars[Object.keys(out.chars)[0]];
console.log('  sample', Object.keys(out.chars)[0], JSON.stringify(sample.cd), 'levels', sample.stats.length, 'last', JSON.stringify(sample.stats[sample.stats.length - 1]));
