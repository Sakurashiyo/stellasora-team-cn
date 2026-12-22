/**
 * dps.js —— 配队「打桩 · 理论伤害期望」计算器（第一版简化模型）
 *
 * 默认值来自配队本身：3 名旅人 + 队伍潜能（固定） + 推荐秘纹；
 * 技能等级 / 纹章 按配队流派（tags.style）匹配 char-builds / char-emblems 的对应方案。
 * 用户在本机的调整只写入 localStorage（ss_dps_v1），不会改动网页默认数据。
 *
 * 公式（v1，基于社区公开的公式框架）：
 *   单次期望 = 局内攻击 × 技能倍率 × (1 + 元素增伤 + 类型增伤) × 暴击期望
 *   暴击期望 = 1 + min(100%, 5% + 纹章暴击率) × (150% + 纹章暴击伤害)
 *   局内攻击 = (角色基础攻击 + 纹章固定攻击) × (1 + 纹章攻击%)
 *   每秒倍率按一套固定输出节奏折算：普攻 1 套 / 3 秒，主控 1 次 / 8 秒，援护 1 次 / 15 秒，绝招 1 次 / 30 秒
 *   队伍 DPS = 3 人相加；1 分钟 = DPS × 60；3 分钟 = DPS × 180
 * 暂未计入（v1）：秘纹主属性 / 音符 / 协奏效果、敌方防御与抗性（防御区按 1 处理）、除纹章与部分潜能外的其他增益。
 */
(function () {
  'use strict';
  var LS_KEY = 'ss_dps_v1';
  var SK = ['normal', 'main', 'support', 'ult'];
  var SK_LABEL = { normal: '普攻', main: '主控', support: '援护', ult: '绝招' };
  var ROT = { normal: 3, main: 8, support: 15, ult: 30 };   // 秒 / 次
  var BASE_CRIT = 0.05, BASE_CRIT_DMG = 1.5, BASE_ATK = 0;

  function all() { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveAll(m) { try { localStorage.setItem(LS_KEY, JSON.stringify(m)); } catch (e) {} }
  function getSaved(teamId) { var m = all(); return m[teamId] || null; }
  function setSaved(teamId, st) { var m = all(); m[teamId] = st; saveAll(m); }
  function clearSaved(teamId) { var m = all(); delete m[teamId]; saveAll(m); }

  function toNum(v) { var n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; }
  function pct(v) { var s = String(v); var n = parseFloat(s); if (!isFinite(n)) return 0; return s.indexOf('%') >= 0 ? n / 100 : n; }
  function findChar(id) { var a = (DATA.characters || []); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function findPattern(id) { var a = (DATA.patterns || []); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function fmt(n) {
    if (!isFinite(n)) return '—';
    if (n >= 1e8) return (n / 1e8).toFixed(2) + ' 亿';
    if (n >= 1e4) return (n / 1e4).toFixed(1) + ' 万';
    return Math.round(n).toLocaleString('zh-CN');
  }
  function styleKeys(style) {
    return ({ '普攻流': ['普攻'], '技伤流': ['技伤', '主控'], '绝招流': ['绝招'], '印记流': ['印记'], '仆从流': ['仆从', '召唤'], '混伤流': ['混伤', '主控'] })[style] || [];
  }

  // ---- 默认状态：来自配队（技能 / 纹章按流派匹配） ----
  function defaultsFor(team) {
    var style = (team.tags || {}).style || '';
    var keys = styleKeys(style);
    var st = { def: 500, chars: {}, pots: [], main: (team.mainPatterns || []).filter(Boolean).slice(0, 3), sub: (team.subPatterns || []).filter(Boolean).slice(0, 3) };
    (team.chars || []).forEach(function (cid) {
      var char = findChar(cid); if (!char) return;
      var builds = (DATA.charBuilds && DATA.charBuilds.builds && DATA.charBuilds.builds[char.id]) || [];
      var b = builds.filter(function (x) { return keys.some(function (k) { return (x.name || '').indexOf(k) >= 0; }); })[0] || null;
      var skills = { normal: 1, main: 1, support: 1, ult: 1 };
      if (b && b.skills) SK.forEach(function (k) { if (b.skills[k]) skills[k] = b.skills[k]; });
      var cfgs = (DATA.charEmblems && DATA.charEmblems.emblems && DATA.charEmblems.emblems[char.id]) || [];
      var ci = -1;
      for (var j = 0; j < cfgs.length; j++) { if (keys.some(function (k) { return (cfgs[j].name || '').indexOf(k) >= 0; })) { ci = j; break; } }
      // 三个人的纹章都要带上：流派匹配不到时，按站位（主控 / 后排援护）挑一套推荐；再没有就用该角色的第一套推荐
      if (ci < 0 && cfgs.length) {
        var idxInTeam = (team.chars || []).indexOf(cid);
        var posKeys = idxInTeam === 0 ? ['主控', '前台', '前排', '站场'] : ['后排', '后台', '援护', '辅助'];
        for (var j2 = 0; j2 < cfgs.length; j2++) { if (posKeys.some(function (k) { return (cfgs[j2].name || '').indexOf(k) >= 0; })) { ci = j2; break; } }
        if (ci < 0) ci = 0;
      }
      st.chars[char.id] = { level: 90, skills: skills, emblemCfg: ci, emblemLv: 'lv90' };
    });
    var rawPots = team.pots || [];
    st.pots = rawPots.map(function (p) { return Object.assign({}, p || {}); });
    return st;
  }
  function mergedState(team) {
    var def = defaultsFor(team);
    var saved = getSaved(team.id);
    if (!saved) return def;
    var out = { def: (saved.def !== undefined && saved.def !== null && saved.def !== '') ? Number(saved.def) : 500, chars: {}, pots: saved.pots || def.pots, main: saved.main || def.main, sub: saved.sub || def.sub };
    Object.keys(def.chars).forEach(function (cid) {
      var d = def.chars[cid], s = (saved.chars || {})[cid] || {};
      out.chars[cid] = {
        level: Number(s.level) || d.level,
        skills: Object.assign({}, d.skills, s.skills || {}),
        emblemCfg: (s.emblemCfg !== undefined ? Number(s.emblemCfg) : d.emblemCfg),
        emblemLv: s.emblemLv || d.emblemLv
      };
    });
    return out;
  }

  // ---- 数据读取：攻击 / 技能倍率 ----
  function charAtkAt(char, level) {
    var rows = (DATA.charStats || {})[char.id] || [];
    var best = null;
    for (var i = 0; i < rows.length; i++) { var r = rows[i]; if (r && Number(r[0]) <= level) best = r; }
    if (!best && rows.length) best = rows[0];
    return best ? (Number(best[2]) || 0) : 0;
  }
  function skillMult(char, key, lv) {
    var sk = (DATA.charSkills || {})[char.id] || {};
    var s = sk[key]; if (!s || !s.params) return 0;
    var idx = Math.max(0, Math.min((Number(lv) || 1) - 1, 30));
    var total = 0;
    s.params.forEach(function (arr) {
      if (!Array.isArray(arr) || !arr.length) return;
      var raw = String(arr[Math.min(idx, arr.length - 1)]);
      if (raw.indexOf('%') < 0) return;               // 只统计百分比倍率，裸数字是次数/秒数等，不能当倍率
      var v = pct(raw);
      if (isFinite(v) && v > 0 && v < 50) total += v; // 过滤离谱值
    });
    return total;
  }

  // ---- 加成：纹章 ----
  function emblemBonuses(char, cfg, lvKey, acc) {
    var attrs = (DATA.emblems && DATA.emblems.attrs) || [];
    // 一整套纹章 = Lv70 / Lv80 / Lv90 三档共 9 个纹章，全部属性都要计入（不是只算当前选中的那一档）
    var entries = [];
    if (cfg && cfg.levels) {
      ['lv70', 'lv80', 'lv90'].forEach(function (kLv) {
        (cfg.levels[kLv] || []).forEach(function (x) { entries.push(x); });
      });
    }
    entries.forEach(function (e) {
      if (!e || !e.id) return;
      if (e.id === 'potential') {   // 潜能类纹章：给对应潜能加等级（在下面按潜能逐级加成里生效）
        acc.potAdd = acc.potAdd || {}; acc.potAdd[e.pot] = (acc.potAdd[e.pot] || 0) + (Number(e.lv) || 0); return;
      }
      var a = null; for (var i = 0; i < attrs.length; i++) if (attrs[i].id === e.id) { a = attrs[i]; break; }
      if (!a) return;
      var vals = a.values || []; if (!vals.length) return;
      var val = vals[Math.max(0, Math.min((Number(e.tier) || 1) - 1, vals.length - 1))];
      var n = toNum(val); if (!n) return;
      switch (e.id) {
        case 'atk': acc.atkFlat += n; break;
        case 'atk-pct': acc.atkPct += n / 100; break;
        case 'crit-rate': acc.critRate += n / 100; break;
        case 'crit-dmg': acc.critDmg += n / 100; break;
        case 'skill-dmg': acc.skill += n / 100; break;
        case 'ultimate-dmg': acc.ult += n / 100; break;
        case 'minion-dmg': acc.minion += n / 100; break;
        case 'auto-attack-dmg': acc.normal += n / 100; break;
        case 'elemental-dmg': acc.elemental += n / 100; break;
        case 'elemental-pen': acc.pen += n; break;
        case 'mark-dmg': acc.mark += n / 100; break;
        case 'hp': acc.hpFlat += n; break;
        case 'hp-pct': acc.hpPct += n / 100; break;
        case 'main-skill': acc.skillAdd = acc.skillAdd || {}; acc.skillAdd.main = (acc.skillAdd.main || 0) + (Number(e.tier) || 0); break;
        case 'support-skill': acc.skillAdd = acc.skillAdd || {}; acc.skillAdd.support = (acc.skillAdd.support || 0) + (Number(e.tier) || 0); break;
        case 'ultimate': acc.skillAdd = acc.skillAdd || {}; acc.skillAdd.ult = (acc.skillAdd.ult || 0) + (Number(e.tier) || 0); break;
        case 'auto-attack': acc.skillAdd = acc.skillAdd || {}; acc.skillAdd.normal = (acc.skillAdd.normal || 0) + (Number(e.tier) || 0); break;
      }
    });
  }
  // ---- 加成：潜能里能识别出的增伤标签（Skill DMG / Umbra DMG / Minion DMG …） ----
  var POT_LABELS = { 'Skill DMG': 'skill', 'Ultimate DMG': 'ult', 'Minion DMG': 'minion', 'Auto Attack DMG': 'normal', 'Normal Attack DMG': 'normal', 'Elemental DMG': 'elemental', 'Umbra DMG': 'elemental', 'Lux DMG': 'elemental', 'Aqua DMG': 'elemental', 'Ignis DMG': 'elemental', 'Ventus DMG': 'elemental', 'Terra DMG': 'elemental' };
  function potentialBonuses(char, pots, acc) {
    var pl = (DATA.potentialLevels || {})[char.id] || {};
    (char.potentials || []).forEach(function (p) {
      var lv = Number(pots[p.name] || 0); if (!lv) return;
      var row = pl[p.potId]; if (!row || !row.params) return;
      var params = row.params;
      for (var i = 0; i < params.length; i++) {
        var lab = (params[i] && params[i].length === 1) ? String(params[i][0]) : '';
        var key = POT_LABELS[lab]; if (!key || !params[i + 1]) continue;
        var arr = params[i + 1]; if (!arr.length) continue;
        var rawVal = String(arr[Math.max(0, Math.min(lv - 1, arr.length - 1))]);
        if (rawVal.indexOf('%') < 0) continue;          // 只认百分比数值，跳过脚本参数等脏数据
        var v = toNum(rawVal);
        if (isFinite(v) && v > 0 && v < 500) acc[key] += v / 100;
      }
    });
  }

  function charBaseStats(char, level) {
    var out = { atk: 0, hp: 0, critRate: 0.05, critDmg: 1.5, cd: { main: 0, support: 0, ult: 0 } };
    var dd = (DATA.dpsData && DATA.dpsData.chars && DATA.dpsData.chars[char.id]) || null;
    if (dd && dd.stats && dd.stats.length) {
      var best = null;
      for (var i = 0; i < dd.stats.length; i++) { var r = dd.stats[i]; if (r && Number(r[0]) <= level) best = r; }
      if (!best) best = dd.stats[0];
      out.atk = Number(best[1]) || 0;
      out.hp = Number(best[4]) || 0;
      out.critRate = Number(best[2]) || 0.05;
      out.critDmg = Number(best[3]) || 1.5;
      if (dd.cd) { out.cd.main = Number(dd.cd.main) || 0; out.cd.support = Number(dd.cd.support) || 0; out.cd.ult = Number(dd.cd.ult) || 0; }
      return out;
    }
    out.atk = charAtkAt(char, level);
    return out;
  }

  function compute(team, st) {
    var total = 0; var rows = [];
    // 秘纹：默认 80 级、1 阶（模型最高配置 01 = 0 命角色、1 阶秘纹）
    var PAT_LEVEL = 80;
    var patAtk = 0, patElem = 0, patSkill = 0, patUlt = 0, patNormal = 0, patAtkPct = 0;
    ((st.main || []).concat(st.sub || [])).filter(Boolean).forEach(function (pid) {
      var ds = (DATA.discSkills || {})[pid]; if (!ds) return;
      var rows0 = ds.stat || [];
      if (!rows0.length) return;
      var row = rows0[Math.min(PAT_LEVEL - 1, rows0.length - 1)] || [];
      var keys0 = ds.statKeys || [];
      if ((keys0[0] || 'ATK') === 'ATK') patAtk += Number(row[0]) || 0;   // 第一条永远是 ATK
      var raw2 = String(row[1] == null ? '' : row[1]);
      if (raw2.indexOf('%') >= 0) {
        var k2 = String(keys0[1] || '');
        var v2 = Number(raw2.replace(/[^0-9.-]/g, '')) / 100;
        if (k2 === 'Skill DMG') patSkill += v2;
        else if (k2 === 'Ultimate DMG') patUlt += v2;
        else if (k2 === 'Normal Attack DMG') patNormal += v2;
        else if (/DMG/i.test(k2)) patElem += v2;   // Ignis / Aqua / Ventus / Terra / Lux / Umbra DMG
      }
      // 阶数：活动 5 星秘纹 / 4 星 / 3 星 → 6 阶（满阶）；其余 5 星（专属秘纹等）→ 1 阶
      var info = (DATA.dpsData && DATA.dpsData.patterns && DATA.dpsData.patterns[pid]) || {};
      var star = Number(info.star) || 0;
      var stage = ((star > 0 && star < 5) || info.event) ? 6 : 1;
      if (stage >= 2) { var dA = ds.dupeAtk || []; if (dA[stage - 2] !== undefined) patAtk += Number(dA[stage - 2]) || 0; }
      // 秘纹「主调」第一段效果（全队 / 队伍无条件类）：用当前阶数对应的 {1} 数值
      if (info.mainEff && info.mainEff.desc && info.mainEff.params) {
        var pStage = String(info.mainEff.params).split('/');
        var pVals = String(pStage[Math.min(stage - 1, pStage.length - 1)] || '').split(',');
        var pDesc = String(info.mainEff.desc).replace(/<[^>]+>/g, '');
        var firstPart = pDesc.split(String.fromCharCode(11))[0] || '';
        var pv = parseFloat(pVals[0]);
        if (isFinite(pv)) {
          if (/攻击力提升/.test(firstPart) && /(队伍中|全队)/.test(firstPart)) patAtkPct += pv / 100;
          else if (/伤害提升/.test(firstPart) && /(全队|队伍中)/.test(firstPart)) {
            if (/技能伤害/.test(firstPart)) patSkill += pv / 100;
            else if (/绝招伤害/.test(firstPart)) patUlt += pv / 100;
            else if (/普攻伤害/.test(firstPart)) patNormal += pv / 100;
            else if (/(系|属性)伤害/.test(firstPart)) patElem += pv / 100;
          }
        }
      }
    });
    // v4：音符（只统计辅位秘纹的 supportNote，默认 80 级 → 阶段 8；1 个音符 = 1 级）
    var NOTE_STAT = { 'Melody of Pummel': ['atkPct', 0.003], 'Melody of Luck': ['critRate', 0.001], 'Melody of Burst': ['critDmg', 0.0046], 'Melody of Stamina': ['hpPct', 0.003], 'Melody of Focus': ['normal', 0.012], 'Melody of Skill': ['skill', 0.0046], 'Melody of Ultimate': ['ult', 0.01], 'Melody of Aqua': ['elem:water', 0.003], 'Melody of Ignis': ['elem:fire', 0.003], 'Melody of Ventus': ['elem:wind', 0.003], 'Melody of Terra': ['elem:earth', 0.003], 'Melody of Lux': ['elem:light', 0.003], 'Melody of Umbra': ['elem:dark', 0.003] };
    var noteAcc = { atkPct: 0, hpPct: 0, critRate: 0, critDmg: 0, normal: 0, skill: 0, ult: 0 };
    var elemNotes = { water: 0, fire: 0, wind: 0, earth: 0, light: 0, dark: 0 };
    (st.sub || []).forEach(function (pid) {
      var dsN = (DATA.discSkills || {})[pid]; if (!dsN || !dsN.supportNote) return;
      var rowN = dsN.supportNote[8]; if (!rowN) return;
      Object.keys(rowN).forEach(function (mel) {
        var defN = NOTE_STAT[mel]; if (!defN) return;
        var cntN = Math.min(99, Number(rowN[mel]) || 0);
        if (defN[0].indexOf('elem:') === 0) elemNotes[defN[0].slice(5)] += cntN * defN[1];
        else noteAcc[defN[0]] += cntN * defN[1];
      });
    });
    // v6：协奏（副调）——按队内初始音符计数判断每条协奏的激活等级
    var NOTE_ID = { 'Melody of Pummel': '90011', 'Melody of Luck': '90012', 'Melody of Burst': '90013', 'Melody of Stamina': '90014', 'Melody of Focus': '90015', 'Melody of Skill': '90016', 'Melody of Ultimate': '90017', 'Melody of Aqua': '90018', 'Melody of Ignis': '90019', 'Melody of Ventus': '90020', 'Melody of Terra': '90021', 'Melody of Lux': '90022', 'Melody of Umbra': '90023' };
    var teamNotes = {};
    (st.sub || []).forEach(function (pid) { var dsS = (DATA.discSkills || {})[pid]; if (!dsS || !dsS.supportNote) return; var rw = dsS.supportNote[8]; if (!rw) return; Object.keys(rw).forEach(function (mel) { var idN = NOTE_ID[mel]; if (!idN) return; teamNotes[idN] = (teamNotes[idN] || 0) + (Number(rw[mel]) || 0); }); });
    var secActive = [];
    (st.main || []).forEach(function (pid) { var info = (DATA.dpsData && DATA.dpsData.patterns && DATA.dpsData.patterns[pid]); if (!info || !info.sec) return; ['h1', 'h2'].forEach(function (hk) { var sec = info.sec[hk]; if (!sec || !sec.reqs) return; var lvl = 0; for (var li = 0; li < sec.reqs.length; li++) { var req = sec.reqs[li] || {}; var ok = true; Object.keys(req).forEach(function (k) { if ((teamNotes[k] || 0) < Number(req[k])) ok = false; }); if (ok) lvl = li + 1; } if (lvl > 0) secActive.push({ pid: pid, hk: hk, lvl: lvl, effects: sec.effects }); }); });
    var def = (st.def === undefined || st.def === null || st.def === '') ? 500 : Math.max(0, Number(st.def) || 0);
    var defFactor = def > 0 ? Math.max(0, (3000 - def) / (3000 + 4 * def)) : 1;   // 防御区：(3000-x)/(3000+4x)
    (team.chars || []).forEach(function (cid, i) {
      var char = findChar(cid); if (!char) return;
      var cs = (st.chars || {})[char.id] || {};
      var lvl = Math.max(1, Math.min(90, Number(cs.level) || 90));
      var bs = charBaseStats(char, lvl);
      var acc = { atkFlat: 0, atkPct: 0, hpFlat: 0, hpPct: 0, critRate: 0, critDmg: 0, skill: 0, ult: 0, minion: 0, normal: 0, mark: 0, elemental: 0 };
      var cfgs = (DATA.charEmblems && DATA.charEmblems.emblems && DATA.charEmblems.emblems[char.id]) || [];
      var cfgIdx = (cs.emblemCfg === undefined || cs.emblemCfg === null || cs.emblemCfg === '') ? 0 : Number(cs.emblemCfg);
      var cfg = (cfgIdx >= 0 && cfgs[cfgIdx]) ? cfgs[cfgIdx] : null;   // -1 = 明确不使用纹章，不再偷偷回退到第一套
      if (cfg) emblemBonuses(char, cfg, cs.emblemLv || 'lv90', acc);
      // v5：用 fx 库解码出的潜能逐级加成 + 天赋静态加成（没有数据时退回旧启发式）
      var pfx = (DATA.dpsData && DATA.dpsData.chars && DATA.dpsData.chars[char.id]) || {};
      var addFx = function (src) {
        if (!src) return;
        ['atkFlat','atkPct','hpFlat','hpPct','critRate','critDmg','skill','ult','minion','normal','mark','elemental','skillCritRate','skillCritDmg','ultCritRate','ultCritDmg','normalCritRate','normalCritDmg','markCritRate','markCritDmg','minionCritRate','minionCritDmg','dmgMultiplier','allDmg'].forEach(function (k) { if (typeof src[k] === 'number' && isFinite(src[k])) acc[k] = (acc[k] || 0) + src[k]; });
        if (typeof src.elementPen === 'number') acc.pen = (acc.pen || 0) + src.elementPen;
        if (typeof src.vulnSum === 'number') acc.vulnSum = (acc.vulnSum || 0) + src.vulnSum;
        if (typeof src.atkSpeed === 'number') acc.atkSpeed = (acc.atkSpeed || 0) + src.atkSpeed;
      };
      addFx(pfx.talentAcc);
      // 纹章里的「潜能类」纹章会给对应潜能加等级：底数取队伍潜能等级，再加上纹章加的级数
      if (pfx.potFx) {
        var potsEff = {};
        if (st.pots && st.pots[i]) Object.keys(st.pots[i]).forEach(function (nm) { potsEff[nm] = Number(st.pots[i][nm]) || 0; });
        if (acc.potAdd) Object.keys(acc.potAdd).forEach(function (nm) { potsEff[nm] = (potsEff[nm] || 0) + (Number(acc.potAdd[nm]) || 0); });
        Object.keys(potsEff).forEach(function (nm) {
          var baseLv = Number((st.pots && st.pots[i] && st.pots[i][nm]) || 0);
          var addLv = Number((acc.potAdd && acc.potAdd[nm]) || 0);
          if (!baseLv && !addLv) return;
          var pot = null; for (var pi = 0; pi < (char.potentials || []).length; pi++) if (char.potentials[pi].name === nm) { pot = char.potentials[pi]; break; }
          if (!pot) return; var arrP = pfx.potFx[String(pot.potId)]; if (!arrP || !arrP.length) return;
          var lvP = Math.max(1, Math.min(arrP.length, baseLv + addLv)); addFx(arrP[lvP - 1]);
        });
      } else { potentialBonuses(char, (st.pots && st.pots[i]) || {}, acc); }
      acc.atkPct += noteAcc.atkPct; acc.hpPct += noteAcc.hpPct; acc.critRate += noteAcc.critRate; acc.critDmg += noteAcc.critDmg; acc.normal += noteAcc.normal; acc.skill += noteAcc.skill; acc.ult += noteAcc.ult;
      acc.elemental += (elemNotes[char.element] || 0);
      acc.elemental += patElem; acc.skill += patSkill; acc.ult += patUlt; acc.normal += patNormal;
      // v6：协奏常驻效果按 scope（站位 / 元素 / 职业）过滤后叠加
      var posC = (i === 0) ? 'main' : 'support';
      secActive.forEach(function (sa) {
        sa.effects.forEach(function (ef) {
          var sc = ef.scope || {};
          if (sc.minion || sc.enemy) return;
          if (sc.positions && sc.positions.length && sc.positions.indexOf(posC) < 0) return;
          if (sc.elements && sc.elements.length && sc.elements.indexOf(char.element) < 0) return;
          if (sc.classes && sc.classes.length && sc.classes.indexOf(char.role) < 0) return;
          if (sc.affiliations && sc.affiliations.length) return;
          var vC = (ef.values || [])[sa.lvl - 1]; if (!vC) return;
          var stt = String(ef.stat || '');
          if (stt === 'elementDmg') { if (!ef.element || ef.element === char.element) acc.elemental = (acc.elemental || 0) + vC; return; }
          var mapA = { skillDmg: 'skill', normalDmg: 'normal', ultDmg: 'ult', minionDmg: 'minion', markDmg: 'mark', allDmg: 'allDmg', atkPct: 'atkPct', hpPct: 'hpPct', critRate: 'critRate', critDmg: 'critDmg', skillCritRate: 'skillCritRate', skillCritDmg: 'skillCritDmg', normalCritRate: 'normalCritRate', normalCritDmg: 'normalCritDmg', ultCritRate: 'ultCritRate', ultCritDmg: 'ultCritDmg', markCritRate: 'markCritRate', markCritDmg: 'markCritDmg', minionCritRate: 'minionCritRate', minionCritDmg: 'minionCritDmg' };
          var kA = mapA[stt]; if (kA) acc[kA] = (acc[kA] || 0) + vC;
        });
      });
      acc.pen = Math.min(250, acc.pen || 0);   // 精英怪属性穿透上限 250，超出部分无收益
      var critRate = Math.max(0, Math.min(1, bs.critRate + acc.critRate));
      var critDmg = bs.critDmg + acc.critDmg;
      var critExp = 1 + critRate * Math.max(0, critDmg - 1);   // v2：1 + 暴击率 × (暴伤 − 1)
      // 尘沙（源初）：游戏唯一的纯生命模板 —— 输出按生命上限结算，吃生命白值 / 生命% 而不是攻击
      var hpChar = !!(DATA.dpsData && DATA.dpsData.chars && DATA.dpsData.chars[char.id] && DATA.dpsData.chars[char.id].hpScale);   // 纯生命模板（数据里自动识别：技能按最大生命结算）
      var atkFinal;
      if (hpChar) atkFinal = (bs.hp + acc.hpFlat) * (1 + acc.hpPct);
      else atkFinal = (bs.atk + acc.atkFlat + patAtk) * (1 + acc.atkPct + patAtkPct);
      var sk = cs.skills || {};
      // 纹章里的「技能等级」类纹章（主控技 / 援护技 / 绝招 / 普攻 +N 级）直接加到技能等级上
      var skAdd = acc.skillAdd || {};
      var skLv = { normal: (Number(sk.normal) || 1) + (Number(skAdd.normal) || 0), main: (Number(sk.main) || 1) + (Number(skAdd.main) || 0), support: (Number(sk.support) || 1) + (Number(skAdd.support) || 0), ult: (Number(sk.ult) || 1) + (Number(skAdd.ult) || 0) };
      var cdM = bs.cd.main || ROT.main, cdS = bs.cd.support || ROT.support;
      var ULT_CD = 30;   // 固定输出轴：绝招按 30 秒一次
      var perSec = 0;
      var sh = (DATA.dpsData && DATA.dpsData.chars && DATA.dpsData.chars[char.id] && DATA.dpsData.chars[char.id].skillHits) || null;
      var allBonus = acc.allDmg || 0;              // 全伤加成（加法类）
      var dmgMult = 1 + (acc.dmgMultiplier || 0);  // 独立全伤倍率
      var vulnFactor = 1 + (acc.vulnSum || 0);     // 易伤
      var elemFactor = 1 + (acc.elemental || 0);   // 属性增伤
      if (sh) {
        // 固定输出轴：普攻每 3 秒一套；主控 / 援护按自身冷却；绝招固定 30 秒一次（不模拟吃拐、爆发、破韧、走位、卡刀）
        var idxOf = function (lv, len) { return Math.max(0, Math.min((Number(lv) || 1) - 1, len - 1)); };
        var typeBonus = { normal: acc.normal, skill: acc.skill, ult: acc.ult, mark: acc.mark, minion: acc.minion };
        [['normalAtk', ROT.normal, skLv.normal], ['skill', cdM, skLv.main], ['supportSkill', cdS, skLv.support], ['ultimate', ULT_CD, skLv.ult]].forEach(function (sl) {
          var obj = sh[sl[0]]; if (!obj) return;
          var rate = 1 / (sl[1] || 1);
          Object.keys(obj).forEach(function (tp) {
            var arr = obj[tp] || [];
            var mult = arr[idxOf(sl[2], arr.length)] || 0;
            perSec += mult * rate * (1 + (typeBonus[tp] || 0) + allBonus) * elemFactor * dmgMult * vulnFactor;
          });
        });
      } else {
        // 没有分段数据时的兜底：参数百分比求和
        var mN = skillMult(char, 'normalAtk', skLv.normal), mM = skillMult(char, 'skill', skLv.main), mS = skillMult(char, 'supportSkill', skLv.support), mU = skillMult(char, 'ultimate', skLv.ult);
        perSec = (mN / ROT.normal * (1 + acc.normal) * elemFactor + mM / cdM * (1 + acc.skill) * elemFactor + mS / cdS * (1 + acc.skill) * elemFactor + mU / ULT_CD * (1 + acc.ult) * elemFactor) * dmgMult * vulnFactor;
      }
      // 暴击统一按 1 + 暴击率 ×（暴伤 − 1）折算（不再分伤害类型单独算暴击）
      var dps = atkFinal * perSec * critExp * defFactor;
      total += dps;
      rows.push({ char: char, atk: atkFinal, critRate: critRate, critDmg: critDmg, dps: dps, cd: { main: cdM, support: cdS, ult: 30 } });
    });
    // 1 分钟 / 3 分钟期望：考虑叠层 / 暖机曲线（实测：12s 时平均 DPS ≈ 0.39 × 稳态，40s 后 ≈ 稳态）
    // 前 30 秒按 25% → 100% 线性爬升，再进入稳态：∫0..30 = 18.75 × 稳态DPS
    var RAMP = 30, START = 0.25;
    var rampFirst = total * (START * RAMP + (1 - START) * RAMP / 2);
    var dmg60 = rampFirst + total * Math.max(0, 60 - RAMP);
    var dmg180 = rampFirst + total * Math.max(0, 180 - RAMP);
    return { dps: total, dmg60: dmg60, dmg180: dmg180, rows: rows, defFactor: defFactor };
  }

  // ---- 渲染 ----
  function patOptions(selected) {
    var out = '<option value="">—</option>';
    (DATA.patterns || []).forEach(function (p) { out += '<option value="' + p.id + '"' + (p.id === selected ? ' selected' : '') + '>' + escapeHtml(p.name) + '</option>'; });
    return out;
  }
  function render(container, team, st, open) {
    var r = compute(team, st);
    var charsHtml = '';
    (team.chars || []).forEach(function (cid, i) {
      var char = findChar(cid); if (!char) return;
      var cs = st.chars[char.id] || {};
      var cfgs = (DATA.charEmblems && DATA.charEmblems.emblems && DATA.charEmblems.emblems[char.id]) || [];
      var cfgSel = cs.emblemCfg; if (cfgSel === undefined || cfgSel === null) cfgSel = (st.chars[char.id] || {}).emblemCfg; if (cfgSel === undefined || cfgSel === null) cfgSel = -1; cfgSel = Number(cfgSel);
      var cfgOpts = '<option value="-1"' + (cfgSel < 0 ? ' selected' : '') + '>不使用纹章' + (cfgs.length ? '（无流派推荐）' : '（无推荐）') + '</option>' + cfgs.map(function (c, j) { return '<option value="' + j + '"' + (cfgSel === j ? ' selected' : '') + '>' + escapeHtml((c.name || ('配置 ' + (j + 1)))) + '</option>'; }).join('');
      var skHtml = SK.map(function (k) {
        return '<label class="dps-mini"><span>' + SK_LABEL[k] + '</span><input type="number" min="1" max="10" step="1" data-dps="skill" data-char="' + char.id + '" data-skill="' + k + '" value="' + (cs.skills && cs.skills[k] || 10) + '"></label>';
      }).join('');
      var potHtml = '';
      var rawPots = (team.pots || [])[i] || {};
      Object.keys(rawPots).forEach(function (name) {
        potHtml += '<label class="dps-pot"><span>' + escapeHtml(name) + '</span><input type="number" min="1" max="13" step="1" data-dps="pot" data-idx="' + i + '" data-pot="' + escapeHtml(name) + '" value="' + (Number((st.pots || [])[i] && (st.pots || [])[i][name]) || rawPots[name] || 1) + '"></label>';
      });
      var rowInfo = r.rows[i] || null;
      charsHtml += '<div class="dps-char">' +
        '<div class="dps-char-head"><b>' + escapeHtml(char.name) + '</b><span>' + (rowInfo ? ('单人 DPS ≈ ' + fmt(rowInfo.dps) + ' · 攻击 ' + fmt(rowInfo.atk) + ' · 暴击 ' + (rowInfo.critRate * 100).toFixed(1) + '% × ' + (rowInfo.critDmg * 100).toFixed(0) + '%') : '') + '</span></div>' +
        '<div class="dps-row"><label class="dps-mini"><span>等级</span><input type="number" min="1" max="90" step="1" data-dps="level" data-char="' + char.id + '" value="' + (Number(cs.level) || 90) + '"></label>' + skHtml + '</div>' +
        '<div class="dps-row"><label class="dps-mini dps-wide"><span>纹章配置</span><select data-dps="emblemCfg" data-char="' + char.id + '">' + cfgOpts + '</select></label>' +
        '</div>' +
        (potHtml ? '<div class="dps-pots"><em>潜能等级</em>' + potHtml + '</div>' : '') +
        '</div>';
    });
    var patSel = function (kind, idx, cur) { return '<select data-dps="pat" data-kind="' + kind + '" data-idx="' + idx + '">' + patOptions(cur) + '</select>'; };
    var mainHtml = [0, 1, 2].map(function (i) { return '<label class="dps-mini"><span>主位 ' + (i + 1) + '</span>' + patSel('main', i, (st.main || [])[i] || '') + '</label>'; }).join('');
    var subHtml = [0, 1, 2].map(function (i) { return '<label class="dps-mini"><span>辅位 ' + (i + 1) + '</span>' + patSel('sub', i, (st.sub || [])[i] || '') + '</label>'; }).join('');

    container.innerHTML = '<h2 class="section-title">DPS 估算（理论推测）<span class="section-hint">按固定输出轴估算 · 不代表实战 · 仅保存在本机</span></h2>' +
      '<div class="dps-cards">' +
        '<div class="dps-card dps-main"><span>稳态 DPS（满层）</span><b>' + fmt(r.dps) + '</b></div>' +
        '<div class="dps-card"><span>1 分钟伤害期望</span><b>' + fmt(r.dmg60) + '</b></div>' +
        '<div class="dps-card"><span>3 分钟伤害期望</span><b>' + fmt(r.dmg180) + '</b></div>' +
      '</div>' +
      '<details class="dps-edit"' + (open ? ' open' : '') + '><summary>调整计算参数（只保存在本机浏览器，不影响网页默认值）</summary>' +
        charsHtml +
        '<div class="dps-char"><div class="dps-char-head"><b>推荐秘纹（主属性 / 音符 / 协奏常驻）</b></div><div class="dps-row">' + mainHtml + '</div><div class="dps-row">' + subHtml + '</div></div>' +
        '<div class="dps-row"><label class="dps-mini"><span>敌方防御（默认 500）</span><input type="number" min="0" max="2900" step="10" data-dps="def" value="' + (Number(st.def) || 0) + '"></label><span class="dps-defhint">当前防御区系数：×' + r.defFactor.toFixed(3) + '（公式 (3000−x)/(3000+4x)）</span></div>' +
        '<div class="dps-actions"><button type="button" class="btn-secondary" id="dpsReset">恢复队伍默认</button></div>' +
      '</details>' +
      '<p class="dps-note"><b>免责声明：</b>本页所有数值<b>仅为理论推测</b>，没有模拟实战中的走位、吃拐、爆发窗口、破韧与 buff 覆盖；<b>实际 DPS 还请玩家自行测试</b>，本页数字只适合用来大致比较。</p>' +
      '<details class="dps-about"><summary>伤害期望是怎么算的？（点开看说明）</summary>' +
        '<ul class="dps-about-list">' +
          '<li><b>一句话：</b>每个人每秒大约打出「面板 × 每秒技能倍率 × 暴击折算 × 增伤 × 防御系数」，三个人加起来就是全队 DPS。</li>' +
          '<li><b>面板怎么来：</b>取角色 90 级的基础攻击（<b>尘沙（源初）比较特殊，是按生命上限结算，所以用生命代替攻击</b>）与基础暴击/暴伤，再加上纹章、潜能、天赋、音符、秘纹主属性等加成；攻击类加成先加固定值再乘百分比。具体按当前配队的推荐配置匹配，没推荐技能就按 1 级、纹章留空，可在上面展开修改（只存在本机浏览器）。</li>' +
          '<li><b>技能倍率：</b>每个技能按游戏数据里每个伤害类型（普攻 / 技能 / 绝招 / 印记 / 仆从）的倍率相加，并乘上数据里写明的重复次数（如 ×7）。</li>' +
          '<li><b>释放频率（固定输出轴）：</b>普攻按每 3 秒打完一套估算；主控技按自身冷却放一次；援护技按自身冷却放一次；绝招按 30 秒一次。也就是默认「技能好了就放、一直站着打」，<b>不模拟吃拐、爆发窗口、破韧、走位与卡刀</b>。</li>' +
          '<li><b>暴击：</b>按「1 + 暴击率 ×（暴伤 − 1）」折算成平均伤害（暴击率、暴伤按角色面板 + 各类加成，分伤害类型的暴击也各自计算）。</li>' +
          '<li><b>增伤：</b>按伤害类型（普攻/技能/绝招/印记/仆从）的增伤与属性增伤分开相乘，互相是乘法关系；其余还有易伤、全伤倍率等会被叠加。</li>' +
          '<li><b>防御：</b>敌人防御默认 500，减伤系数 = （3000 − 防御）÷（3000 + 4 × 防御），500 时就是 ×0.5；可以在上面改。</li>' +
          '<li><b>1 分钟 / 3 分钟：</b>按实测打桩曲线做了简单暖机拟合——前 30 秒从稳态的 25% 慢慢升到 100%，之后按稳态算（1 分钟 ≈ 稳态 DPS × 48.75，3 分钟 ≈ 稳态 DPS × 168.75）。</li>' +
          '<li><b>已计入：</b>基础面板与暴击、纹章、潜能的逐级加成、天赋、秘纹主属性 / 音符 / 协奏常驻、各类增伤与全伤倍率、易伤、攻速（只作用于普攻循环）。</li>' +
          '<li><b>没有计入：</b>命座（默认 0 命）、实战走位 / 吃拐 / 爆发与破韧时机、未被数据写明的多次或持续伤害段数、抗性与穿透换算（穿透只做了 250 上限，不再往伤害里折算）、部分潜能与天赋里文字描述很模糊的效果。</li>' +
          '<li><b>提醒：</b>因此这里的数字<b>仅供横向参考、不代表真实打桩</b>；同一套配置可能比实测低或高。<b>实际 DPS 还请玩家自行测试。</b></li>' +
        '</ul>' +
      '</details>';

    var editOpen = container.querySelector('details');
    function update(mut) { mut(st); setSaved(team.id, st); render(container, team, st, editOpen ? editOpen.open : false); rebind(); }
    function rebind() {
      var edit = container.querySelector('details');
      var reset = container.querySelector('#dpsReset');
      if (reset) reset.addEventListener('click', function () { clearSaved(team.id); render(container, team, mergedState(team), false); rebind(); });
    }
    container.querySelectorAll('input[data-dps], select[data-dps]').forEach(function (el) {
      el.addEventListener('change', function () {
        var kind = el.dataset.dps;
        if (kind === 'level') { var cid = el.dataset.char; var v = Math.max(1, Math.min(90, parseInt(el.value, 10) || 90)); update(function (s) { s.chars[cid].level = v; }); }
        else if (kind === 'skill') { var cid2 = el.dataset.char, k = el.dataset.skill; var v2 = Math.max(1, Math.min(10, parseInt(el.value, 10) || 1)); update(function (s) { s.chars[cid2].skills[k] = v2; }); }
        else if (kind === 'emblemCfg') { var cid3 = el.dataset.char; var v3 = parseInt(el.value, 10) || 0; update(function (s) { s.chars[cid3].emblemCfg = v3; }); }
        else if (kind === 'emblemLv') { var cid4 = el.dataset.char; var v4 = el.value; update(function (s) { s.chars[cid4].emblemLv = v4; }); }
        else if (kind === 'pot') { var idx = parseInt(el.dataset.idx, 10), name = el.dataset.pot; var v5 = Math.max(1, Math.min(13, parseInt(el.value, 10) || 1)); update(function (s) { if (!s.pots[idx]) s.pots[idx] = {}; s.pots[idx][name] = v5; }); }
        else if (kind === 'pat') { var kind2 = el.dataset.kind, i2 = parseInt(el.dataset.idx, 10), v6 = el.value; update(function (s) { var arr = (s[kind2] || []).slice(); arr[i2] = v6 || ''; s[kind2] = arr; }); }
        else if (kind === 'def') { var v7 = Math.max(0, Math.min(2900, parseInt(el.value, 10) || 0)); update(function (s) { s.def = v7; }); }
      });
    });
    rebind();
  }

  var bound = {};
  window.DpsCalc = {
    mount: function (container, teamId) {
      if (!container) return;
      var team = (typeof getTeamAny === 'function') ? getTeamAny(teamId) : ((DATA.presetTeams || []).filter(function (t) { return t.id === teamId; })[0]);
      if (!team) return;
      render(container, team, mergedState(team), false);
    },
    compute: compute,
    defaultsFor: defaultsFor,
    _clear: function () { try { localStorage.removeItem(LS_KEY); } catch (e) {} }
  };
})();
