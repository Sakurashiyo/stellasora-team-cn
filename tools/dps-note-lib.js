'use strict';
/**
 * tools/dps-note-lib.js —— 秘纹「音符 / 协奏（副调）」解码库（CommonJS，零依赖）
 * ============================================================================
 * 数据源（默认 tools/ss-data，可用 dataDir 覆盖）：
 *   disc.json                                秘纹原始条目（supportNote / secondarySkill1/2 / mainSkill…）
 *   EN/bin/SubNoteSkill.json                 13 种「音」：Scores 阈值 + EffectId + Param1/Param2
 *   EN/bin/SubNoteSkillPromoteGroup.json     秘纹 mainSkill.id → 阶段 0..8 的 {音符SkillId: 数量}
 *   EN/bin/SecondarySkill.json               协奏技能（副调/h1/h2）5 级：NeedSubNoteSkills/Score/Param1..5/EffectId
 *   EN/bin/MainSkill.json                    主旋律技能 6 级（校验用，非本库重点）
 *   CN/language/zh_CN/SubNoteSkill.json      音符技能中文名/简述/描述（键值映射，不是数组）
 *   assets/data/disc-skills.json             网站整理后的秘纹技能（h1/h2/supportNote，可选）
 *
 * 关键结论（详见 tools/_dps_note_notes.md）：
 *   1) supportNote[phase] 是「该秘纹作为辅位、处于阶段 phase 时进入星塔获得的音符」。
 *      phase = clamp(floor(秘纹等级 / 10), 0, 8)；0..8 对应等级 1-9,10-19,…,80-90。
 *      supportNote 的英文 Melody 名 ↔ 音符技能 id（90011..90023）是一一对应的：
 *        Pummel→90011 强攻(攻击%)、Luck→90012 幸运(暴击率%)、Burst→90013 暴发(暴击伤害%)、
 *        Stamina→90014 体力(生命上限%)、Focus→90015 专注(普攻伤害%)、Skill→90016 技巧(技能伤害%)、
 *        Ultimate→90017 绝招(绝招伤害%)、Aqua→90018 水、Ignis→90019 火、Ventus→90020 风、
 *        Terra→90021 地、Lux→90022 光、Umbra→90023 暗（后六种为对应元素伤害%）。
 *   2) 「音符等级」= 该音符数量（1 个音符 = 1 级 = 15 分），上限 99 级（Scores 15..1485，共 99 档）。
 *      SubNoteSkill.Param1 是「每级」加成（强攻 0.3%、幸运 0.1%、暴发 0.46%、体力 0.3%、
 *      专注 1.2%、技巧 0.46%、绝招 1%、六元素 0.3%）。总加成 = min(音符数, 99) × Param1。
 *      EffectId 900xx001 指向未随 ss-data 提供的 Effect 表；Param2 里的
 *      "Effect,LevelUp,900xx001,EffectTypeParam1,HdPct" 表示按等级给百分比属性，数值即 Param1×等级。
 *   3) 协奏技能（secondarySkill1/2，网站叫 h1/h2，主位生效）= 5 级，激活条件为若干种音符达到
 *      Lv.10/25/40/55/70（或 15/30/45/60/75 等，见 requirements / NeedSubNoteSkills）。
 *      descCN 的段落用 \u000b 分隔，{n} 对应 params 第 n 个逗号项，params 用 / 分 5 级。
 *      本库把每个子句拆成 clause，标注 conditional（是否有时机/条件/层数/目标限制）、
 *      提取 scope（全队/元素/主控/援护/职业/花令旅团…）和数值，并汇总「无条件（常驻）」加成。
 *
 * 口径说明：所有百分比数值统一输出为小数（0.03 = 3%），与 assets/js/dps.js 的 acc 字段同口径。
 * 原始字符串同时保留在 valuesRaw / raw 中。
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_DATA_DIR = path.join(__dirname, 'ss-data');

// ---------------------------------------------------------------------------
// 静态元数据
// ---------------------------------------------------------------------------
const ELEMENT_CN2EN = { '水': 'water', '火': 'fire', '风': 'wind', '地': 'earth', '光': 'light', '暗': 'dark' };
const ELEMENTS = ['water', 'fire', 'wind', 'earth', 'light', 'dark'];
const CN2ELEMENT = { '水系': 'water', '火系': 'fire', '风系': 'wind', '地系': 'earth', '光系': 'light', '暗系': 'dark' };

// 13 种音符：id 来自 SubNoteSkill.json；key 与 assets/js/data.js 的 NOTE_TYPES 键一致
const NOTE_DEFS = [
  { id: 90011, key: 'power',     short: 'Pummel',   melody: 'Melody of Pummel',   nameCN: '强攻之音', stat: 'atkPct',   element: null,    statLabel: '攻击力%' },
  { id: 90012, key: 'luck',      short: 'Luck',     melody: 'Melody of Luck',     nameCN: '幸运之音', stat: 'critRate', element: null,    statLabel: '暴击率%' },
  { id: 90013, key: 'burst',     short: 'Burst',    melody: 'Melody of Burst',    nameCN: '暴发之音', stat: 'critDmg',  element: null,    statLabel: '暴击伤害%' },
  { id: 90014, key: 'stamina',   short: 'Stamina',  melody: 'Melody of Stamina',  nameCN: '体力之音', stat: 'hpPct',    element: null,    statLabel: '生命上限%' },
  { id: 90015, key: 'focus',     short: 'Focus',    melody: 'Melody of Focus',    nameCN: '专注之音', stat: 'normalDmg',element: null,    statLabel: '普攻伤害%' },
  { id: 90016, key: 'technique', short: 'Skill',    melody: 'Melody of Skill',    nameCN: '技巧之音', stat: 'skillDmg', element: null,    statLabel: '技能伤害%' },
  { id: 90017, key: 'ultimate',  short: 'Ultimate', melody: 'Melody of Ultimate', nameCN: '绝招之音', stat: 'ultDmg',   element: null,    statLabel: '绝招伤害%' },
  { id: 90018, key: 'water',     short: 'Aqua',     melody: 'Melody of Aqua',     nameCN: '水之音',   stat: 'elementDmg', element: 'water', statLabel: '水系伤害%' },
  { id: 90019, key: 'fire',      short: 'Ignis',    melody: 'Melody of Ignis',    nameCN: '火之音',   stat: 'elementDmg', element: 'fire',  statLabel: '火系伤害%' },
  { id: 90020, key: 'wind',      short: 'Ventus',   melody: 'Melody of Ventus',   nameCN: '风之音',   stat: 'elementDmg', element: 'wind',  statLabel: '风系伤害%' },
  { id: 90021, key: 'earth',     short: 'Terra',    melody: 'Melody of Terra',    nameCN: '地之音',   stat: 'elementDmg', element: 'earth', statLabel: '地系伤害%' },
  { id: 90022, key: 'light',     short: 'Lux',      melody: 'Melody of Lux',      nameCN: '光之音',   stat: 'elementDmg', element: 'light', statLabel: '光系伤害%' },
  { id: 90023, key: 'dark',      short: 'Umbra',    melody: 'Melody of Umbra',    nameCN: '暗之音',   stat: 'elementDmg', element: 'dark',  statLabel: '暗系伤害%' }
];

const NOTE_BY_ID = {};       // '90011' -> def
const NOTE_BY_KEY = {};      // 'power'  -> def
const NOTE_BY_MELODY = {};   // 'Melody of Pummel' -> def
NOTE_DEFS.forEach(function (d) {
  NOTE_BY_ID[String(d.id)] = d;
  NOTE_BY_KEY[d.key] = d;
  NOTE_BY_MELODY[d.melody] = d;
});

const MELODY_BY_ID = {};
NOTE_DEFS.forEach(function (d) { MELODY_BY_ID[String(d.id)] = d.melody; });

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function resolveDataDir(dataDir) {
  const candidates = [];
  if (dataDir) {
    candidates.push(path.resolve(String(dataDir)));
    candidates.push(path.join(path.resolve(String(dataDir)), 'tools', 'ss-data'));
  }
  candidates.push(path.resolve(DEFAULT_DATA_DIR));
  candidates.push(path.join(process.cwd(), 'tools', 'ss-data'));
  for (let i = 0; i < candidates.length; i++) {
    if (fs.existsSync(path.join(candidates[i], 'EN', 'bin', 'SubNoteSkill.json'))) return candidates[i];
  }
  throw new Error('[dps-note-lib] 找不到 ss-data 目录（需要 EN/bin/SubNoteSkill.json）：' + candidates.join(' | '));
}

/** '0.3%' -> 0.003；'12' -> 12；'10%%' -> 0.1（容忍源数据里重复的 %） */
function tokenToNumber(token) {
  if (token == null) return NaN;
  const s = String(token).trim();
  const isPct = s.indexOf('%') >= 0;
  const n = parseFloat(s.replace(/%/g, ''));
  if (!isFinite(n)) return NaN;
  return isPct ? n / 100 : n;
}

function isPercentToken(token) {
  return String(token == null ? '' : token).indexOf('%') >= 0;
}

/** 把 params 解析成 [level][paramIndex] 的字符串二维数组。容忍 disc-skills 的嵌套数组写法。 */
function parseParamsToLevels(params) {
  let src = params;
  if (src == null) return [];
  if (Array.isArray(src)) {
    // disc-skills: params: [ ["lv1str","lv2str",...] ]
    if (src.length === 1 && Array.isArray(src[0])) src = src[0];
    if (Array.isArray(src) && src.length && typeof src[0] === 'string' && src.every(function (x) { return typeof x === 'string'; })) {
      // 可能是 per-level 字符串数组，也可能是单级逗号组；用是否含 '/' 判断
      if (src.some(function (x) { return x.indexOf('/') >= 0; })) src = src.join('/');
      else return src.map(function (lv) { return String(lv).split(',').map(function (t) { return t.trim(); }); });
    }
    if (Array.isArray(src) && src.length && Array.isArray(src[0])) {
      return src.map(function (lv) { return Array.isArray(lv) ? lv.map(String) : String(lv).split(',').map(function (t) { return t.trim(); }); });
    }
    src = String(src);
  }
  return String(src).split('/').map(function (lv) {
    return lv.split(',').map(function (t) { return t.trim(); });
  });
}

/** 清理中文富文本标签：<color=…>、</color>、##名称#编号# → 名称；保留 {n} 占位符。 */
function cleanCn(text) {
  return String(text == null ? '' : text)
    .replace(/<color=[^>]*>/g, '')
    .replace(/<\/color>/g, '')
    .replace(/##([^#]*)#\d+#/g, '$1')
    .replace(/\u000b/g, '\n');
}

function stripCnMarkup(text) {
  return cleanCn(text).replace(/[\u0000-\u001f]/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// 数据表加载（按 dataDir 缓存）
// ---------------------------------------------------------------------------
const _tableCache = new Map();

function loadTables(dataDir) {
  if (dataDir && typeof dataDir === 'object' && dataDir.noteDefById) return dataDir;
  const dir = resolveDataDir(dataDir);
  if (_tableCache.has(dir)) return _tableCache.get(dir);
  const bin = path.join(dir, 'EN', 'bin');
  const lang = path.join(dir, 'CN', 'language', 'zh_CN');
  const t = {
    dataDir: dir,
    noteSkills: readJson(path.join(bin, 'SubNoteSkill.json')),
    promoteGroups: readJson(path.join(bin, 'SubNoteSkillPromoteGroup.json')),
    secondarySkills: readJson(path.join(bin, 'SecondarySkill.json')),
    mainSkills: readJson(path.join(bin, 'MainSkill.json')),
    noteLang: readJson(path.join(lang, 'SubNoteSkill.json')),
    mainLang: fs.existsSync(path.join(lang, 'MainSkill.json')) ? readJson(path.join(lang, 'MainSkill.json')) : {},
    disk: null
  };
  // 派生：音符定义（带表内 Scores/Param1/中文名）
  t.noteDefs = NOTE_DEFS.map(function (base) {
    const sk = t.noteSkills[String(base.id)] || {};
    const langName = t.noteLang[sk.Name] || base.nameCN;
    const brief = stripCnMarkup(t.noteLang[sk.BriefDesc] || '');
    const desc = stripCnMarkup(t.noteLang[sk.Desc] || '');
    const scores = Array.isArray(sk.Scores) ? sk.Scores.map(Number) : [];
    // 每个音符值 15 分：验证 Scores[i] = 15×(i+1)，不满足时回退为「阈值=累计分」的通用换算
    let scorePerNote = 15;
    let linear = scores.length > 0;
    for (let i = 0; i < scores.length; i++) { if (scores[i] !== scorePerNote * (i + 1)) { linear = false; break; } }
    if (!linear) scorePerNote = scores.length ? scores[0] : 15;
    const perNoteRaw = sk.Param1 != null ? String(sk.Param1) : '';
    const perNote = tokenToNumber(perNoteRaw);
    // 用中文描述校验 stat 映射（不依赖上面的硬编码时也能工作）
    let detected = base.stat;
    let detectedEl = base.element;
    if (/暴击率/.test(brief)) detected = 'critRate';
    else if (/暴击伤害/.test(brief)) detected = 'critDmg';
    else if (/生命上限|生命值/.test(brief)) detected = 'hpPct';
    else if (/攻击力/.test(brief)) detected = 'atkPct';
    else if (/普攻伤害/.test(brief)) detected = 'normalDmg';
    else if (/技能伤害/.test(brief)) detected = 'skillDmg';
    else if (/绝招伤害/.test(brief)) detected = 'ultDmg';
    else {
      const m = brief.match(/(水|火|风|地|光|暗)系伤害/);
      if (m) { detected = 'elementDmg'; detectedEl = ELEMENT_CN2EN[m[1]]; }
    }
    return {
      noteId: base.id, id: base.id, key: base.key, short: base.short, melody: base.melody,
      nameCN: langName || base.nameCN, nameEN: sk.Name ? (t.noteLang[sk.Name] ? base.nameCN : '') : '',
      stat: detected, statLabel: base.statLabel, element: detectedEl,
      perNoteRaw: perNoteRaw, perNote: perNote, perNotePct: +(perNote * 100).toFixed(6),
      brief: brief, desc: desc,
      scores: scores, maxLevel: scores.length, scorePerNote: scorePerNote, linearScores: linear,
      effectIds: Array.isArray(sk.EffectId) ? sk.EffectId.slice() : [],
      param2: sk.Param2 || '', icon: sk.Icon || ''
    };
  });
  t.noteDefById = {}; t.noteDefByKey = {}; t.noteDefByMelody = {}; t.noteDefByNameCN = {};
  t.noteDefs.forEach(function (d) {
    t.noteDefById[String(d.noteId)] = d;
    t.noteDefByKey[d.key] = d;
    t.noteDefByMelody[d.melody] = d;
    t.noteDefByNameCN[d.nameCN] = d;
    t.noteDefByKey[d.short] = d;
  });
  // 派生：协奏技能按 GroupId 分组（5 级）
  t.secondaryByGroup = {};
  Object.keys(t.secondarySkills).forEach(function (k) {
    const v = t.secondarySkills[k];
    if (!v || v.GroupId == null) return;
    const g = String(v.GroupId);
    (t.secondaryByGroup[g] = t.secondaryByGroup[g] || []).push(v);
  });
  Object.keys(t.secondaryByGroup).forEach(function (g) {
    t.secondaryByGroup[g].sort(function (a, b) { return (a.Level || 0) - (b.Level || 0); });
  });
  // 派生：主旋律技能按 GroupId 分组（6 级）
  t.mainByGroup = {};
  Object.keys(t.mainSkills).forEach(function (k) {
    const v = t.mainSkills[k];
    if (!v || v.GroupId == null) return;
    const g = String(v.GroupId);
    (t.mainByGroup[g] = t.mainByGroup[g] || []).push(v);
  });
  Object.keys(t.mainByGroup).forEach(function (g) {
    t.mainByGroup[g].sort(function (a, b) { return (a.Level || 0) - (b.Level || 0); });
  });
  // 派生：PromoteGroup 按 GroupId → Phase → {noteId: count}
  t.promoteByGroup = {};
  Object.keys(t.promoteGroups).forEach(function (k) {
    const v = t.promoteGroups[k];
    if (!v || v.GroupId == null) return;
    const g = String(v.GroupId);
    let parsed = {};
    try { parsed = typeof v.SubNoteSkills === 'string' ? JSON.parse(v.SubNoteSkills) : (v.SubNoteSkills || {}); } catch (e) { parsed = {}; }
    const counts = {};
    Object.keys(parsed).forEach(function (nid) { counts[String(nid)] = Number(parsed[nid]) || 0; });
    const phase = Number(v.Phase) || 0;
    (t.promoteByGroup[g] = t.promoteByGroup[g] || {})[phase] = counts;
  });
  // 可选：disc.json（仅当 dataDir 下存在）
  const discFile = path.join(dir, 'disc.json');
  if (fs.existsSync(discFile)) { try { t.disc = readJson(discFile); } catch (e) { t.disc = null; } }
  _tableCache.set(dir, t);
  return t;
}

function getNoteDefs(dataDir) {
  return loadTables(dataDir).noteDefs.map(function (x) { return Object.assign({}, x); });
}

// ---------------------------------------------------------------------------
// 音符计算
// ---------------------------------------------------------------------------
/** 秘纹等级 → 音符阶段（0..8）。1-9→0，10-19→1，…，80-90→8。 */
function phaseForLevel(level) {
  const lv = Number(level);
  if (!isFinite(lv) || lv <= 0) return 0;
  return Math.max(0, Math.min(8, Math.floor(lv / 10)));
}

/** 音符数量 → 音符等级（1 个音符 = 1 级 = 15 分；上限 = Scores.length = 99）。 */
function levelFromNotes(count, tablesOrDef) {
  const c = Math.max(0, Math.floor(Number(count) || 0));
  let def = tablesOrDef;
  if (typeof def === 'string' || typeof def === 'number') def = loadTables().noteDefById[String(def)];
  if (!def || !Array.isArray(def.scores)) def = loadTables().noteDefs[0];
  if (!def.scores.length) return 0;
  if (def.linearScores) return Math.min(c, def.scores.length);
  const score = c * def.scorePerNote;
  let lvl = 0;
  for (let i = 0; i < def.scores.length; i++) { if (score >= def.scores[i]) lvl = i + 1; else break; }
  return lvl;
}

/** 把各种写法的音符计数归一化为 {'90011': n, ...}（保留未知键到 unknown）。 */
function normalizeNoteCounts(counts, tables) {
  const t = tables || loadTables();
  const out = {}; const unknown = {};
  if (!counts) return { counts: out, unknown: unknown };
  if (Array.isArray(counts)) { counts.forEach(function (c) { const r = normalizeNoteCounts(c, t); Object.keys(r.counts).forEach(function (k) { out[k] = (out[k] || 0) + r.counts[k]; }); Object.keys(r.unknown).forEach(function (k) { unknown[k] = (unknown[k] || 0) + r.unknown[k]; }); }); return { counts: out, unknown: unknown }; }
  if (counts.counts && typeof counts.counts === 'object') {
    const r = normalizeNoteCounts(counts.counts, t);
    if (!Object.keys(counts.counts).length && counts.byMelody) { const r2 = normalizeNoteCounts(counts.byMelody, t); return r2; }
    return r;
  }
  if (counts.byMelody && typeof counts.byMelody === 'object' && !Object.keys(counts).some(function (k) { return !isNaN(Number(k)); })) {
    // 仅 byMelody 的情况
    if (!Object.keys(counts).some(function (k) { return /^900\d\d$/.test(k); })) return normalizeNoteCounts(counts.byMelody, t);
  }
  Object.keys(counts).forEach(function (rawKey) {
    const v = Number(counts[rawKey]) || 0;
    const key = String(rawKey).trim();
    let d = t.noteDefById[key] || t.noteDefByKey[key] || t.noteDefByMelody[key] || t.noteDefByKey[key.replace(/^Melody of\s+/i, '')];
    if (!d) {
      const mm = key.match(/^Melody of\s+([A-Za-z]+)$/);
      if (mm) d = t.noteDefByKey[mm[1].toLowerCase()] || t.noteDefByKey[mm[1]] || t.noteDefByKey[NOTE_DEFS.filter(function (x) { return x.short === mm[1]; }).map(function (x) { return x.key; })[0]];
    }
    if (!d) {
      // 中文名
      const hit = t.noteDefs.filter(function (x) { return x.nameCN === key; })[0];
      if (hit) d = t.noteDefById[String(hit.noteId)];
    }
    if (d) out[String(d.noteId)] = (out[String(d.noteId)] || 0) + v;
    else unknown[rawKey] = (unknown[rawKey] || 0) + v;
  });
  return { counts: out, unknown: unknown };
}

/** 合并多个音符来源（计数对象 / discNoteCountsAtLevel 的返回值 / 数组）。返回 {'90011': n,...}。 */
function sumNoteCounts() {
  const t = loadTables();
  const out = {};
  for (let i = 0; i < arguments.length; i++) {
    const src = arguments[i];
    if (!src) continue;
    if (Array.isArray(src)) {
      src.forEach(function (s) { const r = normalizeNoteCounts(s, t); Object.keys(r.counts).forEach(function (k) { out[k] = (out[k] || 0) + r.counts[k]; }); });
    } else {
      const r = normalizeNoteCounts(src, t);
      Object.keys(r.counts).forEach(function (k) { out[k] = (out[k] || 0) + r.counts[k]; });
    }
  }
  return out;
}

/** 单个音符技能在某数量下的数值。 */
function describeNoteCount(noteIdOrKey, count, dataDirOrTables) {
  const t = (dataDirOrTables && dataDirOrTables.noteDefById) ? dataDirOrTables : loadTables(typeof dataDirOrTables === 'string' ? dataDirOrTables : undefined);
  const d = t.noteDefById[String(noteIdOrKey)] || t.noteDefByKey[String(noteIdOrKey)] || t.noteDefByMelody[String(noteIdOrKey)];
  if (!d) throw new Error('[dps-note-lib] 未知音符: ' + noteIdOrKey);
  const c = Math.max(0, Math.floor(Number(count) || 0));
  const level = levelFromNotes(c, d);
  const capped = c > d.maxLevel;
  const bonus = level * d.perNote;
  return {
    noteId: d.noteId, key: d.key, melody: d.melody, short: d.short, nameCN: d.nameCN,
    count: c, level: level, score: c * d.scorePerNote, capped: capped, maxLevel: d.maxLevel,
    stat: d.stat, element: d.element, perNote: d.perNote, perNoteRaw: d.perNoteRaw,
    bonus: +bonus.toFixed(10), bonusPct: +(bonus * 100).toFixed(6), brief: d.brief
  };
}

/**
 * 音符计数 → 全队音符加成（常驻，无触发条件）。
 * 返回的数值是小数：atkPct、hpPct、critRate、critDmg、normalDmg、skillDmg、ultDmg、elementDmg{water..dark}。
 */
function noteBonusesFromCounts(counts, dataDirOrTables) {
  const t = (dataDirOrTables && dataDirOrTables.noteDefById) ? dataDirOrTables : loadTables(typeof dataDirOrTables === 'string' ? dataDirOrTables : undefined);
  const norm = normalizeNoteCounts(counts, t);
  const out = {
    atkPct: 0, hpPct: 0, critRate: 0, critDmg: 0, normalDmg: 0, skillDmg: 0, ultDmg: 0,
    elementDmg: { water: 0, fire: 0, wind: 0, earth: 0, light: 0, dark: 0 },
    details: [], counts: norm.counts, levels: {}, unknown: norm.unknown
  };
  Object.keys(norm.counts).forEach(function (nid) {
    if (!norm.counts[nid]) return;
    const det = describeNoteCount(nid, norm.counts[nid], t);
    out.levels[nid] = det.level;
    if (!det.level) return;
    if (det.stat === 'elementDmg') out.elementDmg[det.element] = +(out.elementDmg[det.element] + det.bonus).toFixed(10);
    else out[det.stat] = +(out[det.stat] + det.bonus).toFixed(10);
    out.details.push(det);
  });
  out.totalElementDmg = +ELEMENTS.reduce(function (s, e) { return s + out.elementDmg[e]; }, 0).toFixed(10);
  return out;
}

// ---------------------------------------------------------------------------
// supportNote / PromoteGroup
// ---------------------------------------------------------------------------
function getSupportNoteArray(discRawEntry, discSkillsEntry) {
  if (discRawEntry && Array.isArray(discRawEntry.supportNote) && discRawEntry.supportNote.length) return discRawEntry.supportNote;
  if (discSkillsEntry && Array.isArray(discSkillsEntry.supportNote) && discSkillsEntry.supportNote.length) return discSkillsEntry.supportNote;
  return [];
}

/** 解析 supportNote 9 个阶段：{ phase, levelMin, levelMax, counts:{noteId:count}, byMelody:{...}, notes:[...], total } */
function noteCountsByPhase(discRawEntry, discSkillsEntry, dataDir) {
  const t = loadTables(dataDir);
  const arr = getSupportNoteArray(discRawEntry, discSkillsEntry);
  return arr.map(function (row, phase) {
    const norm = normalizeNoteCounts(row, t);
    const counts = norm.counts, byMelody = {};
    let total = 0;
    Object.keys(counts).forEach(function (nid) {
      byMelody[MELODY_BY_ID[nid] || nid] = counts[nid];
      total += counts[nid];
    });
    const notes = Object.keys(counts).map(function (nid) {
      const d = t.noteDefById[nid];
      return { noteId: Number(nid), key: d ? d.key : null, melody: d ? d.melody : null, nameCN: d ? d.nameCN : null, count: counts[nid], stat: d ? d.stat : null, element: d ? d.element : null, perNote: d ? d.perNote : null };
    });
    return {
      phase: phase,
      levelMin: phase === 0 ? 1 : phase * 10,
      levelMax: phase === 8 ? 90 : phase * 10 + 9,
      counts: counts, byMelody: byMelody, notes: notes, total: total,
      unknown: norm.unknown
    };
  });
}

/** 某秘纹在某等级时作为辅位提供的音符计数。 */
function discNoteCountsAtLevel(discRawEntry, level, discSkillsEntry, dataDir) {
  const phases = noteCountsByPhase(discRawEntry, discSkillsEntry, dataDir);
  const phase = Math.min(phaseForLevel(level), Math.max(0, phases.length - 1));
  const row = phases[phase] || { phase: phase, counts: {}, byMelody: {}, notes: [], total: 0 };
  return { phase: row.phase, level: Number(level), counts: Object.assign({}, row.counts), byMelody: Object.assign({}, row.byMelody), notes: row.notes || [], total: row.total || 0 };
}

/**
 * 汇总一组秘纹在某等级下提供的「初始音符」。
 * discs: [{ discRawEntry, discSkillsEntry?, level, slot }]，slot: 'main'(主位) | 'sub'(辅位，'support' 同义)。
 * opts: { includeMain:false, dataDir }
 * 游戏规则：只有辅位秘纹的音符计入音符等级；主位秘纹只影响掉落权重，默认跳过 slot==='main' 的条目（可用 includeMain 强制计入）。
 * 返回 { counts:{noteId:n}, phases:[phase...], byDisc:[...], skippedMain:[...] }
 */
function teamNoteCounts(discs, opts) {
  opts = opts || {};
  const t = loadTables(opts.dataDir);
  const out = { counts: {}, phases: [], byDisc: [], skippedMain: [] };
  (discs || []).forEach(function (d) {
    if (!d) return;
    const slot = d.slot || d.position || 'sub';
    const isMain = slot === 'main' || slot === '主位';
    const entry = { slot: slot, level: Number(d.level) || 1, phase: null, counts: {} };
    if (isMain && !opts.includeMain) { entry.skipped = 'main-slot'; out.skippedMain.push(entry); out.byDisc.push(entry); return; }
    const row = discNoteCountsAtLevel(d.discRawEntry, entry.level, d.discSkillsEntry, t);
    entry.phase = row.phase; entry.counts = row.counts;
    Object.keys(row.counts).forEach(function (k) { out.counts[k] = (out.counts[k] || 0) + row.counts[k]; });
    out.phases.push(row.phase); out.byDisc.push(entry);
  });
  return out;
}

/** 校验 disc.supportNote 与 PromoteGroup（GroupId = mainSkill.id）是否一致，返回差异列表。 */
function verifyPromoteGroup(discRawEntry, dataDirOrTables) {
  const t = (dataDirOrTables && dataDirOrTables.noteDefById) ? dataDirOrTables : loadTables(typeof dataDirOrTables === 'string' ? dataDirOrTables : undefined);
  const issues = [];
  if (!discRawEntry || !discRawEntry.mainSkill) return { groupId: null, ok: false, issues: ['discRawEntry 缺少 mainSkill'] };
  const gid = String(discRawEntry.mainSkill.id);
  const g = t.promoteByGroup[gid];
  if (!g) return { groupId: gid, ok: false, issues: ['PromoteGroup 中没有 GroupId=' + gid] };
  const phases = noteCountsByPhase(discRawEntry, null, t.dataDir);
  for (let p = 0; p < 9; p++) {
    const a = (phases[p] && phases[p].counts) || {};
    const b = g[p] || {};
    const keys = {};
    Object.keys(a).forEach(function (k) { keys[k] = 1; });
    Object.keys(b).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if ((a[k] || 0) !== (b[k] || 0)) issues.push('phase ' + p + ' 音符 ' + k + ': supportNote=' + (a[k] || 0) + ' PromoteGroup=' + (b[k] || 0));
    });
  }
  return { groupId: gid, ok: issues.length === 0, issues: issues };
}

// ---------------------------------------------------------------------------
// 协奏技能（副调 / h1 / h2）解析
// ---------------------------------------------------------------------------
const TRIGGER_RE = /时|后|如果|若|每层|累计|消灭|战斗开始|触发|附带|拥有|满层|首次|在场|基于|获得|对精英|普通目标|弱点|可叠加|施放|被命中|恢复|召唤|命中|结束|转化为|额外|该效果|每\{|每\d|每场|存在|成功|高于|至少|提升至|可叠加至/;

function detectTriggers(text) {
  const out = [];
  const s = String(text || '');
  const words = ['如果', '若', '每层', '累计', '消灭', '战斗开始', '触发', '附带', '拥有', '满层', '首次', '在场', '基于', '获得', '对精英及以上目标', '对普通目标', '弱点', '可叠加', '施放', '被命中', '恢复', '召唤', '命中', '结束', '转化为', '额外效果', '额外获得', '该效果', '每场', '存在', '成功', '高于', '至少', '提升至', '可叠加至'];
  words.forEach(function (w) { if (s.indexOf(w) >= 0) out.push(w); });
  if (/时/.test(s)) out.push('时');
  if (/后/.test(s) && out.indexOf('后') < 0) out.push('后');
  if (/每\{?\d/.test(s)) out.push('每N');
  if (/对[^，。]{0,20}目标/.test(s) && out.filter(function (x) { return /目标|弱点/.test(x); }).length === 0) out.push('对目标');
  return out;
}

// 占位符"后面紧跟"的数值：当作哪个属性
// 返回 spec 数组：[{stat, damageElement?, element?}]
function parseStatSuffix(core) {
  // core: 已去掉尾部动词（提升/提高/增加/降低/获得/额外提升…）
  let m;
  if (/攻击力$/.test(core)) return [{ stat: 'atkPct' }];
  if (/生命(?:值)?上限$/.test(core) || /生命上限$/.test(core)) return [{ stat: 'hpPct' }];
  if (/防御力$/.test(core)) return [{ stat: 'defFlat' }];
  if (/技能暴击伤害$/.test(core)) return [{ stat: 'skillCritDmg' }];
  if (/普攻暴击伤害$/.test(core)) return [{ stat: 'normalCritDmg' }];
  if (/绝招暴击伤害$/.test(core)) return [{ stat: 'ultCritDmg' }];
  if (/暴击伤害$/.test(core)) return [{ stat: 'critDmg' }];
  if (/技能暴击率$/.test(core)) return [{ stat: 'skillCritRate' }];
  if (/暴击率$/.test(core)) return [{ stat: 'critRate' }];
  if ((m = core.match(/(水|火|风|地|光|暗)系(技能|普攻|绝招)伤害$/))) {
    const elem = ELEMENT_CN2EN[m[1]];
    const type = m[2] === '技能' ? 'skillDmg' : (m[2] === '普攻' ? 'normalDmg' : 'ultDmg');
    return [{ stat: type, damageElement: elem }];
  }
  if ((m = core.match(/(水|火|风|地|光|暗)系伤害$/))) return [{ stat: 'elementDmg', element: ELEMENT_CN2EN[m[1]] }];
  if (/全元素伤害$/.test(core)) return [{ stat: 'elementDmg', element: 'all' }];
  if (/普攻和技能伤害$/.test(core) || /普攻伤害和技能伤害$/.test(core)) return [{ stat: 'normalDmg' }, { stat: 'skillDmg' }];
  if (/技能和绝招伤害$/.test(core) || /技能伤害和绝招伤害$/.test(core)) return [{ stat: 'skillDmg' }, { stat: 'ultDmg' }];
  if (/技能伤害和[^，。]{0,6}普攻伤害$/.test(core)) return [{ stat: 'skillDmg' }, { stat: 'normalDmg' }];
  if (/技能伤害$/.test(core)) return [{ stat: 'skillDmg' }];
  if (/普攻伤害$/.test(core)) return [{ stat: 'normalDmg' }];
  if (/绝招伤害$/.test(core)) return [{ stat: 'ultDmg' }];
  if (/仆从伤害$/.test(core)) return [{ stat: 'minionDmg' }];
  if (/印记伤害$/.test(core)) return [{ stat: 'markDmg' }];
  if (/造成的伤害$/.test(core) || /本次伤害$/.test(core) || /^伤害$/.test(core)) return [{ stat: 'allDmg' }];
  return null;
}

// 占位符"前面紧跟"的词尾：攻击力提升{1} / 技能伤害提升{1} / …
function parseAfterPlaceholder(after) {
  const a = String(after || '').replace(/^[，。；、\s]+/, '');
  let m;
  if ((m = a.match(/^(水|火|风|地|光|暗)系(技能|普攻|绝招)伤害/))) {
    const type = m[2] === '技能' ? 'skillDmg' : (m[2] === '普攻' ? 'normalDmg' : 'ultDmg');
    return [{ stat: type, damageElement: ELEMENT_CN2EN[m[1]] }];
  }
  if ((m = a.match(/^(水|火|风|地|光|暗)系伤害/))) return [{ stat: 'elementDmg', element: ELEMENT_CN2EN[m[1]] }];
  if (/^全元素伤害/.test(a)) return [{ stat: 'elementDmg', element: 'all' }];
  if (/^普攻和技能伤害|^普攻伤害和技能伤害/.test(a)) return [{ stat: 'normalDmg' }, { stat: 'skillDmg' }];
  if (/^技能和绝招伤害/.test(a)) return [{ stat: 'skillDmg' }, { stat: 'ultDmg' }];
  if (/^技能暴击伤害/.test(a)) return [{ stat: 'skillCritDmg' }];
  if (/^普攻暴击伤害/.test(a)) return [{ stat: 'normalCritDmg' }];
  if (/^绝招暴击伤害/.test(a)) return [{ stat: 'ultCritDmg' }];
  if (/^暴击伤害/.test(a)) return [{ stat: 'critDmg' }];
  if (/^暴击率/.test(a)) return [{ stat: 'critRate' }];
  if (/^攻击力/.test(a)) return [{ stat: 'atkPct' }];
  if (/^生命(?:值)?上限/.test(a)) return [{ stat: 'hpPct' }];
  if (/^防御力/.test(a)) return [{ stat: 'defFlat' }];
  if (/^技能伤害/.test(a)) return [{ stat: 'skillDmg' }];
  if (/^普攻伤害/.test(a)) return [{ stat: 'normalDmg' }];
  if (/^绝招伤害/.test(a)) return [{ stat: 'ultDmg' }];
  if (/^仆从伤害/.test(a)) return [{ stat: 'minionDmg' }];
  if (/^印记伤害/.test(a)) return [{ stat: 'markDmg' }];
  if (/^防御力/.test(a)) return [{ stat: 'defFlat' }];
  return null;
}

/**
 * 判断某个 {n} 占位符的用途。
 * 返回 { kind: 'effect'|'duration'|'stacks'|'count'|'interval'|'energy'|'defFlat'|'inherit'|'unknown', effects?, note? }
 */
function classifyPlaceholder(clauseText, matchIndex, matchLen, inheritedSpecs) {
  const before = clauseText.slice(0, matchIndex);
  const after = clauseText.slice(matchIndex + matchLen);
  const a = after.replace(/^[，。；、\s]+/, '');
  const b = before.replace(/[，。；、\s]+$/, '');
  // 先判断纯计数/时长
  if (/^秒/.test(a) && /每[^，。；]*$/.test(b)) return { kind: 'interval' };
  if (/^秒/.test(a)) return { kind: 'duration' };
  if (/^层/.test(a)) return { kind: 'stacks' };
  if (/^个/.test(a)) return { kind: 'count' };
  if (/^次/.test(a)) return { kind: 'count' };
  if (/^点防御力/.test(a)) return { kind: 'defFlat' };
  if (/^的能量/.test(a)) return { kind: 'energy' };
  if (/^点/.test(a) && /能量/.test(b)) return { kind: 'energy' };
  if (/^点/.test(a) && /防御力/.test(b)) return { kind: 'defFlat' };
  if (/^点/.test(a)) return { kind: 'count' };
  if (/(?:高于|低于|达到|超过)$/.test(b)) return { kind: 'threshold' };
  if (/层数\*$/.test(b)) return { kind: 'effect', effects: [{ stat: 'skillDmg' }], perStack: true };
  // 后面直接跟属性名词："提升{1}攻击力" / "提升{1}技能伤害"
  const afterSpecs = parseAfterPlaceholder(a);
  if (afterSpecs) return { kind: 'effect', effects: afterSpecs };
  // 前面是属性名词："攻击力提升{1}" / "技能伤害提升{1}"
  // 受击/易伤：该目标受到光系伤害提升{n}
  if (/受到/.test(b) && !/伤害降低/.test(b)) {
    const pos = b.lastIndexOf('受到');
    const seg = b.slice(pos);
    if (/技能伤害/.test(seg)) return { kind: 'effect', effects: [{ stat: 'vuln', damageType: 'skillDmg' }], vuln: true };
    if (/普攻伤害/.test(seg)) return { kind: 'effect', effects: [{ stat: 'vuln', damageType: 'normalDmg' }], vuln: true };
    if (/绝招伤害/.test(seg)) return { kind: 'effect', effects: [{ stat: 'vuln', damageType: 'ultDmg' }], vuln: true };
    const me = seg.match(/(水|火|风|地|光|暗)系/);
    if (me) return { kind: 'effect', effects: [{ stat: 'vuln', element: ELEMENT_CN2EN[me[1]] }], vuln: true };
    return { kind: 'effect', effects: [{ stat: 'vuln' }], vuln: true };
  }
  if (/受到伤害降低$/.test(b)) return { kind: 'effect', effects: [{ stat: 'dmgReduction' }] };
  // 继承前句（该效果额外提升{n} / 混合子句的"额外提升{n}"）
  if (/该效果[^，。；]*?(?:额外)?提升$/.test(b) || /效果额外提升$/.test(b) || (/额外提升$/.test(b) && inheritedSpecs && inheritedSpecs.length)) {
    if (inheritedSpecs && inheritedSpecs.length) return { kind: 'effect', effects: inheritedSpecs, inherits: true };
    return { kind: 'inherit' };
  }
  if (/攻击力每层额外提升$/.test(b)) return { kind: 'effect', effects: [{ stat: 'atkPct' }] };
  let tail = b;
  // 去掉尾部动词
  const stripped = tail.replace(/(?:额外)?(?:提升|提高|增加|降低|获得)$/, '');
  if (stripped !== tail) tail = stripped.replace(/每层额外$/, '');
  const specs = parseStatSuffix(tail);
  if (specs) {
    // "本次伤害提升" / "本次技能伤害提升" / "本次风系伤害提升"
    if (/本次/.test(tail) && specs.length === 1 && specs[0].stat === 'allDmg') return { kind: 'effect', effects: specs };
    return { kind: 'effect', effects: specs };
  }
  return { kind: 'unknown' };
}

function parseScopeFromText(scopeText, fullText, specs) {
  const scope = { team: false, self: false, enemy: false, minion: false, positions: [], classes: [], elements: [], affiliations: [], anyOf: null };
  const hasEnemy = /该目标|目标受到|使目标|敌人|使敌方/.test(scopeText) || (specs || []).some(function (s) { return s.stat === 'vuln'; });
  if (hasEnemy) scope.enemy = true;
  // "火系角色和花令旅团成员" 是并集
  if (/(火|水|风|地|光|暗)?系?角色和花令旅团成员?/.test(scopeText) && /花令旅团/.test(scopeText) && /(水|火|风|地|光|暗)系角色/.test(scopeText)) {
    const me = scopeText.match(/(水|火|风|地|光|暗)系角色/);
    scope.anyOf = [{ element: ELEMENT_CN2EN[me[1]] }, { affiliation: '花令旅团' }];
    scope.team = true;
  } else {
    if (/花令旅团/.test(scopeText)) scope.affiliations.push('花令旅团');
  }
  if (/全队|队伍中|队伍内|己方|我方/.test(scopeText)) scope.team = true;
  if (/自身|该角色|其在场/.test(scopeText)) scope.self = true;
  if (/主控角色|主控/.test(scopeText)) scope.positions.push('main');
  if (/援护角色|援护/.test(scopeText)) scope.positions.push('support');
  if (/先锋角色|先锋/.test(scopeText)) scope.classes.push('vanguard');
  if (/均衡角色|均衡/.test(scopeText)) scope.classes.push('balanced');
  if (/辅助角色|辅助/.test(scopeText)) scope.classes.push('support');
  if (scope.positions.length === 0 && scope.classes.length === 0 && scope.self && /该角色/.test(scopeText)) {
    // "任意风系角色施放技能时，该角色技能伤害提升" —— 元素在条件半句里
    const me = fullText.match(/(水|火|风|地|光|暗)系/);
    if (me) scope.elements.push(ELEMENT_CN2EN[me[1]]);
  }
  let m; const re = /(水|火|风|地|光|暗)系/g;
  while ((m = re.exec(scopeText))) { const e = ELEMENT_CN2EN[m[1]]; if (scope.elements.indexOf(e) < 0) scope.elements.push(e); }
  if (/全元素/.test(scopeText)) scope.elements.push('all');
  if ((specs || []).some(function (s) { return s.stat === 'minionDmg'; })) scope.minion = true;
  if (/及其仆从|和仆从/.test(scopeText)) scope.minion = true;
  if (!scope.team && !scope.self && !scope.enemy && !scope.positions.length && !scope.classes.length && !scope.elements.length && !scope.affiliations.length && !scope.anyOf) scope.team = true;
  return scope;
}

function extractScopeText(clauseText, placeholderIndex, specs) {
  // 取占位符所在属性短语之前、最后一个逗号/冒号/分号之后的片段作为"受益对象"文本
  let head = clauseText.slice(0, placeholderIndex);
  const cut = Math.max(head.lastIndexOf('，'), head.lastIndexOf('：'), head.lastIndexOf('；'));
  if (cut >= 0) head = head.slice(cut + 1);
  // 截到属性短语为止：去掉尾部的 "提升/额外提升/…" 与属性名词之前的修饰已经包含在 head 中，无妨
  return head;
}

function findStatPhraseStart(head) {
  // head 以 "……攻击力提升" / "……技能伤害提升" 结尾，返回属性短语起点（粗略：从最后出现的属性关键词向前找修饰词边界）
  // 这里只需要 placeholderIndex 前的整段 scope：利用最后一个逗号切分即可，无需精确起点。
  return 0;
}

/**
 * 把一段协奏技能 descCN 解析为 clauses。
 * paramsLevels: [level][paramIndex] 字符串二维数组（5 级）
 */
function parseSecondaryClauses(descText, paramsLevels, maxLevel) {
  const rawClauses = String(descText || '').split(/[\u000b\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  const clauses = [];
  const L = Math.max(1, maxLevel || (paramsLevels ? paramsLevels.length : 1));

  function valueList(paramIdx, isPct) {
    const vals = [], raws = [];
    for (let lv = 0; lv < L; lv++) {
      const row = (paramsLevels && paramsLevels[lv]) || [];
      const raw = row[paramIdx] != null ? String(row[paramIdx]) : '';
      raws.push(raw);
      vals.push(tokenToNumber(raw));
    }
    return { values: vals, valuesRaw: raws };
  }

  function processClause(rawClause, opts) {
    opts = opts || {};
    const text = cleanCn(rawClause).replace(/\s+/g, ' ').trim();
    const triggers = detectTriggers(text);
    const conditional = opts.forceConditional ? true : triggers.length > 0;
    // 找到所有 {n}
    const re = /\{(\d+)\}/g; let m; const placeholders = [];
    while ((m = re.exec(text))) placeholders.push({ n: Number(m[1]), index: m.index, len: m[0].length });
    let inheritedSpecs = opts.inheritedSpecs || null;
    const effects = []; const meta = { durationParam: null, stacksParam: null, stacksFixed: null, intervalParam: null, countParams: [] };
    let scopeTextForClause = text;
    placeholders.forEach(function (ph) {
      const res = classifyPlaceholder(text, ph.index, ph.len, inheritedSpecs);
      if (res.kind === 'duration') { meta.durationParam = ph.n; return; }
      if (res.kind === 'stacks') { meta.stacksParam = ph.n; return; }
      if (res.kind === 'interval') { meta.intervalParam = ph.n; return; }
      if (res.kind === 'count') { meta.countParams.push(ph.n); return; }
      if (res.kind === 'threshold') { meta.thresholdParam = ph.n; return; }
      if (res.kind === 'energy' || res.kind === 'defFlat') {
        if (res.kind === 'defFlat') {
          const vl = valueList(ph.n - 1, false);
          effects.push({ stat: 'defFlat', unit: 'flat', valueParam: ph.n, values: vl.values, valuesRaw: vl.valuesRaw, clauseConditional: conditional, scope: null });
        }
        return;
      }
      if (res.kind === 'inherit') return;
      if (res.kind === 'effect') {
        const vl = valueList(ph.n - 1);
        if (res.perStack) meta.perStack = true;
        if (!vl.valuesRaw[0] && vl.valuesRaw.every(function (x) { return !x; })) return;
        const specs = res.effects;
        // 受益对象 scope：取该占位符之前最后一段
        const head = text.slice(0, ph.index);
        let cut = Math.max(head.lastIndexOf('，'), head.lastIndexOf('：'), head.lastIndexOf('；'));
        let scopeText = cut >= 0 ? head.slice(cut + 1) : head;
        // 去掉条件前半句残留（若还有"时"）
        scopeText = scopeText.replace(/^.*?时/, '');
        const scope = parseScopeFromText(scopeText, text, specs);
        if (opts.forceEnemy || (res.inherits && /对[^，。；]{0,24}目标/.test(text))) scope.enemy = true;
        specs.forEach(function (sp) {
          effects.push({
            stat: sp.stat,
            element: sp.element || null,
            damageElement: sp.damageElement || null,
            damageType: sp.damageType || null,
            valueParam: ph.n,
            values: vl.values.slice(), valuesRaw: vl.valuesRaw.slice(),
            inherits: !!res.inherits, vuln: !!res.vuln,
            clauseConditional: conditional, scope: scope
          });
        });
        if (specs.length && !inheritedSpecs) inheritedSpecs = specs;
      }
    });
    return { raw: rawClause, text: text, conditional: conditional, triggers: triggers, effects: effects, meta: meta };
  }

  let prevSpecs = null;   // 同一条协奏技能内，上一子句的效果（给"该效果额外提升"继承用）
  function ownSpecs(clause) {
    const first = clause.effects.filter(function (e) { return e.stat && !e.vuln && !e.inherits; })[0];
    if (!first) return null;
    return [{ stat: first.stat, element: first.element, damageElement: first.damageElement }];
  }
  rawClauses.forEach(function (rawClause) {
    const plain = cleanCn(rawClause);
    // 特例：无条件前半句 + 条件后半句（"队伍中火系角色技能伤害提升{1}，对附带「燃烧」的目标额外提升{2}。"）
    const mix = plain.match(/^(.+?)，(对附带[^，]*?的目标额外提升\{\d+\}。?)$/);
    if (mix && detectTriggers(mix[1]).length === 0 && detectTriggers(mix[2]).length > 0) {
      const first = processClause(mix[1], { forceConditional: false, inheritedSpecs: prevSpecs });
      const inherited = first.effects.filter(function (e) { return e.stat && e.stat !== 'vuln' && !e.inherits; }).map(function (e) { return { stat: e.stat, element: e.element, damageElement: e.damageElement }; });
      const second = processClause(mix[2], { forceConditional: true, inheritedSpecs: inherited.length ? inherited : prevSpecs, forceEnemy: true });
      first.mixed = true; second.mixed = true; second.inheritedFrom = first.text;
      clauses.push(first); clauses.push(second);
      const sp = ownSpecs(first) || prevSpecs; if (sp) prevSpecs = sp;
      return;
    }
    const c = processClause(rawClause, { inheritedSpecs: prevSpecs });
    const sp = ownSpecs(c); if (sp) prevSpecs = sp;
    clauses.push(c);
  });

  // 标注 static：非条件子句且有数值效果
  clauses.forEach(function (c, i) {
    c.index = i;
    c.static = !c.conditional && c.effects.some(function (e) { return e.stat && !e.vuln; });
    c.defensive = c.effects.length > 0 && c.effects.every(function (e) { return e.stat === 'dmgReduction' || e.stat === 'defFlat'; });
  });
  return clauses;
}

function totalsFromEffects(effects, levelIdx) {
  const t = { atkPct: 0, hpPct: 0, critRate: 0, critDmg: 0, normalDmg: 0, skillDmg: 0, ultDmg: 0, minionDmg: 0, markDmg: 0, allDmg: 0, skillCritRate: 0, skillCritDmg: 0, normalCritDmg: 0, ultCritDmg: 0, dmgReduction: 0, defFlat: 0, elementDmg: { water: 0, fire: 0, wind: 0, earth: 0, light: 0, dark: 0 } };
  (effects || []).forEach(function (e) {
    if (!e || !e.stat) return;
    if (e.scope && e.scope.enemy) return;
    const v = Number(e.values && e.values[levelIdx]);
    if (!isFinite(v)) return;
    if (e.stat === 'elementDmg') {
      if (e.element === 'all') { ELEMENTS.forEach(function (el) { t.elementDmg[el] += v; }); }
      else if (e.element && t.elementDmg[e.element] != null) t.elementDmg[e.element] += v;
      return;
    }
    if (t[e.stat] != null) t[e.stat] += v;
  });
  // 清理浮点尾巴
  Object.keys(t).forEach(function (k) { if (typeof t[k] === 'number') t[k] = +t[k].toFixed(10); });
  Object.keys(t.elementDmg).forEach(function (k) { t.elementDmg[k] = +t.elementDmg[k].toFixed(10); });
  return t;
}

// 计入 hasStaticBonus 的"伤害相关"常驻属性（防御向的 dmgReduction/defFlat 不计入）
const DAMAGE_STAT_KEYS = ['atkPct', 'hpPct', 'critRate', 'critDmg', 'normalDmg', 'skillDmg', 'ultDmg', 'minionDmg', 'markDmg', 'allDmg', 'skillCritRate', 'skillCritDmg', 'normalCritDmg', 'ultCritDmg'];

function noteIdToName(noteId, tables) {
  const d = tables.noteDefById[String(noteId)];
  return d ? d.nameCN : String(noteId);
}

/**
 * 解析一个 secondarySkill（disc.json 的 secondarySkill1/2；也可传 disc-skills.json 的 h1/h2 作为唯一来源）。
 * @param rawSec  disc.json 的 secondarySkill1 / secondarySkill2
 * @param discSkillsSec  可选：disc-skills.json 的 h1 / h2（用于补齐 params / desc）
 * @param dataDirOrTables 可选：dataDir 或 loadTables() 的返回值
 * @param opts { key: 'h1'|'h2' }
 */
function describeSecondarySkill(rawSec, discSkillsSec, dataDirOrTables, opts) {
  opts = opts || {};
  if (!rawSec && !discSkillsSec) return null;
  const t = (dataDirOrTables && dataDirOrTables.noteDefById) ? dataDirOrTables : loadTables(typeof dataDirOrTables === 'string' ? dataDirOrTables : undefined);
  const raw = rawSec || {};
  const ds = discSkillsSec || {};
  const warnings = [];
  const id = raw.id != null ? raw.id : null;
  const groupId = id != null ? String(id) : null;
  const tableEntries = groupId ? (t.secondaryByGroup[groupId] || []) : [];
  // params：优先 disc.json 的 "/" 字符串
  let paramsLevels = null;
  if (raw.params != null) paramsLevels = parseParamsToLevels(raw.params);
  else if (ds.params != null) paramsLevels = parseParamsToLevels(ds.params);
  if (!paramsLevels || !paramsLevels.length) paramsLevels = [[]];
  const maxLevel = tableEntries.length || paramsLevels.length || 1;
  // 若 paramsLevels 数量少于 tableEntries，用表里的 ParamN 补齐
  while (paramsLevels.length < maxLevel) paramsLevels.push([]);
  for (let lv = 0; lv < maxLevel; lv++) {
    const e = tableEntries[lv];
    if (!e) continue;
    if (!paramsLevels[lv] || !paramsLevels[lv].length) {
      const row = [];
      for (let n = 1; e['Param' + n] != null; n++) row.push(String(e['Param' + n]));
      paramsLevels[lv] = row;
    } else {
      // 与表校验
      for (let n = 1; e['Param' + n] != null; n++) {
        const a = paramsLevels[lv][n - 1];
        const b = String(e['Param' + n]);
        if (a != null && sanitizeToken(a) !== sanitizeToken(b)) warnings.push('L' + (lv + 1) + ' Param' + n + ' disc=' + a + ' table=' + b);
      }
      if (e.Param1 != null && paramsLevels[lv][0] != null && sanitizeToken(e.Param1) !== sanitizeToken(paramsLevels[lv][0])) warnings.push('L' + (lv + 1) + ' Param1 不一致');
    }
  }
  // requirements：优先 raw.requirements（Melody 名），否则由表里的 NeedSubNoteSkills（音符 id）反推
  let reqByMelody = Array.isArray(raw.requirements) && raw.requirements.length ? raw.requirements.slice() : null;
  let reqByNote = [];
  if (reqByMelody) {
    reqByNote = reqByMelody.map(function (r) {
      const norm = normalizeNoteCounts(r, t).counts;
      return norm;
    });
  } else {
    reqByNote = tableEntries.map(function (e) {
      let parsed = {};
      try { parsed = typeof e.NeedSubNoteSkills === 'string' ? JSON.parse(e.NeedSubNoteSkills) : (e.NeedSubNoteSkills || {}); } catch (err) { parsed = {}; }
      const o = {};
      Object.keys(parsed).forEach(function (k) { o[String(k)] = Number(parsed[k]) || 0; });
      return o;
    });
    reqByMelody = reqByNote.map(function (r) {
      const o = {};
      Object.keys(r).forEach(function (k) { o[MELODY_BY_ID[k] || k] = r[k]; });
      return o;
    });
  }
  // 校验表 entries 与 raw
  tableEntries.forEach(function (e, i) {
    let need = {};
    try { need = typeof e.NeedSubNoteSkills === 'string' ? JSON.parse(e.NeedSubNoteSkills) : (e.NeedSubNoteSkills || {}); } catch (err) { need = {}; }
    const a = reqByNote[i] || {};
    const keys = {};
    Object.keys(need).forEach(function (k) { keys[k] = 1; });
    Object.keys(a).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if ((Number(need[k]) || 0) !== (Number(a[k]) || 0)) warnings.push('L' + (i + 1) + ' 需求音符 ' + k + ' 不一致: disc=' + (a[k] || 0) + ' table=' + (need[k] || 0));
    });
  });
  // 每级信息
  const levels = [];
  for (let lv = 0; lv < maxLevel; lv++) {
    const e = tableEntries[lv] || {};
    const params = {};
    const rawRow = paramsLevels[lv] || [];
    rawRow.forEach(function (tok, i) { if (tok !== '') params[String(i + 1)] = tok; });
    const reqNote = reqByNote[lv] || {};
    const reqText = Object.keys(reqNote).map(function (nid) { return noteIdToName(nid, t) + '≥Lv.' + reqNote[nid]; }).join('、');
    levels.push({
      level: lv + 1,
      params: params,
      paramsRaw: rawRow.slice(),
      values: rawRow.map(function (tok) { return tokenToNumber(tok); }),
      requirements: reqNote,
      requirementsByMelody: reqByMelody[lv] || {},
      requirementText: reqText,
      score: e.Score != null ? Number(e.Score) : null,
      effectIds: Array.isArray(e.EffectId) ? e.EffectId.slice() : []
    });
  }
  const descRaw = raw.descCN || ds.desc || raw.desc || '';
  const clauses = parseSecondaryClauses(descRaw, paramsLevels, maxLevel);
  const staticEffects = [];
  clauses.forEach(function (c) { if (c.static) c.effects.forEach(function (e) { if (e.stat && !e.vuln) staticEffects.push(e); }); });
  const staticTotalsByLevel = [];
  for (let lv = 0; lv < maxLevel; lv++) staticTotalsByLevel.push(totalsFromEffects(staticEffects, lv));
  const conditionalClauses = clauses.filter(function (c) { return c.conditional; });
  const unconditionalClauses = clauses.filter(function (c) { return !c.conditional; });
  return {
    id: id, groupId: groupId, key: opts.key || null,
    name: raw.name || ds.name || '', nameCN: raw.nameCN || ds.nameCN || ds.name || raw.name || '',
    icon: raw.icon || ds.icon || null,
    descRaw: descRaw, desc: stripCnMarkup(descRaw),
    maxLevel: maxLevel,
    levels: levels,
    paramsLevels: paramsLevels,
    clauses: clauses,
    unconditionalClauses: unconditionalClauses,
    conditionalClauses: conditionalClauses,
    unconditionalEffects: staticEffects,
    staticTotalsByLevel: staticTotalsByLevel,
    hasStaticBonus: staticEffects.length > 0 && staticTotalsByLevel.some(function (x) { return DAMAGE_STAT_KEYS.some(function (k) { return x[k] > 0; }) || ELEMENTS.some(function (el) { return x.elementDmg[el] > 0; }); }),
    warnings: warnings
  };
}

function sanitizeToken(tok) {
  return String(tok == null ? '' : tok).trim().replace(/%+$/, '%');
}

/** 给定音符计数，求某协奏技能可达到的最高等级（0 = 未激活；最多 maxLevel）。 */
function secondaryLevelForCounts(describedSec, counts) {
  if (!describedSec) return { level: 0, active: false, next: null };
  const norm = normalizeNoteCounts(counts).counts;
  let level = 0;
  for (let i = 0; i < describedSec.levels.length; i++) {
    const req = describedSec.levels[i].requirements || {};
    const ok = Object.keys(req).every(function (nid) { return (norm[nid] || 0) >= req[nid]; });
    if (ok) level = describedSec.levels[i].level; else break;
  }
  const nextRow = describedSec.levels[level] || null;
  return {
    level: level, active: level > 0,
    next: nextRow ? { level: nextRow.level, requirements: nextRow.requirements, requirementText: nextRow.requirementText } : null
  };
}

// ---------------------------------------------------------------------------
// 作用域匹配 & 应用常驻加成
// ---------------------------------------------------------------------------
function matchCond(cond, profile) {
  if (!cond) return true;
  if (cond.element && profile.element !== cond.element) return false;
  if (cond.affiliation && profile.affiliation !== cond.affiliation) return false;
  if (cond.position && profile.position !== cond.position) return false;
  if (cond.cls && profile.cls !== cond.cls) return false;
  return true;
}

/**
 * 判断 scope 是否覆盖给定角色档案。
 * profile: { element:'fire'|..., position:'main'|'support', cls:'vanguard'|'balanced'|'support', affiliation:'花令旅团'|null, self:boolean }
 */
function matchesScope(scope, profile) {
  if (!scope) return true;
  profile = profile || {};
  if (scope.enemy) return false;
  if (scope.anyOf) return scope.anyOf.some(function (c) { return matchCond(c, profile); });
  if (scope.self && !profile.self) return false;
  if (scope.positions.length && scope.positions.indexOf(profile.position) < 0) return false;
  if (scope.classes.length && scope.classes.indexOf(profile.cls) < 0) return false;
  if (scope.affiliations.length && scope.affiliations.indexOf(profile.affiliation) < 0) return false;
  if (scope.elements.length && scope.elements.indexOf('all') < 0 && scope.elements.indexOf(profile.element) < 0) return false;
  return true;
}

function collectSecondaryNodes(node, out) {
  if (!node) return;
  if (Array.isArray(node)) { node.forEach(function (n) { collectSecondaryNodes(n, out); }); return; }
  if (node.unconditionalEffects) { out.push(node); return; }
  if (node.secondary) { collectSecondaryNodes(node.secondary.h1, out); collectSecondaryNodes(node.secondary.h2, out); return; }
  if (node.h1 || node.h2) { collectSecondaryNodes(node.h1, out); collectSecondaryNodes(node.h2, out); return; }
  if (node.secondarySkill1 || node.secondarySkill2) { collectSecondaryNodes(node.secondarySkill1, out); collectSecondaryNodes(node.secondarySkill2, out); return; }
}

/**
 * 把协奏技能的「无条件/常驻」加成累加进 dps.js 口径的 acc。
 * @param acc   目标对象（如 {atkPct:0, critRate:0, critDmg:0, normalDmg:0, skillDmg:0, ultDmg:0, elementDmg:{...}}）
 * @param node  已解析的 secondary / [h1,h2] / patternExtras
 * @param opts  { level: 1..5（默认 1）, profile: 角色档案, includeMinion:false }
 * @returns acc
 */
function applyStaticBonuses(acc, node, opts) {
  opts = opts || {};
  acc = acc || {};
  const level = Math.max(1, Number(opts.level) || 1);
  const profile = opts.profile || {};
  const nodes = [];
  collectSecondaryNodes(node, nodes);
  nodes.forEach(function (sec) {
    (sec.unconditionalEffects || []).forEach(function (e) {
      if (!e || !e.stat) return;
      if (!matchesScope(e.scope, profile)) return;
      if (e.damageElement && e.damageElement !== 'all' && profile.element && profile.element !== e.damageElement) return;
      const v = Number(e.values && e.values[level - 1]);
      if (!isFinite(v) || v === 0) return;
      switch (e.stat) {
        case 'atkPct': acc.atkPct = (acc.atkPct || 0) + v; break;
        case 'hpPct': acc.hpPct = (acc.hpPct || 0) + v; break;
        case 'critRate': acc.critRate = (acc.critRate || 0) + v; break;
        case 'critDmg': acc.critDmg = (acc.critDmg || 0) + v; break;
        case 'normalDmg': acc.normal = (acc.normal || 0) + v; break;
        case 'skillDmg': acc.skill = (acc.skill || 0) + v; break;
        case 'ultDmg': acc.ult = (acc.ult || 0) + v; break;
        case 'skillCritRate': acc.skillCritRate = (acc.skillCritRate || 0) + v; break;
        case 'skillCritDmg': acc.skillCritDmg = (acc.skillCritDmg || 0) + v; break;
        case 'normalCritDmg': acc.normalCritDmg = (acc.normalCritDmg || 0) + v; break;
        case 'ultCritDmg': acc.ultCritDmg = (acc.ultCritDmg || 0) + v; break;
        case 'minionDmg': if (opts.includeMinion) acc.minion = (acc.minion || 0) + v; break;
        case 'markDmg': acc.mark = (acc.mark || 0) + v; break;
        case 'allDmg': acc.allDmg = (acc.allDmg || 0) + v; break;
        case 'elementDmg': {
          acc.elementDmg = acc.elementDmg || { water: 0, fire: 0, wind: 0, earth: 0, light: 0, dark: 0 };
          if (e.element === 'all') { ELEMENTS.forEach(function (el) { acc.elementDmg[el] = (acc.elementDmg[el] || 0) + v; }); }
          else if (e.element) acc.elementDmg[e.element] = (acc.elementDmg[e.element] || 0) + v;
          break;
        }
        case 'dmgReduction': acc.dmgReduction = (acc.dmgReduction || 0) + v; break;
        default: acc.other = (acc.other || 0) + v; break;
      }
    });
  });
  return acc;
}

// ---------------------------------------------------------------------------
// 主旋律技能（轻量；6 级）
// ---------------------------------------------------------------------------
function describeMainSkill(rawMain, discSkillsEntry, dataDirOrTables) {
  if (!rawMain) return null;
  const t = (dataDirOrTables && dataDirOrTables.noteDefById) ? dataDirOrTables : loadTables(typeof dataDirOrTables === 'string' ? dataDirOrTables : undefined);
  const ms = discSkillsEntry && discSkillsEntry.main ? discSkillsEntry.main : {};
  let paramsLevels = null;
  if (rawMain.params != null) paramsLevels = parseParamsToLevels(rawMain.params);
  else if (ms.params != null) paramsLevels = parseParamsToLevels(ms.params);
  if (!paramsLevels || !paramsLevels.length) paramsLevels = [[]];
  const entries = (t.mainByGroup[String(rawMain.id)] || []);
  const maxLevel = entries.length || paramsLevels.length;
  const levels = [];
  for (let lv = 0; lv < maxLevel; lv++) {
    const e = entries[lv] || {};
    const row = paramsLevels[lv] || [];
    const params = {};
    row.forEach(function (tok, i) { if (tok !== '') params[String(i + 1)] = tok; });
    levels.push({ level: lv + 1, params: params, paramsRaw: row.slice(), effectIds: Array.isArray(e.EffectId) ? e.EffectId.slice() : [], desc: t.mainLang[e.Desc] ? stripCnMarkup(t.mainLang[e.Desc]) : '' });
  }
  return {
    id: rawMain.id, name: rawMain.name || '', nameCN: rawMain.nameCN || ms.name || rawMain.name || '',
    descRaw: rawMain.descCN || ms.desc || rawMain.desc || '',
    desc: stripCnMarkup(rawMain.descCN || ms.desc || rawMain.desc || ''),
    paramsLevels: paramsLevels, levels: levels, maxLevel: maxLevel,
    effectType: Array.isArray(rawMain.effectType) ? rawMain.effectType.slice() : []
  };
}

// ---------------------------------------------------------------------------
// 总入口
// ---------------------------------------------------------------------------
function buildSupportSummary(raw, ds, t) {
  const phases = noteCountsByPhase(raw, ds, t.dataDir);
  const usedNoteIds = {};
  phases.forEach(function (p) { Object.keys(p.counts).forEach(function (k) { usedNoteIds[k] = 1; }); });
  const noteDefs = Object.keys(usedNoteIds).sort(function (a, b) { return Number(a) - Number(b); }).map(function (nid) {
    const d = t.noteDefById[nid];
    return { noteId: d.noteId, key: d.key, short: d.short, melody: d.melody, nameCN: d.nameCN, stat: d.stat, element: d.element, perNote: d.perNote, perNoteRaw: d.perNoteRaw, perNotePct: d.perNotePct, maxLevel: d.maxLevel, scorePerNote: d.scorePerNote };
  });
  return {
    phaseCount: phases.length,
    phases: phases,
    noteDefs: noteDefs,
    // 常用：满阶段（阶段 8 = 80~90 级）的音符计数
    maxPhaseCounts: phases.length ? phases[phases.length - 1].counts : {}
  };
}

/**
 * 综合入口：秘纹原始条目 + 网站整理条目 → 可直接用于 DPS 计算的结构。
 * 参数顺序同题设：describePatternNotes(discRawEntry, discSkillsEntry, dataDir)
 *   discRawEntry     tools/ss-data/disc.json 的一个条目（id=213001…）；也接受 disc id 字符串（自动从 dataDir/disc.json 取）
 *   discSkillsEntry  assets/data/disc-skills.json 的一个条目（p001…）；也可省略/传 null
 *   dataDir          ss-data 目录（缺省 tools/ss-data）
 */
function extractPatternExtras(discRawEntry, discSkillsEntry, dataDir) {
  const t = loadTables(dataDir);
  let raw = discRawEntry;
  if (typeof raw === 'string' || typeof raw === 'number') {
    if (!t.disc) throw new Error('[dps-note-lib] dataDir 下没有 disc.json，无法按键取秘纹: ' + raw);
    raw = t.disc[String(raw)];
  }
  if (!raw) throw new Error('[dps-note-lib] discRawEntry 为空');
  let ds = discSkillsEntry || null;
  if (ds && typeof ds === 'string') {
    // 允许传 p001 这样的站内 id（需要 dataDir/../../assets/data/disc-skills.json 或 cwd 下）
    const cand = path.join(process.cwd(), 'assets', 'data', 'disc-skills.json');
    if (fs.existsSync(cand)) { const all = readJson(cand); ds = all[ds] || null; } else ds = null;
  }
  const warnings = [];
  const phases = noteCountsByPhase(raw, ds, dataDir);
  const rawSn = raw.supportNote || [];
  const dsSn = ds && ds.supportNote;
  if (Array.isArray(dsSn) && Array.isArray(rawSn) && JSON.stringify(dsSn) !== JSON.stringify(rawSn)) warnings.push('disc-skills.supportNote 与 disc.json 不一致（以 disc.json 为准）');
  const promote = verifyPromoteGroup(raw, t);
  if (!promote.ok) warnings.push('PromoteGroup 校验: ' + promote.issues.slice(0, 3).join('; '));
  const h1 = raw.secondarySkill1 || (ds && ds.h1) ? describeSecondarySkill(raw.secondarySkill1 || null, ds && ds.h1 || null, t, { key: 'h1' }) : null;
  const h2 = raw.secondarySkill2 || (ds && ds.h2) ? describeSecondarySkill(raw.secondarySkill2 || null, ds && ds.h2 || null, t, { key: 'h2' }) : null;
  const support = buildSupportSummary(raw, ds, t);
  const main = describeMainSkill(raw.mainSkill || null, ds, t);
  if (h1) warnings.push.apply(warnings, h1.warnings.map(function (w) { return 'h1: ' + w; }));
  if (h2) warnings.push.apply(warnings, h2.warnings.map(function (w) { return 'h2: ' + w; }));
  return {
    id: raw.id != null ? Number(raw.id) : null,
    sid: raw.id != null ? Number(raw.id) : null,
    name: raw.name || '', nameCN: (raw.mainSkill && raw.mainSkill.nameCN) || (ds && ds.main && ds.main.name) || raw.name || '',
    star: raw.star != null ? Number(raw.star) : null,
    element: raw.element || 'None',
    tag: Array.isArray(raw.tag) ? raw.tag.slice() : [],
    support: support,
    // 兼容简写
    phases: phases,
    noteDefs: support.noteDefs,
    secondary: { h1: h1, h2: h2 },
    h1: h1, h2: h2,
    main: main,
    promoteGroup: promote,
    warnings: warnings
  };
}

/** 别名：与题设命名一致。 */
function describePatternNotes(discRawEntry, discSkillsEntry, dataDir) {
  return extractPatternExtras(discRawEntry, discSkillsEntry, dataDir);
}

module.exports = {
  // 元数据
  NOTE_DEFS: NOTE_DEFS,
  NOTE_BY_ID: NOTE_BY_ID,
  NOTE_BY_KEY: NOTE_BY_KEY,
  NOTE_BY_MELODY: NOTE_BY_MELODY,
  ELEMENTS: ELEMENTS,
  // 工具 / 表
  loadTables: loadTables,
  getNoteDefs: getNoteDefs,
  tokenToNumber: tokenToNumber,
  parseParamsToLevels: parseParamsToLevels,
  phaseForLevel: phaseForLevel,
  // 音符
  levelFromNotes: levelFromNotes,
  describeNoteCount: describeNoteCount,
  normalizeNoteCounts: normalizeNoteCounts,
  sumNoteCounts: sumNoteCounts,
  noteBonusesFromCounts: noteBonusesFromCounts,
  noteCountsByPhase: noteCountsByPhase,
  discNoteCountsAtLevel: discNoteCountsAtLevel,
  teamNoteCounts: teamNoteCounts,
  verifyPromoteGroup: verifyPromoteGroup,
  // 协奏 / 副调
  describeSecondarySkill: describeSecondarySkill,
  secondaryLevelForCounts: secondaryLevelForCounts,
  parseSecondaryClauses: parseSecondaryClauses,
  // 总入口
  extractPatternExtras: extractPatternExtras,
  describePatternNotes: describePatternNotes,
  describeMainSkill: describeMainSkill,
  // 作用域 / 应用
  matchesScope: matchesScope,
  applyStaticBonuses: applyStaticBonuses,
  totalsFromEffects: totalsFromEffects
};
