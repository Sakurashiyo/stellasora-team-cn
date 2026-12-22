'use strict';
/**
 * tools/dps-effect-lib.js
 * ---------------------------------------------------------------------------
 * 解码 Stella Sora 原始表的「效果 → 属性增量」链，供 DPS 数据构建/计算使用。
 *
 * 数据源（默认 tools/ss-data/EN/bin）：
 *   BuffValue.json                   Buff 实例：Time / LaminatedNum(层数) / Effects[] / BuffEffects[]
 *   Buff.json                        Buff 定义（GroupId、Tag、Icon 等，本模块只保留原始引用）
 *   BuffEffect.json                  特殊 BuffEffect（BuffEffectType / Param1 / Param2）
 *   OnceAdditionalAttribute.json     OAA 元数据（可选 levelTypeData / LevelData / MainOrSupport）
 *   OnceAdditionalAttributeValue.json OAV 真正的属性行：AttributeTypeN / ElementTypeN / ParameterTypeN / ValueN
 *   EffectValue.json (可选，本地快照未带)  EV：EffectType=12/52/45 + EffectTypeFirstSubtype(属性枚举) + EffectTypeParam1(数值)
 *   Effect.json / ScriptParameterValue.json (可选，本地快照未带)
 *   CN/bin/Potential.json (可选)     潜能参数名 ParamN 与 "表,模式,id,字段,编码" 引用的对应关系
 *
 * 说明：本地 tools/ss-data/EN/bin 没有 EffectValue.json / Effect.json / ScriptParameterValue.json；
 * 如果以后把上游 ss-data 的这几张表放进同一目录，loadTables() 会自动加载并启用 EV 解码。
 * 没有它们时，resolveEffect() 仍可通过 BuffValue → (BuffValue | OAV) 链工作；
 * extractCharBonuses() 用 character.json 里自带的 params + paramsTooltips(effectType/addAttrType/数值) 作为主要数值来源，
 * 并用 OAV/EV 校验属性类型与 attrCode。
 *
 * 所有函数对缺表、缺字段安全：返回空对象/空数组，不抛异常。
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_BIN_DIR = path.join(__dirname, 'ss-data', 'EN', 'bin');

const ELEMENT_BY_CODE = { 1: 'aqua', 2: 'ignis', 3: 'terra', 4: 'ventus', 5: 'lux', 6: 'umbra' };
const ELEMENT_NAMES_CN = { aqua: '水', ignis: '火', terra: '地', ventus: '风', lux: '光', umbra: '暗' };
const GROUP_NAMES_CN = { mainCore: '前排核心', mainNormal: '前排特有', common: '通用', assistCore: '后排核心', assistNormal: '后排特有' };

/**
 * 属性枚举表。来源：上游 EffectValue.json 的 EffectTypeFirstSubtype（ET=12 直接属性 / ET=52 限时或元素限定 Buff）
 * 与 OnceAdditionalAttributeValue.json 的 AttributeType1 交叉验证；标签来自 character.json 的 paramsTooltips。
 * dynamic:true 表示该枚举本身不区分固定/百分比，需要第二维（EV SecondSubtype 或 OAV ParameterType）决定。
 * useElem:true 表示元素由 ElementType/SecondSubtype（1..6）提供。
 * tentative:true 表示由编号规律推断，尚未在本地样本中见到标签。
 */
const ATTR_CODES = {
  1:  { attr: 'atk',       dynamic: true, name: 'ATK' },
  2:  { attr: 'def',       dynamic: true, name: 'DEF' },
  3:  { attr: 'hp',        dynamic: true, name: 'HP' },
  6:  { attr: 'critRate',  unit: 'pct', name: 'Crit Rate' },
  8:  { attr: 'critDmg',   unit: 'pct', name: 'Crit DMG' },
  9:  { attr: 'defPen',    unit: 'flat', name: 'DEF PEN' },
  17: { attr: 'elementDmg', element: 'aqua',   unit: 'pct', name: 'Aqua DMG' },
  18: { attr: 'elementDmg', element: 'ignis',  unit: 'pct', name: 'Ignis DMG' },
  19: { attr: 'elementDmg', element: 'terra',  unit: 'pct', name: 'Terra DMG' },
  20: { attr: 'elementDmg', element: 'ventus', unit: 'pct', name: 'Ventus DMG' },
  21: { attr: 'elementDmg', element: 'lux',    unit: 'pct', name: 'Lux DMG' },
  22: { attr: 'elementDmg', element: 'umbra',  unit: 'pct', name: 'Umbra DMG' },
  26: { attr: 'elementPen', element: 'ventus', unit: 'flat', name: 'Ventus PEN' },
  27: { attr: 'elementPen', element: 'lux',    unit: 'flat', name: 'Lux PEN' },
  35: { attr: 'elementDmgTaken', element: 'aqua',   unit: 'pct', name: 'Aqua DMG Taken' },
  36: { attr: 'elementDmgTaken', element: 'ignis',  unit: 'pct', name: 'Ignis DMG Taken' },
  37: { attr: 'elementDmgTaken', element: 'terra',  unit: 'pct', name: 'Terra DMG Taken' },
  38: { attr: 'elementDmgTaken', element: 'ventus', unit: 'pct', name: 'Ventus DMG Taken' },
  39: { attr: 'elementDmgTaken', element: 'lux',    unit: 'pct', name: 'Lux DMG Taken' },
  40: { attr: 'elementDmgTaken', element: 'umbra',  unit: 'pct', name: 'Umbra DMG Taken' },
  43: { attr: 'breakEff',  unit: 'pct', name: 'Resilience Break Efficiency' },
  46: { attr: 'moveSpeed', unit: 'pct', name: 'Movement Speed' },
  47: { attr: 'atkSpeed',  unit: 'pct', name: 'Attack Speed' },
  49: { attr: 'attr49',    unit: 'unknown', known: false, name: '未知属性49' },
  51: { attr: 'attr51',    unit: 'unknown', known: false, name: '未知属性51' },
  53: { attr: 'attr53',    unit: 'unknown', known: false, name: '未知属性53' },
  54: { attr: 'attr54',    unit: 'unknown', known: false, name: '未知属性54' },
  56: { attr: 'normalDmg', unit: 'pct', useElem: true, name: 'Auto Attack DMG' },
  57: { attr: 'skillDmg',  unit: 'pct', useElem: true, name: 'Skill DMG' },
  58: { attr: 'ultDmg',    unit: 'pct', useElem: true, name: 'Ultimate DMG' },
  60: { attr: 'attr60',    unit: 'pct', known: false, useElem: true, name: '未知属性60' },
  61: { attr: 'skillDmgTaken', unit: 'pct', useElem: true, name: 'Skill DMG Taken' },
  62: { attr: 'attr62',    unit: 'pct', known: false, useElem: true, name: '未知属性62' },
  64: { attr: 'markDmg',   unit: 'pct', useElem: true, name: 'Mark DMG' },
  65: { attr: 'markDmgTaken', unit: 'pct', useElem: true, name: 'Mark DMG Taken' },
  66: { attr: 'minionDmg', unit: 'pct', useElem: true, name: 'Minion DMG' },
  67: { attr: 'attr67',    unit: 'pct', known: false, useElem: true, name: '未知属性67' },
  70: { attr: 'normalCritRate', unit: 'pct', useElem: true, name: 'Auto Attack Crit Rate' },
  71: { attr: 'skillCritRate',  unit: 'pct', useElem: true, name: 'Skill Crit Rate' },
  72: { attr: 'ultCritRate',    unit: 'pct', useElem: true, name: 'Ultimate Crit Rate' },
  73: { attr: 'markCritRate',   unit: 'pct', useElem: true, name: 'Mark Crit Rate' },
  74: { attr: 'minionCritRate', unit: 'pct', useElem: true, name: 'Minion Crit Rate' },
  77: { attr: 'normalCritDmg',  unit: 'pct', useElem: true, tentative: true, name: 'Auto Attack Crit DMG (推断)' },
  78: { attr: 'skillCritDmg',   unit: 'pct', useElem: true, name: 'Skill Crit DMG' },
  79: { attr: 'ultCritDmg',     unit: 'pct', useElem: true, name: 'Ultimate Crit DMG' },
  85: { attr: 'dmgMultiplier',  unit: 'pct', name: 'DMG multiplier' },
  86: { attr: 'attr86',    unit: 'pct', known: false, name: '未知属性86' },
  87: { attr: 'shieldStrength', unit: 'pct', name: 'Shield Strengthen' },
  88: { attr: 'attr88',    unit: 'pct', known: false, useElem: true, name: '未知属性88' }
};

// 属性大类（用于标签与枚举码交叉比对）
function baseAttr(attr) {
  return String(attr || '').replace(/(Pct|Flat)$/, '');
}

function decodeAttrCode(code, elemCode) {
  const n = Number(code);
  const info = ATTR_CODES[n];
  const elem = ELEMENT_BY_CODE[Number(elemCode)] || null;
  if (!info) {
    return { attr: 'attr_' + (isFinite(n) ? n : String(code)), attrCode: isFinite(n) ? n : null,
      known: false, unit: null, dynamic: false, tentative: false, element: null, name: '未知属性 ' + code };
  }
  return {
    attr: info.attr,
    element: info.element || (info.useElem ? elem : null),
    attrCode: n,
    known: info.known !== false,
    unit: info.unit || null,
    dynamic: !!info.dynamic,
    tentative: !!info.tentative,
    name: info.name || info.attr
  };
}

// ---------------------------------------------------------------------------
// 载入
// ---------------------------------------------------------------------------
function readJsonIfExists(p) {
  try {
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) { return null; }
}

const DEFAULT_TABLE_CACHE = { tables: null };

/**
 * 载入原始表。缺文件不会抛异常，对应字段为 {} 并记录在 missing / optionalMissing。
 * @param {string} [dir] 默认 tools/ss-data/EN/bin
 */
function loadTables(dir) {
  const base = dir ? String(dir) : DEFAULT_BIN_DIR;
  const t = {
    dir: base,
    Buff: {}, BuffValue: {}, BuffEffect: {},
    OnceAdditionalAttribute: {}, OnceAdditionalAttributeValue: {},
    Talent: {}, CharacterSkillUpgrade: {}, CharacterUpgrade: {},
    EffectValue: {}, Effect: {}, ScriptParameterValue: {}, ScriptParameter: {},
    PotentialDefs: {},
    loaded: {}, missing: [], optionalMissing: []
  };
  const required = ['Buff', 'BuffValue', 'BuffEffect', 'OnceAdditionalAttribute', 'OnceAdditionalAttributeValue',
    'Talent', 'CharacterSkillUpgrade', 'CharacterUpgrade'];
  required.forEach(function (name) {
    const j = readJsonIfExists(path.join(base, name + '.json'));
    if (j && typeof j === 'object') { t[name] = j; t.loaded[name] = true; }
    else { t[name] = {}; t.loaded[name] = false; t.missing.push(name); }
  });
  const optional = ['EffectValue', 'Effect', 'ScriptParameterValue', 'ScriptParameter'];
  optional.forEach(function (name) {
    const j = readJsonIfExists(path.join(base, name + '.json'));
    if (j && typeof j === 'object') { t[name] = j; t.loaded[name] = true; }
    else { t[name] = {}; t.loaded[name] = false; t.optionalMissing.push(name); }
  });
  // CN/bin/Potential.json：ParamN → 取值引用
  const cands = [
    path.join(base, '..', '..', 'CN', 'bin', 'Potential.json'),
    path.join(base, 'Potential.json'),
    path.join(__dirname, 'ss-data', 'CN', 'bin', 'Potential.json')
  ];
  let pdefs = null;
  for (let i = 0; i < cands.length; i++) {
    const j = readJsonIfExists(cands[i]);
    if (j && typeof j === 'object' && Object.keys(j).length) { pdefs = j; t.potentialDefsPath = cands[i]; break; }
  }
  if (pdefs) { t.PotentialDefs = pdefs; t.loaded.PotentialDefs = true; }
  else { t.PotentialDefs = {}; t.loaded.PotentialDefs = false; t.optionalMissing.push('PotentialDefs'); }
  return t;
}

function getDefaultTables() {
  if (!DEFAULT_TABLE_CACHE.tables) DEFAULT_TABLE_CACHE.tables = loadTables();
  return DEFAULT_TABLE_CACHE.tables;
}

// ---------------------------------------------------------------------------
// 基础值转换 / 原始引用解析
// ---------------------------------------------------------------------------
function normalizeRefToken(s) {
  return String(s == null ? '' : s).trim();
}
function isRefToken(tok) {
  return /^(OnceAdditionalAttribute(Value)?|ScriptParameter(Value)?|Effect(Value)?|BuffValue|HitDamage|Skill|DamageType|HiddenParam|Layered)\s*,/.test(normalizeRefToken(tok));
}
function isNumericToken(tok) {
  const s = normalizeRefToken(tok);
  return /^[-+]?\d+(?:\.\d+)?%?$/.test(s);
}

/**
 * 解析 CN/bin/Potential.json 里的参数引用，如
 *   "OnceAdditionalAttributeValue,NoLevel,13922011,Value1,10KHdPct"
 *   "OnceAdditionalAttribute,LevelUp,13902011,Value1,10KHdPct"
 *   "BuffValue,NoLevel,13913012,Time,10K"
 *   "ScriptParameter,LevelUp,13907001,CommonData,10K"
 * 返回 { table, mode, id, field, encoding, raw } 或 null。
 */
function parseParamRef(ref) {
  const raw = normalizeRefToken(ref);
  const parts = raw.split(',').map(function (x) { return x.trim(); });
  if (parts.length < 3) return null;
  const table = parts[0];
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(table)) return null;
  if (parts.length === 3) {
    return { table: table, mode: 'NoLevel', id: parts[2], field: parts[1], encoding: null, raw: raw };
  }
  return { table: table, mode: parts[1], id: parts[2], field: parts[3] || null, encoding: parts[4] || null, raw: raw };
}

/**
 * 解析参数引用并从表里取字段（仅取原始字段；属性解码见 resolveEffect / OAV）。
 * OnceAdditionalAttributeValue 的 ValueN 字段为 10KHdPct 编码（raw/10000 = 小数比例）。
 */
function resolveParamRef(tables, ref) {
  const p = parseParamRef(ref);
  if (!p) return null;
  const t = tables || {};
  const id = String(p.id);
  const out = Object.assign({ found: false, value: undefined, attrs: null, meta: null }, p);
  if (p.table === 'OnceAdditionalAttributeValue') {
    const row = t.OnceAdditionalAttributeValue && t.OnceAdditionalAttributeValue[id];
    if (row) { out.found = true; out.meta = row; out.value = p.field ? row[p.field] : undefined; out.attrs = attrsFromOav(row); }
  } else if (p.table === 'OnceAdditionalAttribute') {
    const row = t.OnceAdditionalAttribute && t.OnceAdditionalAttribute[id];
    if (row) { out.found = true; out.meta = row; out.value = p.field ? row[p.field] : undefined; out.attrs = null; }
  } else if (p.table === 'BuffValue') {
    const row = t.BuffValue && t.BuffValue[id];
    if (row) {
      out.found = true; out.meta = row; out.value = p.field ? row[p.field] : undefined;
      if (p.field === 'Time' && Number(out.value) > 0) out.normalized = Number(out.value) / 1000;
    }
  } else if (p.table === 'EffectValue') {
    const row = t.EffectValue && t.EffectValue[id];
    if (row) { out.found = true; out.meta = row; out.value = p.field ? row[p.field] : undefined; out.attrs = decodeEvEffectValue(row) ? [decodeEvEffectValue(row)] : null; }
  } else if (p.table === 'Effect') {
    const row = t.Effect && t.Effect[id];
    if (row) { out.found = true; out.meta = row; out.value = p.field ? row[p.field] : undefined; }
  } else if (p.table === 'ScriptParameterValue' || p.table === 'ScriptParameter') {
    const src = t[p.table] || {};
    const row = src[id];
    if (row) { out.found = true; out.meta = row; out.value = p.field ? row[p.field] : undefined; }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 枚举解码
// ---------------------------------------------------------------------------
/**
 * OAV 行 → 属性数组（最多两条：AttributeType1/2）。
 * OAV 的 ValueN 是 10K 定点：百分比属性 Value=1500 → 0.15；flat 属性 Value=1000000 → 100。
 * ValueN 缺失时仍返回属性类型，value=null, valueMissing=true（例：OAV 13902011 = Aqua DMG 但无 Value1）。
 */
function attrsFromOav(oav) {
  const out = [];
  if (!oav || typeof oav !== 'object') return out;
  for (let n = 1; n <= 2; n++) {
    const code = oav['AttributeType' + n];
    if (code === undefined || code === null) continue;
    const info = decodeAttrCode(code, oav['ElementType' + n]);
    const ptype = oav['ParameterType' + n];
    let unit = info.unit;
    // OAV 的 AttributeType1=1 一律是 ATK%（Value/10000）；ParameterType1=1 不是 flat，见 11954111 (Value 1000 → 10%)
    if (Number(code) === 1) { info.attr = 'atkPct'; info.dynamic = false; unit = 'pct'; }
    else if (info.dynamic) unit = Number(ptype) === 2 ? 'pct' : 'flat';
    if (!unit) unit = Number(ptype) === 2 ? 'pct' : 'unknown';
    const raw = oav['Value' + n];
    let value = null, rawValue = null;
    if (raw !== undefined && raw !== null && raw !== '') {
      const num = Number(raw);
      if (isFinite(num)) { rawValue = String(raw); value = num / 10000; }
    }
    out.push({
      attr: info.attr, element: info.element, unit: unit, value: value, rawValue: rawValue,
      attrCode: info.attrCode, known: info.known, tentative: info.tentative,
      parameterType: ptype, valueMissing: value === null, name: info.name
    });
  }
  return out;
}

/**
 * 上游 EffectValue 行 → 单条属性（仅 EffectType 12/52/45 是属性修改）。
 * ET=12: FirstSubtype=属性枚举, SecondSubtype=1 flat/2 pct/3 abs
 * ET=52: FirstSubtype=属性枚举, SecondSubtype=元素(1..6)，给限时/元素限定增伤（例：52/57/6 = 暗系技能增伤）
 * ET=45: 特殊附加效果（HITTED_ADDITIONAL，标签如 "HITTED_ADDITIONAL_:Skill DMG (base)"）
 * Param1 已是小数/平值（0.02 = 2%，60 = 60 点）。
 */
function decodeEvEffectValue(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const t = Number(ev.EffectType);
  const code = Number(ev.EffectTypeFirstSubtype);
  const sub = Number(ev.EffectTypeSecondSubtype);
  if (t !== 12 && t !== 52 && t !== 45) return null;
  const info = decodeAttrCode(code, t === 52 ? sub : null);
  let unit = info.unit;
  if (info.dynamic) unit = (t === 12 && sub === 2) ? 'pct' : 'flat';
  if (!unit) unit = 'flat';
  const raw = ev.EffectTypeParam1;
  let value = null, rawValue = null;
  if (raw !== undefined && raw !== null && raw !== '') {
    const num = Number(raw);
    if (isFinite(num)) { value = num; rawValue = String(raw); }
  }
  return {
    attr: info.attr, element: info.element, unit: unit, value: value, rawValue: rawValue,
    attrCode: info.attrCode, known: info.known, tentative: info.tentative,
    effectType: t, subtype1: code, subtype2: sub,
    special: t === 45 ? 'HITTED_ADDITIONAL' : null,
    name: info.name, valueMissing: value === null
  };
}

// ---------------------------------------------------------------------------
// 文本标签 → 属性
// ---------------------------------------------------------------------------
const ELEMENT_WORD = '(Aqua|Ignis|Terra|Ventus|Lux|Umbra)';

function normalizeLabelText(label) {
  return String(label == null ? '' : label).replace(/<[^>]*>/g, ' ').replace(/&[a-zA-Z]+;/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * 把原始标签/paramsTooltips 的 effectType/addAttrType 文本归一化为：
 * { attr, element?, unit?, dynamic?, forceUnit?, flags, raw }
 * 例：
 *   "ELEMENTTYPE_:(Umbra) Skill DMG" → { attr:'skillDmg', element:'umbra', unit:'pct' }
 *   "(Aqua) Skill DMG (base)"         → { attr:'skillDmg', element:'aqua', unit:'pct' }
 *   "Umbra DMG (base)"                → { attr:'elementDmg', element:'umbra', unit:'pct' }
 *   "Skill DMG Taken (base)"          → { attr:'skillDmgTaken', unit:'pct' }
 *   "ATK (%)" / "ATK (base)" / "ATK"   → atk dynamic/pct/flat
 *   "HP (%)" / "HP (base)"             → hp dynamic/pct/flat
 *   "Skill Crit Rate (base)"          → skillCritRate
 *   "DMG multiplier (base)"           → dmgMultiplier
 */
function parseLabel(label) {
  let s = normalizeLabelText(label);
  if (!s) return null;
  const flags = { base: false, abs: false, pctMark: false, isHitted: false, isElementType: false, isPlayer: false };
  if (/^HITTED_ADDITIONAL_/i.test(s)) { flags.isHitted = true; s = s.replace(/^HITTED_ADDITIONAL_[:]*/i, '').trim(); }
  if (/^ELEMENTTYPE_/i.test(s)) { flags.isElementType = true; s = s.replace(/^ELEMENTTYPE_[:]*/i, '').trim(); }
  if (/^PLAYER_/i.test(s)) { flags.isPlayer = true; s = s.replace(/^PLAYER_[:]*/i, '').trim(); }
  if (/^EFFECT_HP_RECOVERY$/i.test(s) || /\bHP[\s_-]*RECOVERY\b/i.test(s)) return { attr: 'hpRecovery', unit: 'pct', flags: flags, raw: s };
  if (/^ADD_SHIELD_STRENGTHEN$/i.test(s) || /SHIELD_STRENGTHEN/i.test(s)) return { attr: 'shieldStrength', unit: 'pct', flags: flags, raw: s };
  if (/^EFFECT_/i.test(s)) return { attr: 'other', flags: flags, raw: s };

  let element = null;
  let m = s.match(new RegExp('^\\(\\s*' + ELEMENT_WORD + '\\s*\\)\\s*', 'i'));
  if (m) { element = m[1].toLowerCase(); s = s.slice(m[0].length).trim(); }
  // 去掉尾部/中间的 (base)/(%)/(abs) 等限定词
  s = s.replace(/\((base|%|percent|abs|flat|element)\)/ig, function (_, q) {
    q = String(q).toLowerCase();
    if (q === 'base') flags.base = true;
    else if (q === 'abs' || q === 'flat') flags.abs = true;
    else if (q === '%' || q === 'percent') flags.pctMark = true;
    return ' ';
  }).replace(/\s+/g, ' ').trim();
  if (!s) return null;

  function out(attr, unit, dynamic, extra) {
    return Object.assign({ attr: attr, element: element || null, unit: unit || null, dynamic: !!dynamic, flags: flags, raw: s }, extra || {});
  }

  if (/hp[\s_-]*recovery|heal/i.test(s)) return out('hpRecovery', 'pct');
  if (/resilience\s*break/i.test(s)) return out('breakEff', 'pct');
  if (/^CD\b|cooldown/i.test(s)) return out('cooldown', 'flat');
  if (/movement\s*speed/i.test(s)) return out('moveSpeed', flags.base ? 'flat' : 'pct');
  if (/attack\s*speed/i.test(s)) return out('atkSpeed', flags.base ? 'flat' : 'pct');
  if (/charge\s*efficiency/i.test(s)) return out('chargeEff', 'pct');
  if (/shield/i.test(s)) return out('shieldStrength', 'pct');
  if (/dmg\s*multiplier|damage\s*multiplier/i.test(s)) return out('dmgMultiplier', 'pct');

  // Crit（先于 DMG，避免 "Auto Attack Crit DMG" 被 DMG 规则抢走）
  const critRateM = s.match(/^(.*?)\bcrit\s*rate\b/i);
  if (critRateM) return out(critKind(critRateM[1].trim(), 'Rate'), 'pct');
  const critDmgM = s.match(/^(.*?)\bcrit\s*(?:dmg|damage)\b/i);
  if (critDmgM) return out(critKind(critDmgM[1].trim(), 'Dmg'), 'pct');

  // DMG / DMG Taken / element DMG
  const dmgM = s.match(/\bDMG\b/i);
  if (dmgM) {
    let pre = s.slice(0, dmgM.index).trim();
    const rest = s.slice(dmgM.index).trim();
    const taken = /\bDMG\s*Taken\b|\bDamage\s*Taken\b/i.test(rest);
    let em = pre.match(new RegExp('^' + ELEMENT_WORD + '(?:\\s+|$)', 'i'));
    if (em) { element = em[1].toLowerCase(); pre = pre.slice(em[0].length).trim(); }
    if (/^(?:all\s+)?damage\s*taken$/i.test(s)) taken = true;
    return out(dmgKind(pre, element, taken), taken ? 'pct' : 'pct');
  }
  if (/damage\s*taken/i.test(s)) return out(dmgKind('', element, true), 'pct');

  // DEF PEN / element PEN 要放在 DEF 前
  if (/\bDEF\s*PEN\b/i.test(s)) return out('defPen', flags.pctMark ? 'pct' : 'flat');
  const penM = s.match(new RegExp('^' + ELEMENT_WORD + '\\s*PEN\\b', 'i'));
  if (penM) { element = penM[1].toLowerCase(); return out('elementPen', flags.pctMark ? 'pct' : 'flat'); }
  if (/\b(?:all\s+)?dmg\s*(?:bonus|boost)\b/i.test(s)) return out('allDmg', 'pct');
  if (/\bDMG\s*RES\b|damage\s*reduction/i.test(s)) return out('dmgRes', 'pct');

  // ATK / HP / DEF：默认动态，由数值是否带 % 或限定词决定
  if (/\bATK\b|attack\s*power/i.test(s)) return out('atk', null, true, { forceUnit: flags.pctMark ? 'pct' : ((flags.base || flags.abs) ? 'flat' : null) });
  if (/\bHP\b|\bHealth\b/i.test(s)) return out('hp', null, true, { forceUnit: flags.pctMark ? 'pct' : ((flags.base || flags.abs) ? 'flat' : null) });
  if (/\bDEF\b/i.test(s)) return out('def', null, true, { forceUnit: flags.pctMark ? 'pct' : ((flags.base || flags.abs) ? 'flat' : null) });
  return out('other', null, false);
}

function critKind(prefix, suffix) {
  const p = String(prefix || '').toLowerCase();
  if (/auto\s*attack|normal\s*attack|\bnormal\b/.test(p)) return 'normalCrit' + suffix;
  if (/ultimate|\bult\b/.test(p)) return 'ultCrit' + suffix;
  if (/minion|summon/.test(p)) return 'minionCrit' + suffix;
  if (/mark/.test(p)) return 'markCrit' + suffix;
  if (/skill/.test(p)) return 'skillCrit' + suffix;
  return 'crit' + suffix;
}

function dmgKind(prefix, element, taken) {
  const p = String(prefix || '').toLowerCase();
  if (/skill/.test(p)) return taken ? 'skillDmgTaken' : 'skillDmg';
  if (/ultimate|\bult\b/.test(p)) return taken ? 'ultDmgTaken' : 'ultDmg';
  if (/auto\s*attack|normal\s*attack|\bnormal\b/.test(p)) return taken ? 'normalDmgTaken' : 'normalDmg';
  if (/minion|summon/.test(p)) return taken ? 'minionDmgTaken' : 'minionDmg';
  if (/mark/.test(p)) return taken ? 'markDmgTaken' : 'markDmg';
  if (element) return taken ? 'elementDmgTaken' : 'elementDmg';
  return taken ? 'dmgTaken' : 'allDmg';
}

function tooltipLabelParts(tt) {
  const out = [];
  if (!tt || typeof tt !== 'object') return out;
  ['effectType', 'addAttrType'].forEach(function (k) {
    let v = tt[k];
    if (!v) return;
    const arr = Array.isArray(v) ? v : [v];
    arr.forEach(function (one) {
      String(one).split(/,\s*/).forEach(function (part) {
        part = part.trim();
        if (part) out.push({ text: part, key: k });
      });
    });
  });
  // 去重（同一文本只保留一次）
  const seen = new Set();
  return out.filter(function (p) { if (seen.has(p.text)) return false; seen.add(p.text); return true; });
}

function tooltipIdSet(tt) {
  const s = new Set();
  if (!tt || typeof tt !== 'object') return s;
  ['addAttrId', 'effectId', 'buffId'].forEach(function (k) { if (tt[k] !== undefined && tt[k] !== null) s.add(k + ':' + tt[k]); });
  return s;
}
function sharesTooltipId(a, b) {
  const sa = tooltipIdSet(a);
  if (!sa.size) return false;
  const sb = tooltipIdSet(b);
  let hit = false;
  sa.forEach(function (x) { if (sb.has(x)) hit = true; });
  return hit;
}

// ---------------------------------------------------------------------------
// resolveEffect：EffectId / BuffId / OAV id → 属性
// ---------------------------------------------------------------------------
function resolveEffect(a, b, opts) {
  let tables, id;
  if (typeof a === 'string' || typeof a === 'number') { id = String(a); tables = b; }
  else { tables = a; id = String(b); }
  opts = opts || {};
  if (!tables || typeof tables !== 'object') tables = {};
  const out = {
    id: id, resolved: false, conditional: false,
    attributes: [], buffs: [], buffEffects: [], unresolved: [], path: []
  };
  const visited = new Set();
  const emittedOav = new Set();
  const maxDepth = Number(opts.maxDepth) > 0 ? Number(opts.maxDepth) : 8;

  function emitOav(key, oav) {
    if (emittedOav.has(key)) return;
    emittedOav.add(key);
    attrsFromOav(oav).forEach(function (at) {
      out.attributes.push(Object.assign({ source: 'OnceAdditionalAttributeValue', sourceId: key, path: out.path.slice() }, at));
    });
  }

  function visit(rawId, depth, from) {
    const key = String(rawId);
    if (depth > maxDepth) { out.unresolved.push({ id: key, from: from || null, reason: 'max_depth' }); return; }
    const EV = tables.EffectValue || {};
    const OAV = tables.OnceAdditionalAttributeValue || {};
    const OAA = tables.OnceAdditionalAttribute || {};
    const BV = tables.BuffValue || {};
    const BE = tables.BuffEffect || {};
    const EF = tables.Effect || {};
    const ev = EV[key], oav = OAV[key], bv = BV[key], be = BE[key], oaa = OAA[key], ef = EF[key];

    if (visited.has(key)) {
      if (oav) emitOav(key, oav); // 自引用 Buff（BuffValue[k].Effects=[k] 且 OAV[k] 存在）在这里收敛
      return;
    }
    visited.add(key);
    let touched = false;

    if (ev) {
      touched = true;
      const at = decodeEvEffectValue(ev);
      if (at) out.attributes.push(Object.assign({ source: 'EffectValue', sourceId: key, path: out.path.slice() }, at));
      else out.unresolved.push({ id: key, from: from || 'root', reason: 'effect_value_non_attribute', effectType: ev.EffectType, subtype1: ev.EffectTypeFirstSubtype });
    }
    if (oav) { touched = true; emitOav(key, oav); }
    if (bv) {
      touched = true;
      const meta = {
        id: key, table: 'BuffValue', time: bv.Time, duration: Number(bv.Time) > 0 ? Number(bv.Time) / 1000 : null,
        stacks: Number(bv.LaminatedNum) || 1, num: Number(bv.Num) || 1,
        effects: Array.isArray(bv.Effects) ? bv.Effects.slice() : [],
        buffEffects: Array.isArray(bv.BuffEffects) ? bv.BuffEffects.slice() : []
      };
      out.buffs.push(meta);
      out.path.push({ id: key, table: 'BuffValue' });
      if (meta.duration || meta.stacks > 1) out.conditional = true;
      meta.effects.forEach(function (c) { visit(c, depth + 1, 'BuffValue.Effects:' + key); });
      meta.buffEffects.forEach(function (c) {
        const ck = String(c);
        const ber = BE[ck];
        const rec = { id: ck, parent: key, found: !!ber, buffEffect: ber || null };
        out.buffEffects.push(rec);
        if (ber) {
          rec.buffEffectType = ber.BuffEffectType; rec.param1 = ber.Param1; rec.param2 = ber.Param2;
          const p1 = String(ber.Param1);
          if (EV[p1] || OAV[p1] || BV[p1] || EF[p1]) { out.path.push({ id: ck, table: 'BuffEffect', param1: p1 }); visit(p1, depth + 1, 'BuffEffect.Param1:' + ck); }
          else out.unresolved.push({ id: p1, from: 'BuffEffect.Param1:' + ck, reason: 'missing_effect_target' });
        } else {
          out.unresolved.push({ id: ck, from: 'BuffValue.BuffEffects:' + key, reason: 'missing_buff_effect' });
        }
      });
      out.path.pop();
    }
    if (!ev && !oav && !bv) {
      if (be) {
        touched = true;
        out.buffEffects.push({ id: key, parent: from || null, found: true, buffEffect: be, buffEffectType: be.BuffEffectType, param1: be.Param1, param2: be.Param2 });
        const p1 = String(be.Param1);
        if (EV[p1] || OAV[p1] || BV[p1] || EF[p1]) { visit(p1, depth + 1, 'BuffEffect.Param1:' + key); }
        else out.unresolved.push({ id: p1, from: 'BuffEffect.Param1:' + key, reason: 'missing_effect_target' });
      } else if (oaa) {
        touched = true;
        out.path.push({ id: key, table: 'OnceAdditionalAttribute', meta: oaa });
        out.unresolved.push({ id: key, from: from || 'root', reason: 'metadata_only', levelTypeData: oaa.levelTypeData || null, levelData: oaa.LevelData || null });
      } else if (ef) {
        touched = true;
        out.path.push({ id: key, table: 'Effect', meta: ef });
        out.unresolved.push({ id: key, from: from || 'root', reason: 'metadata_only', levelTypeData: ef.levelTypeData || null, levelData: ef.LevelData || null });
      }
    }
    if (!touched) out.unresolved.push({ id: key, from: from || 'root', reason: 'missing_in_tables' });
  }

  visit(id, 0, 'root');

  // 可选 hint：表里缺值/缺表时（例如只拿到 character.json 的 effectId+标签+数值）用标签补一条属性
  if (!out.attributes.length && opts.hint && opts.hint.label) {
    const parsed = parseLabel(opts.hint.label);
    if (parsed && parsed.attr && parsed.attr !== 'other') {
      let rawNum = opts.hint.value;
      let num = typeof rawNum === 'number' ? rawNum : Number(String(rawNum == null ? '' : rawNum).replace(/%/g, ''));
      if (isFinite(num)) {
        let attr = parsed.attr, unit = parsed.unit;
        const hasPct = typeof rawNum === 'string' ? /%/.test(rawNum) : (unit === 'pct');
        if (parsed.dynamic) {
          let isPct = parsed.forceUnit ? parsed.forceUnit === 'pct' : (typeof rawNum === 'string' ? hasPct : unit === 'pct');
          if (parsed.forceUnit === 'flat') isPct = false;
          if (isPct) { attr = parsed.attr + 'Pct'; unit = 'pct'; } else { attr = parsed.attr + 'Flat'; unit = 'flat'; }
        }
        const value = (unit === 'pct') ? (hasPct ? num / 100 : num) : num;
        out.attributes.push({ source: 'hint', sourceId: id, attr: attr, element: parsed.element || null, unit: unit || 'flat', value: value, rawValue: String(rawNum), attrCode: null, known: true, tentative: false, name: attr });
        out.unresolved = out.unresolved.filter(function (u) { return u.id !== id || u.reason !== 'missing_in_tables'; });
      }
    }
  }
  out.resolved = out.attributes.length > 0;
  return out;
}

// ---------------------------------------------------------------------------
// 潜能 / 天赋 参数 → 属性加成
// ---------------------------------------------------------------------------
function paramsByLevelFromRaw(rawParams) {
  const arr = Array.isArray(rawParams) ? rawParams : (rawParams == null ? [] : [rawParams]);
  return arr.map(function (x) {
    if (Array.isArray(x)) return x.map(String);
    return String(x == null ? '' : x).split('/').map(function (s) { return s.trim(); });
  });
}

function makeBonusFromToken(ctx) {
  const tt = ctx.tt || {};
  const tables = ctx.tables || {};
  const meta = ctx.meta || {};
  let parsed = parseLabel(ctx.labelText);
  if ((!parsed || !parsed.attr || parsed.attr === 'other') && ctx.rawLabel) {
    const p2 = parseLabel(ctx.rawLabel);
    if (p2 && p2.attr && p2.attr !== 'other') parsed = p2;
  }
  if (!parsed || !parsed.attr || parsed.attr === 'other') {
    return { skipped: true, reason: 'unrecognized_label', label: ctx.labelText || ctx.rawLabel || '', rawValue: ctx.rawValue == null ? '' : String(ctx.rawValue) };
  }
  const rawValueStr = String(ctx.rawValue == null ? '' : ctx.rawValue).trim();
  const num = Number(rawValueStr.replace(/%/g, '').trim());
  if (!isFinite(num)) return { skipped: true, reason: 'non_numeric_value', label: ctx.labelText || ctx.rawLabel || '', rawValue: rawValueStr };
  const hasPct = /%/.test(rawValueStr);

  let attr = parsed.attr, unit = parsed.unit;
  if (parsed.dynamic) {
    let isPct;
    if (parsed.forceUnit) isPct = parsed.forceUnit === 'pct';
    else isPct = hasPct;
    if (isPct) { attr = parsed.attr + 'Pct'; unit = 'pct'; } else { attr = parsed.attr + 'Flat'; unit = 'flat'; }
  }
  if (unit === 'flat' && hasPct && parsed.attr !== 'atk' && parsed.attr !== 'hp' && parsed.attr !== 'def') unit = 'pct';
  let value = (unit === 'pct') ? (hasPct ? num / 100 : num) : num;

  // 用 OAV / EffectValue 校验/补全属性枚举
  const oavId = tt.addAttrId !== undefined && tt.addAttrId !== null ? String(tt.addAttrId) : null;
  const evId = tt.effectId !== undefined && tt.effectId !== null ? String(tt.effectId) : null;
  const oavRow = oavId && tables.OnceAdditionalAttributeValue ? tables.OnceAdditionalAttributeValue[oavId] : null;
  const oavAttrs = oavRow ? attrsFromOav(oavRow) : [];
  const evRow = evId && tables.EffectValue ? tables.EffectValue[evId] : null;
  const evAttr = evRow ? decodeEvEffectValue(evRow) : null;
  let matched = null, resolvedBy = 'label';
  const labelElement = parsed.element || null;

  function compatible(t) {
    if (!t) return false;
    if (baseAttr(t.attr) !== baseAttr(attr) && t.attr !== attr) return false;
    if (t.unit && unit && (t.unit === 'pct' || t.unit === 'flat') && t.unit !== unit) return false;
    if (t.element && labelElement && t.element !== labelElement) return false;
    return true;
  }
  if (oavAttrs.length) {
    let cand = oavAttrs.find(compatible);
    // 例：pot 511941 的 paramsTooltips 写 "ATK (base)" 但原始数值是 "10%/…/57%"，OAV 11954111 是 ATK% (Value 1000=10%)
    if (!cand) cand = oavAttrs.find(function (t) { return baseAttr(t.attr) === baseAttr(attr) && t.unit === 'pct' && unit === 'flat' && hasPct; });
    if (cand) { matched = cand; resolvedBy = 'label+oav'; }
    else if (oavAttrs.length === 1) { matched = oavAttrs[0]; resolvedBy = 'label+oav(mismatch)'; }
  }
  if (!matched && evAttr && compatible(evAttr)) { matched = evAttr; resolvedBy = 'label+effectValue'; }
  let element = labelElement;
  let attrCode = null, known = true, tentative = false, tableValue = null;
  if (matched) {
    attrCode = matched.attrCode; known = matched.known !== false; tentative = !!matched.tentative; tableValue = matched.value;
    if (!element && matched.element) element = matched.element;
    if (matched.unit === 'pct' && unit === 'flat' && hasPct && /^(atk|hp|def)Flat$/.test(attr)) { attr = matched.attr; unit = 'pct'; value = num / 100; }
  }

  const buffId = tt.buffId !== undefined && tt.buffId !== null ? String(tt.buffId) : null;
  const bv = buffId && tables.BuffValue ? tables.BuffValue[buffId] : null;
  let duration = null;
  if (tt.buffDuration !== undefined && tt.buffDuration !== null && isFinite(Number(tt.buffDuration)) && Number(tt.buffDuration) > 0) duration = Number(tt.buffDuration);
  else if (bv && Number(bv.Time) > 0) duration = Number(bv.Time) / 1000;
  let stacks = null;
  if (tt.buffStacks !== undefined && tt.buffStacks !== null && Number(tt.buffStacks) > 0) stacks = Number(tt.buffStacks);
  else if (bv && Number(bv.LaminatedNum) > 1) stacks = Number(bv.LaminatedNum);
  const stackCount = stacks && stacks > 1 ? stacks : 1;
  const valueMax = value * stackCount;
  const isHitted = !!(parsed.flags && parsed.flags.isHitted);
  const isBuff = !!(buffId || (tt.buffDuration != null) || (tt.buffStacks != null) || isHitted);
  const isTaken = /Taken$/.test(attr) || attr === 'dmgTaken';
  const conditional = !!(isBuff || isTaken);

  const out = {
    source: meta.source || null,
    charId: meta.charId || null,
    potId: meta.potId !== undefined ? meta.potId : null,
    name: meta.name || meta.nameCN || null,
    nameCN: meta.nameCN || null,
    group: meta.group || null,
    groupCN: meta.groupCN || null,
    groupIndex: meta.groupIndex !== undefined ? meta.groupIndex : null,
    boostIndex: meta.boostIndex !== undefined ? meta.boostIndex : null,
    boostName: meta.boostName || null,
    boostNameCN: meta.boostNameCN || null,
    level: meta.level !== undefined ? meta.level : null,
    maxLevel: meta.maxLevel !== undefined ? meta.maxLevel : null,
    label: normalizeLabelText(ctx.labelText || ctx.rawLabel || ''),
    rawLabel: ctx.rawLabel == null ? null : String(ctx.rawLabel),
    effectType: tt.effectType || tt.addAttrType || null,
    attr: attr,
    element: element || null,
    unit: unit || 'flat',
    value: value,
    rawValue: rawValueStr,
    stacks: stackCount,
    valueMax: valueMax,
    duration: duration,
    trigger: isBuff ? 'buff' : 'static',
    conditional: conditional,
    attrCode: attrCode,
    known: known,
    tentative: tentative,
    resolvedBy: resolvedBy,
    addAttrId: oavId,
    effectId: evId,
    buffId: buffId,
    paramIndex: ctx.valueIndex,
    labelIndex: ctx.labelIndex !== undefined ? ctx.labelIndex : null,
    tableValue: tableValue
  };
  if (parsed.flags) out.flags = parsed.flags;
  if (resolvedBy === 'label+oav(mismatch)') out.note = '标签与 OAV 枚举不一致，数值/标签按 paramsTooltips，枚举码按 OAV';
  return out;
}

/**
 * 通用：从一组 params（已按等级展开）抽取加成。
 * paramsByLevel: [[lv1,lv2,...], ...] 每个原始 param 一条
 * rawParams: 原始 p.params（保留标签/引用文本）
 * tooltips: p.paramsTooltips
 * levelIdx: 0-based 已夹紧的等级下标（潜能 0..max-1；天赋 0）
 */
function extractBonusesFromParams(paramsByLevel, rawParams, tooltips, levelIdx, tables, meta) {
  const bonuses = [], unresolved = [];
  const n = paramsByLevel.length;
  function rawTokToNumber(tok) {
    const s = normalizeRefToken(tok);
    if (!/^[-+]?\d+(?:\.\d+)?%?$/.test(s)) return null;
    const num = Number(s.replace(/%/g, ''));
    if (!isFinite(num)) return null;
    return /%/.test(s) ? num / 100 : num;
  }
  function tokenAt(arr, idx) {
    if (!Array.isArray(arr) || !arr.length) return '';
    return String(arr[Math.min(Math.max(0, idx), arr.length - 1)]).trim();
  }
  const tokens = paramsByLevel.map(function (arr) { return tokenAt(arr, levelIdx); });
  const level1Tokens = paramsByLevel.map(function (arr) { return tokenAt(arr, 0); });
  const tts = Array.isArray(tooltips) ? tooltips : [];
  function ttAt(i) { const x = tts[i]; return (x && typeof x === 'object') ? x : {}; }
  const ttParts = [], partUsed = [];
  for (let i = 0; i < n; i++) {
    ttParts.push(tooltipLabelParts(ttAt(i)));
    partUsed.push(new Set());
  }
  const usedVal = new Set();
  // 同一 effectId/addAttrId 的「属性片段」全局只认领一次，避免同一个组合 tooltip 被重复数值 param 反复消费
  // （例：Blaze Unbound 的 ["10%","31%"] 都带 "Crit Rate (base), Crit DMG (base)"）
  const claimedGlobal = new Set();
  function globalKeys(tt, text) {
    const arr = [];
    tooltipIdSet(tt).forEach(function (x) { arr.push(x + '|' + text); });
    return arr;
  }
  function isPartClaimed(i, q) {
    if (partUsed[i].has(q)) return true;
    const keys = globalKeys(ttAt(i), ttParts[i][q].text);
    for (let z = 0; z < keys.length; z++) if (claimedGlobal.has(keys[z])) return true;
    return false;
  }
  function claimPart(i, q) {
    partUsed[i].add(q);
    globalKeys(ttAt(i), ttParts[i][q].text).forEach(function (k) { claimedGlobal.add(k); });
  }

  // 某个 tooltip 属性片段在表里的 level-1 基准值（OAV.ValueN/10000 或 EV.EffectTypeParam1）
  function tableInfoForPart(partText, tt) {
    const parsed = parseLabel(partText);
    if (!parsed || !parsed.attr || parsed.attr === 'other') return null;
    const oavId = tt && tt.addAttrId !== undefined && tt.addAttrId !== null ? String(tt.addAttrId) : null;
    const evId = tt && tt.effectId !== undefined && tt.effectId !== null ? String(tt.effectId) : null;
    const oavRow = oavId && tables.OnceAdditionalAttributeValue ? tables.OnceAdditionalAttributeValue[oavId] : null;
    const oavAttrs = oavRow ? attrsFromOav(oavRow) : [];
    const evRow = evId && tables.EffectValue ? tables.EffectValue[evId] : null;
    const evAttr = evRow ? decodeEvEffectValue(evRow) : null;
    function compat(t) {
      if (!t) return false;
      if (baseAttr(t.attr) !== baseAttr(parsed.attr)) return false;
      if (t.element && parsed.element && t.element !== parsed.element) return false;
      return true;
    }
    let m = oavAttrs.find(compat);
    if (!m && evAttr && compat(evAttr)) m = evAttr;
    if (!m) return null;
    return { value: m.value, attr: m.attr, element: m.element || null, unit: m.unit || null, attrCode: m.attrCode };
  }
  function level1Matches(tok, tv) {
    if (tv === null || tv === undefined) return false;
    const rn = rawTokToNumber(tok);
    if (rn === null) return false;
    const exp = Number(tv);
    return isFinite(exp) && Math.abs(rn - exp) <= 1e-6 + Math.abs(exp) * 1e-9;
  }
  // 族内多个数值共享同一个 effectId 时（如 513908：1.3% 转化率 / 1% 实际基准 / 50% 上限），
  // 用「level-1 原始值 == 表基准值」锁定真正的数值 param。
  function findValueIndexForPart(j, partText, tt) {
    const info = tableInfoForPart(partText, tt);
    if (!info || info.value === null || info.value === undefined) return -1;
    let best = -1, bestScore = Infinity;
    for (let k = 0; k < n; k++) {
      if (usedVal.has(k) || !isNumericToken(tokens[k])) continue;
      if (!level1Matches(level1Tokens[k], info.value)) continue;
      const shared = sharesTooltipId(tt, ttAt(k));
      const score = (shared ? 0 : 20) + Math.abs(k - j) * 0.2;
      if (score < bestScore) { bestScore = score; best = k; }
    }
    return best;
  }

  function pickValueIndex(i, tt, parsed) {
    let tvInfo = null;
    for (let q = 0; q < ttParts[i].length; q++) {
      const pp = parseLabel(ttParts[i][q].text);
      if (!pp || !pp.attr) continue;
      if (pp.attr === parsed.attr && (!parsed.element || !pp.element || pp.element === parsed.element)) {
        tvInfo = tableInfoForPart(ttParts[i][q].text, tt);
        if (tvInfo) break;
      }
    }
    let best = -1, bestScore = Infinity;
    for (let k = 0; k < n; k++) {
      if (usedVal.has(k) || !isNumericToken(tokens[k])) continue;
      const kt = ttAt(k);
      const shared = sharesTooltipId(tt, kt);
      const hasStat = ttParts[k].length > 0;
      const labelHasIds = tooltipIdSet(tt).size > 0;
      // 标签自带 addAttrId/effectId/buffId 时，只接受共享 id 的数值 param；
      // 否则会把伤害倍率等无关数字误配给没有数值的 OnceAdditionalAttribute（例：513902 多重清扫）。
      if (labelHasIds) { if (!shared) continue; }
      else if (Math.abs(k - i) > 1) continue;
      let match = false;
      if (hasStat) {
        match = ttParts[k].some(function (p) {
          const pp = parseLabel(p.text);
          if (!pp || !pp.attr) return false;
          if (pp.attr !== parsed.attr) return false;
          if (parsed.element && pp.element && parsed.element !== pp.element) return false;
          return true;
        });
      }
      let tvScore = 0;
      if (tvInfo && tvInfo.value !== null && tvInfo.value !== undefined && !level1Matches(level1Tokens[k], tvInfo.value)) tvScore = 25;
      const score = (shared ? 0 : 60) + (hasStat ? 0 : 12) + (match ? 0 : 3) + (k > i ? 0 : 1) + Math.abs(k - i) * 0.2 + tvScore;
      if (score < bestScore) { bestScore = score; best = k; }
    }
    return best;
  }

  // Pass A：带标签的 param（标签可能写在数值前面、后面，或只出现在 tooltip）
  for (let i = 0; i < n; i++) {
    const tok = tokens[i];
    if (!tok || isNumericToken(tok) || isRefToken(tok)) continue;
    const tt = ttAt(i);
    const rawParsed = parseLabel(tok);
    const hasTtParts = ttParts[i].length > 0;
    if ((!rawParsed || !rawParsed.attr || rawParsed.attr === 'other') && !hasTtParts) continue;

    let labelText = tok, parsed = rawParsed;
    if (rawParsed && rawParsed.attr && rawParsed.attr !== 'other') {
      let mi = -1;
      for (let q = 0; q < ttParts[i].length; q++) {
        const pp = parseLabel(ttParts[i][q].text);
        if (!pp || !pp.attr) continue;
        if (pp.attr === rawParsed.attr && (!rawParsed.element || !pp.element || pp.element === rawParsed.element)) { mi = q; break; }
      }
      if (mi >= 0) {
        claimPart(i, mi);
        const pp = parseLabel(ttParts[i][mi].text);
        if (pp && pp.attr) { parsed = pp; labelText = ttParts[i][mi].text; }
      }
    } else if (hasTtParts) {
      let ui = -1;
      for (let q = 0; q < ttParts[i].length; q++) if (!isPartClaimed(i, q)) { ui = q; break; }
      if (ui >= 0) {
        claimPart(i, ui);
        labelText = ttParts[i][ui].text;
        parsed = parseLabel(labelText);
      }
    }
    if (!parsed || !parsed.attr || parsed.attr === 'other') continue;

    const j = pickValueIndex(i, tt, parsed);
    if (j < 0) {
      unresolved.push({ reason: 'no_numeric_value', source: meta.source || null, potId: meta.potId, paramIndex: i, label: tok });
      continue;
    }
    usedVal.add(j);
    const res = makeBonusFromToken({ labelText: labelText, rawLabel: tok, rawValue: tokens[j], tt: tt, tables: tables, meta: meta, labelIndex: i, valueIndex: j });
    if (res && !res.skipped) bonuses.push(res);
    else if (res && res.skipped) unresolved.push({ reason: res.reason, source: meta.source || null, potId: meta.potId, paramIndex: j, label: res.label, rawValue: res.rawValue });
  }

  // Pass B：没有标签、但 tooltip 自带 effectType/addAttrType 的数值 param
  for (let j = 0; j < n; j++) {
    if (usedVal.has(j) || !isNumericToken(tokens[j])) continue;
    if (!ttParts[j].length) continue;
    let ui = -1;
    for (let q = 0; q < ttParts[j].length; q++) if (!isPartClaimed(j, q)) { ui = q; break; }
    if (ui < 0) continue;
    const partText = ttParts[j][ui].text;
    const parsed = parseLabel(partText);
    if (!parsed || !parsed.attr || parsed.attr === 'other') continue;
    let k = j;
    const tvIdx = findValueIndexForPart(j, partText, ttAt(j));
    if (tvIdx >= 0) k = tvIdx;
    claimPart(j, ui);
    usedVal.add(k);
    const res = makeBonusFromToken({ labelText: partText, rawLabel: null, rawValue: tokens[k], tt: ttAt(j), tables: tables, meta: meta, labelIndex: null, valueIndex: k });
    if (res && !res.skipped) bonuses.push(res);
    else if (res && res.skipped) unresolved.push({ reason: res.reason, source: meta.source || null, potId: meta.potId, paramIndex: k, label: res.label, rawValue: res.rawValue });
  }

  return { bonuses: bonuses, unresolved: unresolved };
}

/**
 * 从 raw character（tools/ss-data/character.json 里某个 sid 的深数据）抽取潜能与天赋加成。
 *
 * @param {object} charRaw   raw[sid]，含 potential / talent / element
 * @param {object} [potLevelsRowForChar] assets/data/potential-levels.json[siteCharId]，形如 { "513913": { params:[[...]], max:9, group:'mainNormal' } }
 * @param {object} [opts]
 *   opts.tables             loadTables() 的返回值；缺省用默认目录懒加载
 *   opts.levels             undefined → 所有潜能取满级；数字 → 所有潜能同一等级；对象 { potId|name|nameCN: level } → 只返回 level>0 的潜能
 *   opts.includeTalents     默认 true；false 时跳过天赋
 *   opts.charId             可选，写入结果
 * @returns {{
 *   charElement:string|null,
 *   potentials:Object<string,{id:number,name:string,null,nameCN:string,group:string,groupCN:string,level:number,maxLevel:number,bonuses:Array,unresolved:Array}>,
 *   talents:Array<{groupIndex,boostIndex,groupName,groupNameCN,name,nameCN,bonuses,unresolved}>,
 *   bonuses:Array, unresolved:Array, totals:Object, totalsMaxStacks:Object
 * }}
 */
function extractCharBonuses(charRaw, potLevelsRowForChar, opts) {
  opts = opts || {};
  charRaw = charRaw || {};
  const tables = opts.tables || getDefaultTables();
  const pl = potLevelsRowForChar || {};
  const levelsMap = opts.levels;
  const out = {
    charElement: charRaw.element ? String(charRaw.element).toLowerCase() : null,
    charId: opts.charId || (charRaw.id !== undefined ? charRaw.id : null),
    potentials: {}, talents: [], bonuses: [], unresolved: [], totals: {}, totalsMaxStacks: {}
  };
  const potGroups = (charRaw.potential && typeof charRaw.potential === 'object') ? charRaw.potential : {};
  const order = ['mainCore', 'mainNormal', 'common', 'assistCore', 'assistNormal'].concat(
    Object.keys(potGroups).filter(function (g) { return ['mainCore', 'mainNormal', 'common', 'assistCore', 'assistNormal'].indexOf(g) < 0; })
  );
  order.forEach(function (group) {
    const list = potGroups[group];
    if (!Array.isArray(list)) return;
    list.forEach(function (p) {
      if (!p || p.id === undefined || p.id === null) return;
      const pid = String(p.id);
      const row = pl[pid] || pl[p.id] || null;
      let wanted;
      if (levelsMap === undefined || levelsMap === null) wanted = 'max';
      else if (typeof levelsMap === 'number') wanted = levelsMap;
      else {
        let found;
        const keys = [pid, p.id, p.name, p.nameCN];
        for (let ki = 0; ki < keys.length; ki++) {
          if (keys[ki] !== undefined && keys[ki] !== null && Object.prototype.hasOwnProperty.call(levelsMap, keys[ki])) { found = levelsMap[keys[ki]]; break; }
        }
        if (found === undefined) return;
        wanted = found;
      }
      if (wanted !== 'max' && !(Number(wanted) > 0)) return;
      const paramsByLevel = (row && Array.isArray(row.params))
        ? row.params.map(function (a) { return Array.isArray(a) ? a.map(String) : [String(a)]; })
        : paramsByLevelFromRaw(p.params);
      const len = paramsByLevel.reduce(function (m, a) { return Math.max(m, a.length); }, 0) || 1;
      const maxLevel = Math.max(1, Number(row && row.max) || len);
      let level;
      if (wanted === 'max') level = maxLevel;
      else { level = Math.round(Number(wanted)); if (!isFinite(level) || level <= 0) level = maxLevel; }
      level = Math.max(1, Math.min(level, maxLevel, len));

      const meta = {
        source: 'potential', charId: out.charId, potId: p.id, name: p.name || null, nameCN: p.nameCN || null,
        group: group, groupCN: GROUP_NAMES_CN[group] || group, level: level, maxLevel: maxLevel
      };
      const r = extractBonusesFromParams(paramsByLevel, p.params, p.paramsTooltips, level - 1, tables, meta);
      r.unresolved.forEach(function (u) { u.potId = p.id; u.nameCN = p.nameCN || null; u.group = group; u.level = level; });
      out.potentials[pid] = {
        id: p.id, name: p.name || null, nameCN: p.nameCN || null, group: group, groupCN: meta.groupCN,
        level: level, maxLevel: maxLevel, bonuses: r.bonuses, unresolved: r.unresolved
      };
      out.bonuses = out.bonuses.concat(r.bonuses);
      out.unresolved = out.unresolved.concat(r.unresolved);
    });
  });

  if (opts.includeTalents !== false) {
    const groups = Array.isArray(charRaw.talent) ? charRaw.talent : [];
    groups.forEach(function (g, gi) {
      const boosts = (g && Array.isArray(g.boost)) ? g.boost : [];
      boosts.forEach(function (b, bi) {
        if (!b) return;
        const rawParams = Array.isArray(b.params) ? b.params : (b.params == null ? [] : [b.params]);
        const paramsByLevel = rawParams.map(function (x) { return [String(x == null ? '' : x)]; });
        const meta = {
          source: 'talent', charId: out.charId, groupIndex: gi, boostIndex: bi,
          groupName: g.name || null, groupNameCN: g.nameCN || null,
          name: b.name || null, nameCN: b.nameCN || null, boostName: b.name || null, boostNameCN: b.nameCN || null,
          group: 'talent', groupCN: g.nameCN || g.name || null, level: 1, maxLevel: 1
        };
        let r = extractBonusesFromParams(paramsByLevel, rawParams, b.paramsTooltips, 0, tables, meta);
        // 同一 boost 内按 (attr,element,unit,value,stacks,duration) 去重，防止重复 tooltip 产生重复条目
        const seen = new Set();
        const uniq = [];
        r.bonuses.forEach(function (bn) {
          const sig = [bn.attr, bn.element || '', bn.unit, bn.value, bn.stacks || '', bn.duration == null ? '' : bn.duration].join('|');
          if (seen.has(sig)) return;
          seen.add(sig); uniq.push(bn);
        });
        // 同一 boost 中若同时提取到同 attr 但一个是标签重复（如 Morning Kiss 的 6% 与 6/4），只保留唯一来源
        const rec = { groupIndex: gi, boostIndex: bi, groupName: meta.groupName, groupNameCN: meta.groupNameCN, name: meta.name, nameCN: meta.nameCN, bonuses: uniq, unresolved: r.unresolved };
        out.talents.push(rec);
        out.bonuses = out.bonuses.concat(uniq);
        r.unresolved.forEach(function (u) { u.source = 'talent'; u.groupIndex = gi; u.boostIndex = bi; u.name = b.name || null; u.nameCN = b.nameCN || null; out.unresolved.push(u); });
      });
    });
  }

  out.totals = sumBonuses(out.bonuses, { applyStacks: false });
  out.totalsMaxStacks = sumBonuses(out.bonuses, { applyStacks: true });
  return out;
}

// ---------------------------------------------------------------------------
// 汇总
// ---------------------------------------------------------------------------
function bonusKey(b) { return b && b.attr ? (b.attr + (b.element ? '@' + b.element : '')) : ''; }

/**
 * 汇总成 { key: 数值 }。key 默认 attr@element（无元素则 attr）。
 * opts.applyStacks   false(默认): 用单层 value；true: 用 valueMax（value × stacks）
 * opts.onlyStatic    true: 跳过 conditional 条目
 * opts.element       提供时，带其他元素的条目不计入（便于按角色元素过滤）
 */
function sumBonuses(bonuses, opts) {
  opts = opts || {};
  const res = {};
  (Array.isArray(bonuses) ? bonuses : []).forEach(function (b) {
    if (!b || !b.attr) return;
    if (opts.onlyStatic && b.conditional) return;
    if (opts.includeConditional === false && b.conditional) return;
    if (opts.element && b.element && b.element !== String(opts.element).toLowerCase()) return;
    let v = Number(b.value) || 0;
    if (opts.applyStacks && b.stacks && b.stacks > 1) v = b.valueMax != null ? Number(b.valueMax) : v * b.stacks;
    const k = bonusKey(b);
    res[k] = (res[k] || 0) + v;
  });
  return res;
}

const DPS_ACC_KEYS = ['atkFlat', 'atkPct', 'hpFlat', 'hpPct', 'defFlat', 'defPct', 'critRate', 'critDmg',
  'skill', 'ult', 'minion', 'normal', 'mark', 'elemental',
  'skillCritRate', 'skillCritDmg', 'ultCritRate', 'ultCritDmg', 'normalCritRate', 'normalCritDmg', 'markCritRate', 'markCritDmg', 'minionCritRate', 'minionCritDmg',
  'defPen', 'elementPen', 'dmgMultiplier', 'allDmg', 'breakEff', 'atkSpeed', 'moveSpeed', 'shieldStrength', 'hpRecovery', 'chargeEff'];

/**
 * 把加成列表映射成 dps.js 现有 acc 风格的累加器。
 * opts.applyStacks  默认 true：value × stacks（满层口径；传 false 可用单层值）
 * opts.onlyStatic   默认 false；true 只累加 static 条目（跳过限时/叠层/易伤）
 * opts.element      角色元素（umbra/ignis/...）；提供时元素增伤/元素穿透/元素易伤只在匹配时计入
 * 易伤类（*DmgTaken）不会混进增伤，单独放在 acc.vuln[key]。
 */
function toDpsAcc(bonuses, opts) {
  opts = opts || {};
  const applyStacks = opts.applyStacks !== false;
  const onlyStatic = !!opts.onlyStatic;
  const elementFilter = opts.element ? String(opts.element).toLowerCase() : null;
  const acc = {};
  DPS_ACC_KEYS.forEach(function (k) { acc[k] = 0; });
  acc.vuln = {};
  acc.other = {};
  const map = {
    skillDmg: 'skill', ultDmg: 'ult', normalDmg: 'normal', minionDmg: 'minion', markDmg: 'mark'
  };
  (Array.isArray(bonuses) ? bonuses : []).forEach(function (b) {
    if (!b || !b.attr) return;
    if (onlyStatic && b.conditional) return;
    if (elementFilter && b.element && b.element !== elementFilter) return;
    let v = Number(b.value) || 0;
    if (applyStacks && b.stacks && b.stacks > 1) v = b.valueMax != null ? Number(b.valueMax) : v * b.stacks;
    const attr = b.attr;
    if (Object.prototype.hasOwnProperty.call(acc, attr) && attr !== 'vuln' && attr !== 'other') { acc[attr] += v; return; }
    if (map[attr]) { acc[map[attr]] += v; return; }
    if (attr === 'elementDmg') { acc.elemental += v; return; }
    if (attr === 'elementPen') { acc.elementPen += v; return; }
    if (attr === 'dmgTaken' || /DmgTaken$/.test(attr)) {
      const k = attr + (b.element ? '@' + b.element : '');
      acc.vuln[k] = (acc.vuln[k] || 0) + v; return;
    }
    const k = attr + (b.element ? '@' + b.element : '');
    acc.other[k] = (acc.other[k] || 0) + v;
  });
  acc.pen = acc.defPen;
  return acc;
}

// ---------------------------------------------------------------------------
// 自测
// ---------------------------------------------------------------------------
function fmtPct(v) { return (Math.round(Number(v) * 10000) / 100) + '%'; }

function runSelfTest() {
  const tables = loadTables();
  const log = [];
  function P() { log.push(Array.prototype.slice.call(arguments).join(' ')); }
  P('== loadTables ==');
  P('dir:', tables.dir);
  P('loaded:', Object.keys(tables.loaded).filter(function (k) { return tables.loaded[k]; }).join(', '));
  P('missing(required):', tables.missing.join(', ') || '(none)');
  P('optionalMissing:', tables.optionalMissing.join(', ') || '(none)');

  P('\n== resolveEffect 示例 ==');
  ['13996111', '13996121', '13922011', '13902011', '13913011', '10852311', '11002011', '13905011', '986131'].forEach(function (id) {
    const r = resolveEffect(tables, id);
    P('#' + id, 'resolved=' + r.resolved, 'attrs=' + JSON.stringify(r.attributes.map(function (a) {
      return { attr: a.attr, element: a.element || undefined, unit: a.unit, value: a.value, attrCode: a.attrCode, source: a.source, valueMissing: a.valueMissing || undefined };
    })), 'unresolved=' + JSON.stringify(r.unresolved.map(function (u) { return u.reason + ':' + u.id; })));
  });

  P('\n== extractCharBonuses：翡冷翠(110) 精选潜能 ==');
  const raw = readJsonIfExists(path.join(__dirname, 'ss-data', 'character.json')) || {};
  const pl = readJsonIfExists(path.join(__dirname, '..', 'assets', 'data', 'potential-levels.json')) || {};
  const fei = raw['110'], feiPl = pl.feilengcui;
  if (fei && feiPl) {
    [511002, 511006, 511011, 511043].forEach(function (pid) {
      const one = {};
      one[String(pid)] = 'max';
      const r = extractCharBonuses(fei, feiPl, { tables: tables, levels: one, includeTalents: false, charId: 'feilengcui' });
      const pot = r.potentials[String(pid)];
      if (!pot) { P('pot', pid, 'not found'); return; }
      P('pot', pid, pot.nameCN, 'group=' + pot.group, 'level=' + pot.level + '/' + pot.maxLevel);
      pot.bonuses.forEach(function (b) {
        P('   -', b.attr + (b.element ? '@' + b.element : ''), '=' + (b.unit === 'pct' ? fmtPct(b.value) : b.value) + (b.stacks > 1 ? ' x' + b.stacks + '层(max ' + (b.unit === 'pct' ? fmtPct(b.valueMax) : b.valueMax) + ')' : ''),
          'raw=' + b.rawValue, 'trigger=' + b.trigger, 'duration=' + (b.duration == null ? '-' : b.duration + 's'), 'attrCode=' + b.attrCode, 'by=' + b.resolvedBy,
          'tableValue=' + (b.tableValue == null ? '-' : b.tableValue));
      });
      if (pot.unresolved.length) P('   unresolved:', JSON.stringify(pot.unresolved));
    });
  } else P('缺少 character.json 或 potential-levels.json，跳过角色示例');

  P('\n== extractCharBonuses：艾蕾(139) 扫间穿行 513913 各等级 ==');
  const allie = raw['139'], alliePl = pl.allie;
  if (allie && alliePl) {
    [1, 3, 9].forEach(function (lv) {
      const r = extractCharBonuses(allie, alliePl, { tables: tables, levels: { '513913': lv }, includeTalents: false, charId: 'allie' });
      const pot = r.potentials['513913'];
      if (!pot) return;
      P('513913 lv' + lv + ':', pot.bonuses.map(function (b) { return b.attr + (b.element ? '@' + b.element : '') + '=' + fmtPct(b.value) + ' x' + b.stacks + '层 → ' + fmtPct(b.valueMax) + ' (' + b.resolvedBy + ')'; }).join('; '));
    });
    const r2 = extractCharBonuses(allie, alliePl, { tables: tables, levels: { '513902': 'max' }, includeTalents: false, charId: 'allie' });
    P('513902 多重清扫 unresolved:', JSON.stringify(r2.potentials['513902'].unresolved));
    P('513902 bonuses:', JSON.stringify(r2.potentials['513902'].bonuses.map(function (b) { return b.attr + (b.element ? '@' + b.element : '') + '=' + fmtPct(b.value); })));
  }

  P('\n== extractCharBonuses：艾蕾(139) 全部潜能满级 totals ==');
  if (allie && alliePl) {
    const r = extractCharBonuses(allie, alliePl, { tables: tables, includeTalents: false, charId: 'allie' });
    const keys = Object.keys(r.totals).sort();
    P('bonus 条目数:', r.bonuses.length, 'unresolved 条目数:', r.unresolved.length);
    P('totals(单层):', keys.map(function (k) { return k + '=' + (/(Pct|@|Dmg|Crit|elemental|allDmg)/.test(k) && !/Flat$/.test(k) ? fmtPct(r.totals[k]) : r.totals[k]); }).join(', '));
    P('totalsMaxStacks:', keys.map(function (k) { return k + '=' + (/(Pct|@|Dmg|Crit|elemental|allDmg)/.test(k) && !/Flat$/.test(k) ? fmtPct(r.totalsMaxStacks[k]) : r.totalsMaxStacks[k]); }).join(', '));
    const acc = toDpsAcc(r.bonuses, { element: 'aqua', applyStacks: true });
    P('toDpsAcc(element=aqua, applyStacks=true):', JSON.stringify(acc));
  }

  P('\n== 交叉校验：全部角色潜能 level 1 的标签值 vs OAV/EV tableValue ==');
  let checked = 0, mism = 0, ex = [];
  Object.keys(raw).forEach(function (sid) {
    const rr = raw[sid];
    if (!rr || !rr.potential) return;
    Object.keys(rr.potential).forEach(function (g) {
      (rr.potential[g] || []).forEach(function (p) {
        if (!p || p.id == null) return;
        const r = extractCharBonuses(rr, {}, { tables: tables, levels: (function () { const o = {}; o[String(p.id)] = 1; return o; })(), includeTalents: false });
        const pot = r.potentials[String(p.id)];
        if (!pot) return;
        pot.bonuses.forEach(function (b) {
          if (b.tableValue === null || b.tableValue === undefined) return;
          if (b.resolvedBy !== 'label+oav' && b.resolvedBy !== 'label+effectValue') return;
          checked++;
          const exp = Number(b.tableValue), got = Number(b.value);
          // 动态 ATK/HP 的 pct：tableValue 已是小数
          if (isFinite(exp) && isFinite(got) && Math.abs(exp - got) > 1e-6) { mism++; if (ex.length < 12) ex.push({ pot: p.id, lv: 1, attr: b.attr, element: b.element, raw: b.rawValue, parsed: got, table: exp, label: b.label, rawLabel: b.rawLabel }); }
        });
      });
    });
  });
  P('checked:', checked, 'mismatches:', mism);
  if (ex.length) P('examples:', JSON.stringify(ex));
  const text = log.join('\n');
  return { text: text, tables: tables, checked: checked, mismatches: mism };
}

module.exports = {
  loadTables: loadTables,
  getDefaultTables: getDefaultTables,
  resolveEffect: resolveEffect,
  resolveParamRef: resolveParamRef,
  parseParamRef: parseParamRef,
  attrsFromOav: attrsFromOav,
  decodeEvEffectValue: decodeEvEffectValue,
  decodeAttrCode: decodeAttrCode,
  parseLabel: parseLabel,
  extractBonusesFromParams: extractBonusesFromParams,
  extractCharBonuses: extractCharBonuses,
  sumBonuses: sumBonuses,
  toDpsAcc: toDpsAcc,
  ATTR_CODES: ATTR_CODES,
  ELEMENT_BY_CODE: ELEMENT_BY_CODE,
  ELEMENT_NAMES_CN: ELEMENT_NAMES_CN,
  GROUP_NAMES_CN: GROUP_NAMES_CN,
  runSelfTest: runSelfTest
};

if (require.main === module) {
  const r = runSelfTest();
  console.log(r.text);
}
