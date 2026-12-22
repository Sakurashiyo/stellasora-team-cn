/**
 * dps-hit-lib.js —— 解码 HitDamage / Skill：角色四槽技能逐段倍率与伤害/元素类型
 *
 * 数据源（只读，默认 tools/ss-data/EN/bin/ 与 tools/ss-data/character.json）：
 *   character.json[charId].{normalAtk,skill,supportSkill,ultimate}
 *     .id                  -> Skill.json[skillId]
 *     .params[N-1]         -> 第 N 档数值文本（HitDamage 参数与 SkillPercentAmend 逐项一致）
 *     .paramsTooltips[N-1] -> 与 ParamN 同下标的解码摘要（hitDamageId / damageType / hitSources…）
 *   Skill.json[skillId].ParamN = 'HitDamage,DamageNum,<hitId>[,10K]' -> HitDamage.json[hitId]
 *   HitDamage.json[hitId].SkillPercentAmend[i] / 1e6 = 第 i+1 档倍率（小数）
 *                                            / 1e4 = 百分数（9.9 即 9.9%）
 *
 * 公开 API：
 *   buildCharacterHits(charRaw, opts)    主入口：返回 { id, name, element, skills:{normalAtk,skill,supportSkill,ultimate}, warnings }
 *   buildSkillHits(skillObj, slot, opts) 底层：单个槽对象 -> 结构化技能
 *   auditCharacters(chars, opts)         全量核对（关联数、曲线一致率、缺失、重复等）
 *   loadTables(opts) / loadCharacters(file) / getHitDamage(id, opts) / getSkillRow(id, opts)
 *   extractRepeatHints(desc) / formatPercentCurve(hit) / ENUMS / SLOT_KEYS / SLOT_LABELS
 *
 * 只读文件、零依赖；node tools/dps-hit-lib.js 直接运行自测。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_BIN_DIR = path.join(__dirname, 'ss-data', 'EN', 'bin');
const DEFAULT_CHARACTER_FILE = path.join(__dirname, 'ss-data', 'character.json');

const SLOT_KEYS = ['normalAtk', 'skill', 'supportSkill', 'ultimate'];
const SLOT_LABELS = { normalAtk: '普攻', skill: '主控', supportSkill: '援护', ultimate: '绝招' };

// ---- 枚举解码（依据：character.json 的 paramsTooltips.damageType 文本、角色 element 字段、descCN 用语）----
const ENUMS = {
  // HitDamage.DamageType：与 tooltip 文本前缀一一对应（520/520 命中）
  damageType: {
    1: { key: 'Auto Attack', zh: '普攻' },
    2: { key: 'Skill', zh: '技能' },
    3: { key: 'Ultimate', zh: '绝招' },
    4: { key: null, zh: null },
    5: { key: 'Mark', zh: '印记' },
    7: { key: 'Minion', zh: '仆从' }
  },
  // HitDamage.ElementType：与 character.element 一一对应（520/520 命中）；7 仅见于非角色关联行
  element: {
    1: { key: 'Aqua', zh: '水' },
    2: { key: 'Ignis', zh: '火' },
    3: { key: 'Terra', zh: '地' },
    4: { key: 'Ventus', zh: '风' },
    5: { key: 'Lux', zh: '光' },
    6: { key: 'Umbra', zh: '暗' },
    7: { key: null, zh: null }
  },
  // HitDamage.EffectType：1 覆盖绝大多数、7 仅出现在 139 的 10 段；5/6 仅非关联行。官方语义未在数据中说明
  effectType: {
    1: { key: 'normal', zh: '常规' },
    5: { key: null, zh: null },
    6: { key: null, zh: null },
    7: { key: null, zh: null }
  },
  // HitDamage.DamageBonusType：3 仅 162 Firstlight Noya，其描述全部为『最大生命&ParamN&』→ 推断按最大生命结算
  damageBonusType: {
    1: { key: 'ATK', zh: '攻击力' },
    3: { key: 'MAX_HP', zh: '最大生命（推断）', inferred: true }
  },
  // HitDamage.levelTypeData：3=技能等级曲线(13档)；4=Upgrade 曲线(9档，13长度时尾部补4个0)
  levelType: {
    3: { scale: 'skill', zh: '技能等级', levels: 13 },
    4: { scale: 'upgrade', zh: '突破/升级档（scale with Upgrade）', levels: 9 }
  }
};

// ---- 小工具 ----
function round(n, digits) {
  const p = Math.pow(10, digits);
  return Math.round(n * p) / p;
}
function enumInfo(table, code) {
  if (code === undefined || code === null) return null;
  const v = table[code];
  const out = { code: code, key: v ? v.key : null, zh: v ? v.zh : null, known: !!v };
  if (v && v.inferred) out.inferred = true;
  return out;
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

// ---- 数据加载（带缓存）----
let _tablesCache = null;
function loadTables(opts) {
  opts = opts || {};
  if (opts.HD && opts.SK) return { HD: opts.HD, SK: opts.SK, binDir: null };
  const binDir = opts.binDir || DEFAULT_BIN_DIR;
  if (_tablesCache && _tablesCache.binDir === binDir) return _tablesCache;
  const HD = readJson(path.join(binDir, 'HitDamage.json'));
  const SK = readJson(path.join(binDir, 'Skill.json'));
  _tablesCache = { HD: HD, SK: SK, binDir: binDir };
  return _tablesCache;
}
function resetCache() { _tablesCache = null; }
function loadCharacters(file) { return readJson(file || DEFAULT_CHARACTER_FILE); }
function getHitDamage(hitDamageId, opts) {
  const t = loadTables(opts);
  return t.HD[String(hitDamageId)] || null;
}
function getSkillRow(skillId, opts) {
  const t = loadTables(opts);
  return t.SK[String(skillId)] || null;
}

// 从技能中文/英文描述里抓『&ParamN& xM』(也兼容 ×、*、空格) 的段数提示（仅是文本启发式，见 notes）
const REPEAT_RE_SOURCE = '&Param(\\d+)&[ \\t\\r\\n]*[xX×*][ \\t\\r\\n]*(\\d+)';
function extractRepeatHints(desc) {
  const out = [];
  if (!desc) return out;
  const d = String(desc).replace(/<color=[^>]*>/gi, '').replace(/<\/color>/gi, '');
  const re = new RegExp(REPEAT_RE_SOURCE, 'g');
  let m;
  while ((m = re.exec(d))) out.push({ paramKey: 'Param' + m[1], count: Number(m[2]), raw: m[0] });
  return out;
}

// ---- 曲线解码 ----
function decodeCurve(h) {
  const full = Array.isArray(h.SkillPercentAmend) ? h.SkillPercentAmend.slice() : [];
  let n = full.length;
  while (n > 0 && !full[n - 1]) n--; // 去掉尾部补 0（levelTypeData=4 的 13 长度数组后 4 位为 0）
  const raw = full.slice(0, n);
  const lt = ENUMS.levelType[h.levelTypeData] || null;
  return {
    levelType: { code: h.levelTypeData === undefined ? null : h.levelTypeData, scale: lt ? lt.scale : 'unknown', zh: lt ? lt.zh : null, levels: lt ? lt.levels : null },
    levelCount: n,
    rawAmendByLevel: raw,
    fractionByLevel: raw.map(function (v) { return round(v / 1e6, 9); }),
    percentByLevel: raw.map(function (v) { return round(v / 1e4, 4); })
  };
}
function formatPercentCurve(hit) {
  if (!hit || !Array.isArray(hit.percentByLevel)) return '';
  return hit.percentByLevel.map(function (p) { return String(p) + '%'; }).join('/');
}

function emptyHit(paramKey, paramIndex, hitDamageId, repeat) {
  return {
    paramKey: paramKey, paramIndex: paramIndex, hitDamageId: hitDamageId,
    missing: true, source: 'paramRaw', rawReference: null,
    damageType: null, element: null, effectType: null, damageBonusType: null,
    levelType: null, levelCount: 0, rawAmendByLevel: [], fractionByLevel: [], percentByLevel: [],
    energyCharge: null, energyGain: null, damageTag: [], hitSources: null, hitDamageNote: null,
    summonAttrType: null, summonAttrPercent: null, areaEffectVariants: null,
    repeatFromDesc: repeat === undefined || repeat === null ? null : repeat,
    skillIdInHit: null, skillIdMatchesSlotSkill: null,
    damageTypeText: null, note: 'HitDamage.json 缺少该 Id 行，无法解码倍率/类型'
  };
}

// ---- 单槽解码 ----
function buildSkillHits(skillObj, slot, opts) {
  const t = loadTables(opts);
  const HD = t.HD, SK = t.SK;
  if (!skillObj || typeof skillObj !== 'object') return null;
  const params = Array.isArray(skillObj.params) ? skillObj.params : [];
  const tips = Array.isArray(skillObj.paramsTooltips) ? skillObj.paramsTooltips : [];
  const skillId = skillObj.id != null ? skillObj.id : null;
  const skillRow = skillId != null ? (SK[String(skillId)] || null) : null;
  const warnings = [];
  if (!skillRow) warnings.push({ code: 'SKILL_ROW_MISSING', message: 'Skill.json 缺少技能行 ' + skillId });
  if (params.length !== tips.length) {
    warnings.push({ code: 'PARAM_TIP_LENGTH_MISMATCH', message: 'params(' + params.length + ') 与 paramsTooltips(' + tips.length + ') 长度不一致，按最大长度对齐' });
  }

  // 段数提示（中文优先，英文兜底）
  const hintMap = {};
  extractRepeatHints(skillObj.descCN).forEach(function (h) { hintMap[h.paramKey] = { paramKey: h.paramKey, count: h.count, raw: h.raw, lang: 'CN' }; });
  extractRepeatHints(skillObj.desc).forEach(function (h) { if (!hintMap[h.paramKey]) hintMap[h.paramKey] = { paramKey: h.paramKey, count: h.count, raw: h.raw, lang: 'EN' }; });

  const hits = [], otherParams = [];
  const total = Math.max(params.length, tips.length);
  for (let i = 0; i < total; i++) {
    const paramKey = 'Param' + (i + 1);
    const paramRaw = i < params.length ? params[i] : null;
    const tip = (tips[i] && typeof tips[i] === 'object') ? tips[i] : {};
    const skillParamStr = skillRow && skillRow[paramKey] != null ? String(skillRow[paramKey]) : null;
    const hint = hintMap[paramKey] ? hintMap[paramKey].count : null;

    // 1) tooltip 已带 hitDamageId（上游按 ParamN 对齐，520/520 与 Skill.ParamN 的 id 一致）
    if (tip.hitDamageId !== undefined && tip.hitDamageId !== null) {
      const id = String(tip.hitDamageId);
      const h = HD[id];
      if (!h) {
        const miss = emptyHit(paramKey, i, tip.hitDamageId, hint);
        miss.source = 'tooltip'; miss.rawReference = skillParamStr; miss.damageTypeText = tip.damageType || null;
        hits.push(miss);
        warnings.push({ code: 'HITDAMAGE_MISSING', message: paramKey + ' 引用的 HitDamage ' + id + ' 不在表中' });
        continue;
      }
      const curve = decodeCurve(h);
      const hit = {
        paramKey: paramKey, paramIndex: i, hitDamageId: h.Id != null ? h.Id : tip.hitDamageId,
        missing: false, source: 'tooltip', rawReference: skillParamStr,
        damageType: enumInfo(ENUMS.damageType, h.DamageType),
        element: enumInfo(ENUMS.element, h.ElementType),
        effectType: enumInfo(ENUMS.effectType, h.EffectType),
        damageBonusType: enumInfo(ENUMS.damageBonusType, h.DamageBonusType),
        levelType: curve.levelType, levelCount: curve.levelCount,
        rawAmendByLevel: curve.rawAmendByLevel,
        fractionByLevel: curve.fractionByLevel, percentByLevel: curve.percentByLevel,
        energyCharge: h.EnergyCharge === undefined ? null : h.EnergyCharge,
        energyGain: h.EnergyCharge === undefined ? null : round(h.EnergyCharge / 10000, 6),
        damageTag: Array.isArray(tip.damageTag) ? tip.damageTag.slice() : [],
        hitSources: tip.hitSources || null,
        hitDamageNote: tip.hitDamageNote || null,
        summonAttrType: tip.summonAttrType || null,
        summonAttrPercent: tip.summonAttrPercent === undefined ? null : tip.summonAttrPercent,
        areaEffectVariants: tip.areaEffectVariants || null,
        repeatFromDesc: hint,
        skillIdInHit: h.SkillId === undefined ? null : h.SkillId,
        skillIdMatchesSlotSkill: h.SkillId === undefined ? null : (h.SkillId === skillId),
        damageTypeText: tip.damageType || null,
        note: null
      };
      hits.push(hit);
      continue;
    }

    // 2) tooltip 为空但 params 里还残留未解析的 HitDamage 引用（141 绝招 Param2/3、158 绝招 Param1）
    if (typeof paramRaw === 'string' && /^HitDamage\s*,/.test(paramRaw.trim())) {
      const parts = paramRaw.split(',').map(function (s) { return s.trim(); });
      const rawId = parts[2];
      const miss = emptyHit(paramKey, i, /^\d+$/.test(rawId || '') ? Number(rawId) : rawId, hint);
      miss.rawReference = paramRaw;
      miss.skillIdMatchesSlotSkill = null;
      hits.push(miss);
      warnings.push({ code: 'HITDAMAGE_UNRESOLVED', message: paramKey + ' 为未解析引用 「' + paramRaw + '」，HitDamage.json 无对应行' });
      continue;
    }

    // 3) 非命中参数：buff / effect / 文本 / 空占位
    otherParams.push({ paramKey: paramKey, paramIndex: i, value: paramRaw === undefined ? null : paramRaw, tip: Object.keys(tip).length ? tip : null });
  }

  for (let i = total; i < tips.length; i++) {
    const tip = tips[i] || {};
    if (tip.hitDamageId !== undefined) warnings.push({ code: 'TIP_BEYOND_PARAMS', message: 'paramsTooltips[' + i + '] 超出 params 长度，未纳入 hits' });
  }

  const uniqueHitIds = [];
  hits.forEach(function (h) { if (h.hitDamageId != null && uniqueHitIds.indexOf(h.hitDamageId) < 0) uniqueHitIds.push(h.hitDamageId); });
  const dupHitIds = uniqueHitIds.filter(function (id) { return hits.filter(function (h) { return h.hitDamageId === id; }).length > 1; });

  return {
    slot: slot, label: SLOT_LABELS[slot] || slot, skillId: skillId,
    name: skillObj.nameCN || skillObj.name || '', nameEn: skillObj.name || '',
    desc: skillObj.descCN || skillObj.desc || '', descEn: skillObj.desc || '',
    skillType: skillRow ? (skillRow.Type === undefined ? null : skillRow.Type) : null,
    maxLevel: skillRow ? (skillRow.MaxLevel === undefined ? null : skillRow.MaxLevel) : null,
    cooldown: skillObj.cooldown === undefined ? null : skillObj.cooldown,
    energyCost: skillObj.energy === undefined ? null : skillObj.energy,
    energyLimit: skillObj.energyLimit === undefined ? null : skillObj.energyLimit,
    icon: skillObj.icon || null,
    paramsRaw: params.slice(),
    hits: hits,
    uniqueHitDamageIds: uniqueHitIds,
    duplicateHitDamageIds: dupHitIds,
    otherParams: otherParams,
    repeatHints: Object.keys(hintMap).map(function (k) { return hintMap[k]; }),
    warnings: warnings
  };
}

// ---- 角色入口 ----
function buildCharacterHits(charRaw, opts) {
  // 允许传 character.json 的键（数字/数字字符串）
  if (typeof charRaw === 'number' || (typeof charRaw === 'string' && !charRaw.normalAtk)) {
    const all = loadCharacters(opts && opts.characterFile);
    const picked = all[String(charRaw)];
    if (picked) charRaw = picked;
  }
  if (!charRaw || typeof charRaw !== 'object' || charRaw.normalAtk === undefined && charRaw.skill === undefined) {
    throw new TypeError('buildCharacterHits(charRaw): 需要 character.json 中单个角色对象（或数字 id）');
  }
  const skills = {};
  const warnings = [];
  SLOT_KEYS.forEach(function (slot) {
    const v = charRaw[slot];
    if (!v) { skills[slot] = null; warnings.push({ code: 'SLOT_MISSING', slot: slot, message: '角色缺少 ' + slot }); return; }
    const sk = buildSkillHits(v, slot, opts);
    skills[slot] = sk;
    (sk.warnings || []).forEach(function (w) { warnings.push(Object.assign({ slot: slot, skillId: sk.skillId }, w)); });
  });
  const elKey = charRaw.element || null;
  let elCode = null;
  Object.keys(ENUMS.element).forEach(function (c) { if (elKey && ENUMS.element[c].key === elKey) elCode = Number(c); });
  return {
    id: charRaw.id === undefined ? null : charRaw.id,
    name: charRaw.name || null, nameCN: charRaw.nameCN || null,
    element: elKey ? { code: elCode, key: elKey, zh: elCode && ENUMS.element[elCode] ? ENUMS.element[elCode].zh : null } : null,
    skills: skills,
    warnings: warnings
  };
}

// ---- 全量审计（给自测 / 文档用）----
function auditCharacters(chars, opts) {
  const t = loadTables(opts);
  const HD = t.HD, SK = t.SK;
  const charsObj = chars || loadCharacters(opts && opts.characterFile);
  const inv = { characters: 0, slots: 0, slotsWithSkillRow: 0, tipsTotal: 0, tipHits: 0,
    resolvedHits: 0, unresolvedHits: 0, curveMatches: 0, curveMismatches: [], orderMismatches: [],
    elementMatches: 0, elementMismatches: [], energyMatches: 0, energyMismatches: [],
    skillRowMissing: [], duplicateHitIdSlots: [], sparseParamSlots: [], skillIdMismatchOccurrences: 0,
    linkedWithUndefinedSkillId: 0, unresolved: [], marksOnUpgradeCurve: 0, marksOnSkillCurve: 0,
    hitsOnSkillCurve: 0, hitsOnUpgradeCurve: 0, effectTypeCounts: {}, damageTypeCounts: {}, damageBonusTypeCounts: {} };
  const uniqueIds = new Set();
  const undefinedSkillUnique = new Set();
  const elemCode = {};
  Object.keys(ENUMS.element).forEach(function (c) { if (ENUMS.element[c].key) elemCode[ENUMS.element[c].key] = Number(c); });
  const energyRe = /\(([0-9.]+)e, from /;
  Object.keys(charsObj).forEach(function (cid) {
    const c = charsObj[cid]; inv.characters++;
    SLOT_KEYS.forEach(function (slot) {
      const v = c[slot]; if (!v) return; inv.slots++;
      const skillId = v.id; const row = SK[String(skillId)];
      if (row) inv.slotsWithSkillRow++; else inv.skillRowMissing.push(cid + '/' + slot + ':' + skillId);
      const params = Array.isArray(v.params) ? v.params : [];
      const tips = Array.isArray(v.paramsTooltips) ? v.paramsTooltips : [];
      inv.tipsTotal += tips.length;
      if (row) {
        const keys = Object.keys(row).filter(function (k) { return /^Param\d+$/.test(k); });
        if (keys.length !== params.length) inv.sparseParamSlots.push({ char: cid, slot: slot, skillId: skillId, rowParams: keys.length, paramsLen: params.length });
      }
      const idCount = {};
      for (let i = 0; i < Math.max(params.length, tips.length); i++) {
        const tip = tips[i] || {}; const paramRaw = params[i]; const paramKey = 'Param' + (i + 1);
        if (tip.hitDamageId !== undefined && tip.hitDamageId !== null) {
          inv.tipHits++;
          const id = String(tip.hitDamageId); const h = HD[id];
          if (!h) { inv.unresolvedHits++; inv.unresolved.push({ char: cid, slot: slot, paramKey: paramKey, id: id, source: 'tooltip' }); continue; }
          inv.resolvedHits++; uniqueIds.add(id);
          idCount[id] = (idCount[id] || 0) + 1;
          const curve = decodeCurve(h);
          const formatted = curve.percentByLevel.map(function (p) { return String(p) + '%'; }).join('/');
          if (formatted === String(paramRaw)) inv.curveMatches++; else inv.curveMismatches.push({ char: cid, slot: slot, paramKey: paramKey, id: id, expected: formatted, got: String(paramRaw) });
          if (row && row[paramKey] != null && String(row[paramKey]).indexOf('HitDamage') === 0) {
            if (String(row[paramKey]).split(',')[2].trim() !== id) inv.orderMismatches.push({ char: cid, slot: slot, paramKey: paramKey, skillRef: row[paramKey], tipId: id });
          }
          if (elemCode[c.element] === h.ElementType) inv.elementMatches++; else inv.elementMismatches.push({ char: cid, slot: slot, id: id, charElement: c.element, elementType: h.ElementType });
          const m = energyRe.exec(tip.damageType || '');
          if (m && h.EnergyCharge !== undefined) {
            if (Math.abs(Number(m[1]) - h.EnergyCharge / 10000) < 1e-6) inv.energyMatches++; else inv.energyMismatches.push({ char: cid, slot: slot, id: id, text: m[1], charge: h.EnergyCharge });
          }
          if (h.SkillId === undefined) { inv.linkedWithUndefinedSkillId++; undefinedSkillUnique.add(id); }
          else if (h.SkillId !== skillId) inv.skillIdMismatchOccurrences++;
          inv.damageTypeCounts[h.DamageType] = (inv.damageTypeCounts[h.DamageType] || 0) + 1;
          inv.effectTypeCounts[h.EffectType] = (inv.effectTypeCounts[h.EffectType] || 0) + 1;
          inv.damageBonusTypeCounts[h.DamageBonusType] = (inv.damageBonusTypeCounts[h.DamageBonusType] || 0) + 1;
          if (h.levelTypeData === 4) { inv.hitsOnUpgradeCurve++; if (h.DamageType === 5) inv.marksOnUpgradeCurve++; }
          if (h.levelTypeData === 3) { inv.hitsOnSkillCurve++; if (h.DamageType === 5) inv.marksOnSkillCurve++; }
        } else if (typeof paramRaw === 'string' && /^HitDamage\s*,/.test(paramRaw.trim())) {
          inv.unresolvedHits++;
          const rawId = paramRaw.split(',')[2];
          inv.unresolved.push({ char: cid, slot: slot, paramKey: paramKey, id: rawId ? rawId.trim() : null, source: 'paramRaw', raw: paramRaw });
        }
      }
      Object.keys(idCount).forEach(function (id) { if (idCount[id] > 1) inv.duplicateHitIdSlots.push({ char: cid, slot: slot, id: Number(id), times: idCount[id] }); });
    });
  });
  inv.uniqueResolvedHitIds = uniqueIds.size;
  inv.uniqueLinkedWithUndefinedSkillId = undefinedSkillUnique.size;
  const charSkillIds = new Set();
  Object.keys(charsObj).forEach(function (cid) { SLOT_KEYS.forEach(function (s) { if (charsObj[cid][s]) charSkillIds.add(charsObj[cid][s].id); }); });
  let withSkillInChar = 0, orphan = 0; const orphanByDt = {};
  Object.keys(HD).forEach(function (id) {
    const h = HD[id];
    if (h.SkillId !== undefined && charSkillIds.has(h.SkillId)) {
      withSkillInChar++;
      if (!uniqueIds.has(id)) { orphan++; orphanByDt[h.DamageType] = (orphanByDt[h.DamageType] || 0) + 1; }
    }
  });
  inv.hdRowsWithSkillIdInCharacterSkills = withSkillInChar;
  inv.unreferencedOrphanRows = orphan;
  inv.orphanByDamageType = orphanByDt;
  return inv;
}

module.exports = {
  SLOT_KEYS: SLOT_KEYS,
  SLOT_LABELS: SLOT_LABELS,
  ENUMS: ENUMS,
  loadTables: loadTables,
  resetCache: resetCache,
  loadCharacters: loadCharacters,
  getHitDamage: getHitDamage,
  getSkillRow: getSkillRow,
  extractRepeatHints: extractRepeatHints,
  formatPercentCurve: formatPercentCurve,
  buildSkillHits: buildSkillHits,
  buildCharacterHits: buildCharacterHits,
  auditCharacters: auditCharacters
};

// ---- 自测（node tools/dps-hit-lib.js）----
if (require.main === module) {
  const assert = require('assert');
  const chars = loadCharacters();
  const audit = auditCharacters(chars);
  console.log('== 全量核对 ==');
  console.log('角色 ' + audit.characters + ' / 技能槽 ' + audit.slots + '（有 Skill 行 ' + audit.slotsWithSkillRow + '）');
  console.log('tooltip 总数 ' + audit.tipsTotal + '，其中带 hitDamageId ' + audit.tipHits);
  console.log('已解析命中 ' + audit.resolvedHits + '，曲线与 params 文本一致 ' + audit.curveMatches + '，不一致 ' + audit.curveMismatches.length);
  console.log('Skill.ParamN -> hitId 顺序不一致 ' + audit.orderMismatches.length + '；元素不一致 ' + audit.elementMismatches.length + '；能量文本不一致 ' + audit.energyMismatches.length + '（其中可比 ' + audit.energyMatches + '）');
  console.log('未解析引用 ' + audit.unresolvedHits + '：' + audit.unresolved.map(function (u) { return u.char + '/' + u.slot + '/' + u.paramKey + '->' + u.id; }).join('，'));
  console.log('DamageType 分布(按出现次数) ' + JSON.stringify(audit.damageTypeCounts));
  console.log('EffectType 分布 ' + JSON.stringify(audit.effectTypeCounts) + '；DamageBonusType 分布 ' + JSON.stringify(audit.damageBonusTypeCounts));
  console.log('levelTypeData=3 命中 ' + audit.hitsOnSkillCurve + '（其中印记 ' + audit.marksOnSkillCurve + '）；levelTypeData=4 命中 ' + audit.hitsOnUpgradeCurve + '（印记 ' + audit.marksOnUpgradeCurve + '）');
  console.log('SkillId 指向别的技能的出现次数 ' + audit.skillIdMismatchOccurrences + '；唯一命中 Id ' + audit.uniqueResolvedHitIds + '；唯一命中中无 SkillId 的 ' + audit.uniqueLinkedWithUndefinedSkillId + '（出现次数 ' + audit.linkedWithUndefinedSkillId + '）');
  console.log('重复同一 hitId 的槽 ' + JSON.stringify(audit.duplicateHitIdSlots));
  console.log('Skill.ParamN 少于 params 的槽 ' + JSON.stringify(audit.sparseParamSlots));
  console.log('HitDamage 孤儿行（SkillId 属角色技能但未被引用）' + audit.unreferencedOrphanRows + ' / ' + audit.hdRowsWithSkillIdInCharacterSkills + '，按类型 ' + JSON.stringify(audit.orphanByDamageType));

  // 断言：关键事实
  assert.strictEqual(audit.characters, 44);
  assert.strictEqual(audit.tipsTotal, 674);
  assert.strictEqual(audit.tipHits, 520);
  assert.strictEqual(audit.resolvedHits, 520);
  assert.strictEqual(audit.curveMatches, 520);
  assert.strictEqual(audit.unresolvedHits, 3);
  assert.strictEqual(audit.elementMismatches.length, 0);
  assert.strictEqual(audit.orderMismatches.length, 0);

  console.log('');
  console.log('== 样例：Amber(103) ==');
  const amber = buildCharacterHits(chars['103']);
  SLOT_KEYS.forEach(function (slot) {
    const sk = amber.skills[slot];
    console.log('[' + sk.label + '] ' + sk.name + ' skill=' + sk.skillId);
    sk.hits.forEach(function (h) {
      console.log('  ' + h.paramKey + ' hit=' + h.hitDamageId + ' ' + (h.damageType ? h.damageType.key + '/' + h.damageType.zh : '?') + ' ' +
        (h.element ? h.element.key + '/' + h.element.zh : '?') + ' ' + h.levelType.scale + ' Lv1=' + h.percentByLevel[0] + '% Lv' + h.levelCount + '=' + h.percentByLevel[h.percentByLevel.length - 1] + '%' +
        (h.repeatFromDesc != null ? ' x' + h.repeatFromDesc : '') + (h.energyGain != null ? ' +' + h.energyGain + ' 能量' : ''));
    });
  });
  assert.strictEqual(amber.skills.normalAtk.hits[0].hitDamageId, 103100001);
  assert.strictEqual(amber.skills.normalAtk.hits[0].damageType.code, 1);
  assert.strictEqual(amber.skills.normalAtk.hits[0].element.code, 2);
  assert.strictEqual(amber.skills.normalAtk.hits[0].percentByLevel[0], 9.9);
  assert.strictEqual(amber.skills.normalAtk.hits[0].percentByLevel[12], 25.7);
  assert.strictEqual(amber.skills.skill.hits[0].repeatFromDesc, 2);
  assert.strictEqual(amber.skills.skill.hits[1].repeatFromDesc, 4);
  assert.strictEqual(amber.skills.skill.hits[2].levelType.scale, 'upgrade');
  assert.strictEqual(amber.skills.skill.hits[2].levelCount, 9);

  console.log('');
  console.log('== 样例：Karin/花铃(157) —— 跨类型 + 共享印记 ==');
  const karin = buildCharacterHits(chars['157']);
  SLOT_KEYS.forEach(function (slot) {
    const sk = karin.skills[slot];
    console.log('[' + sk.label + '] ' + sk.name + '：' + sk.hits.map(function (h) {
      return h.paramKey + '(' + h.hitDamageId + ') ' + h.damageType.key + '/' + h.element.zh + ' ' + h.levelCount + '档 Lv1=' + h.percentByLevel[0] + '%' + (h.repeatFromDesc != null ? ' x' + h.repeatFromDesc : '');
    }).join('； '));
  });
  assert.strictEqual(karin.skills.skill.hits[1].damageType.code, 3);

  console.log('');
  console.log('== 样例：Firstlight Noya/源初尘沙(162) —— DamageBonusType=3（最大生命推断）==');
  const noya = buildCharacterHits(chars['162']);
  SLOT_KEYS.forEach(function (slot) {
    const sk = noya.skills[slot];
    console.log('[' + sk.label + '] ' + sk.name + '：' + sk.hits.map(function (h) {
      return h.paramKey + '(' + h.hitDamageId + ') ' + h.damageType.key + ' bonus=' + h.damageBonusType.key + (h.damageBonusType.inferred ? '(推断)' : '') + ' Lv1=' + h.percentByLevel[0] + '%' + (h.repeatFromDesc != null ? ' x' + h.repeatFromDesc : '');
    }).join('； '));
  });
  assert.ok(noya.skills.normalAtk.hits.every(function (h) { return h.damageBonusType.code === 3; }));

  console.log('');
  console.log('== 样例：Chixia(141) 绝招 —— 3 个引用里 2 个缺 HitDamage 行 ==');
  const chixia = buildCharacterHits(chars['141']);
  chixia.skills.ultimate.hits.forEach(function (h) {
    console.log('  ' + h.paramKey + ' hit=' + h.hitDamageId + ' missing=' + h.missing + (h.missing ? ' raw=' + h.rawReference : ' ' + h.damageType.key + ' ' + h.percentByLevel[0] + '%~' + h.percentByLevel[h.percentByLevel.length - 1] + '%'));
  });
  assert.strictEqual(chixia.skills.ultimate.hits.filter(function (h) { return h.missing; }).length, 2);

  console.log('');
  console.log('== 样例：Donna(130) 主控 —— 同一 hitId 出现两次 ==');
  const donna = buildCharacterHits(chars['130']);
  console.log('  hits=' + donna.skills.skill.hits.map(function (h) { return h.paramKey + ':' + h.hitDamageId; }).join(', ') + '，unique=' + donna.skills.skill.uniqueHitDamageIds.join(',') + '，duplicate=' + donna.skills.skill.duplicateHitDamageIds.join(','));
  assert.deepStrictEqual(donna.skills.skill.duplicateHitDamageIds, [130310003]);
  console.log('');
  console.log('自测全部通过。');
}
