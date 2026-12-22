# DPS 效果链解码笔记（task-1）

产出文件（仅新增这两个文件，未改任何现有文件）：
- `tools/dps-effect-lib.js` — CommonJS 可复用模块，可独立运行自测：`node tools/dps-effect-lib.js`
- `tools/_dps_effect_notes.md` — 本文件

## 1. 一句话结论

潜能/天赋里出现的 `effectType` / `addAttrType` + `params`/数值 已经给出「属性标签 + 等级数值」；
`paramsTooltips` 里的 `addAttrId` / `effectId` / `buffId` / `buffDuration` / `buffStacks` 和原始表负责回答
「这是哪一类属性、是不是条件/叠层 Buff、属性枚举码是多少」。模块按以下优先级解码：

1. **OAV（OnceAdditionalAttributeValue）**：`AttributeType1/2` = 属性枚举，`ElementType1/2` = 元素(1..6)，`Value1/2` = 10K 定点数值（`raw/10000`；1500→0.15，1000000→100 点穿透）。例：OAV 13996111 → AttributeType1=71, Value1=1500 → Skill Crit Rate +15%；OAV 13996121 → AttributeType1=17, Value1=4000 → Aqua DMG +40%。
2. **EffectValue（EV，本地快照未带，可选）**：`EffectType` 12/52/45 才是属性修改；`EffectTypeFirstSubtype` = 属性枚举；`EffectTypeSecondSubtype` 对 12 是 1 flat / 2 pct / 3 abs，对 52 是元素 1..6；`EffectTypeParam1` 已是归一化数值（0.02=2%，60=60 点）。例：EV 13905011 = 52/57/1/0.02 → 水属性 Skill DMG +2%（限时/叠层）；EV 13990030 = 12/3/1/690 → HP +690；EV 13004011 = 12/3/2/0.5 → HP +50%。
3. **BuffValue 链**：`BuffValue[id].Effects[]` 的每个 id 可能指向：
   - 另一个 BuffValue（继续递归；注意自引用，如 BuffValue 10852311.Effects=[10852311]，同时 OAV 10852311 存在 → Skill DMG +38%，递归必须防环并在访问到重复 id 时输出其 OAV）；
   - OAV id（直接输出属性）；
   - EV id（上游有 EffectValue.json 时可输出；本地缺该表时记为 unresolved）；
   - BuffEffect id（`BuffEffects[]` 指向 BuffEffect.json）。
   BuffValue 还携带 `Time`(ms，正数→秒；≤0 表示常驻/不按时间结束)、`LaminatedNum`(最大层数)、`Num`。
4. **BuffEffect**：本地表只有 19 行，字段 `BuffEffectType / Param1 / Param2`；Param1 指向的 Effect/EffectValue 目标不在本地快照（如 BuffEffect 986131 → Param1 986132 在本地各表都找不到），模块输出 buffEffect 记录并把 Param1 记入 unresolved。它不影响潜能静态属性提取。
5. **OnceAdditionalAttribute（OAA）**：只是元数据行（可选 `levelTypeData / LevelData / MainOrSupport`；例如 OAA 13906001 LevelData=513906 指向潜能等级数据）。多数行只有 Id；LevelUp 型引用（`OnceAdditionalAttribute,LevelUp,13902011,Value1,10KHdPct`）在本地没有可读的 Value1。
6. **Talent.EffectId**：Talent.json 的 EffectId 多为 EV id（上游有 EffectValue.json），本地缺 EV 表，因此 `extractCharBonuses` 直接使用 character.json 的 `talent[].boost[]`（自带 effectType/addAttrType/params/paramsTooltips）提取。

> 本地 `tools/ss-data/EN/bin` 没有 `EffectValue.json / Effect.json / ScriptParameterValue.json / ScriptParameter.json`；我已用上游 AutumnVN/ss-data 的同名表在**内存/系统临时目录**做了交叉验证（未写入仓库）。`loadTables(dir)` 若发现这些文件在同目录会自动加载。

## 2. 属性枚举（AttributeType1 / EV.FirstSubtype）

| 枚举 | 含义 | 单位/备注 |
|---|---|---|
| 1 | ATK | OAV 中恒为 ATK%（Value/10000；ParameterType1=1 也是百分比！见 11954111→10%）；EV 12 时 SecondSubtype=1 是 flat / 2 是 pct |
| 2 | DEF | 同上动态；本地潜能里多为 flat |
| 3 | HP | EV 用；SecondSubtype=1 flat（690→HP+690），2 pct（0.5→HP+50%） |
| 6 | Crit Rate | pct（OAV 1000→10%） |
| 8 | Crit DMG | pct（OAV 1400→14%） |
| 9 | DEF PEN | flat（OAV 1000000→100 点） |
| 17..22 | 元素 DMG | 17=Aqua(水) 18=Ignis(火) 19=Terra(地) 20=Ventus(风) 21=Lux(光) 22=Umbra(暗)，pct |
| 26 / 27 | Ventus PEN / Lux PEN | flat |
| 35..40 | 元素 DMG Taken（易伤） | 35=Aqua 36=Ignis 37=Terra 38=Ventus 39=Lux 40=Umbra |
| 43 | Resilience Break Efficiency | pct |
| 46 / 47 | Movement Speed / Attack Speed | pct（(base) 可表示 flat） |
| 56 / 57 / 58 | Auto Attack DMG / Skill DMG / Ultimate DMG | pct；EV52 时第二维为元素（1 Aqua…6 Umbra） |
| 60 / 61 / 62 | 60未知(推测偏暴击/普攻系)、61=Skill DMG Taken、62未知 | 61 已由标签映射确认 |
| 64 / 65 / 66 / 67 | Mark DMG / Mark DMG Taken / Minion DMG / 67未知 | pct |
| 70..74 | Auto Attack / Skill / Ultimate / Mark / Minion Crit Rate | pct |
| 77 / 78 / 79 | Auto Attack Crit DMG(推断) / Skill Crit DMG / Ultimate Crit DMG | pct |
| 85 | DMG multiplier（技能内倍率修正，不是全局增伤） | pct，单独放，不要加进增伤乘区 |
| 86 / 87 / 88 | 86未知 / 87 Shield Strengthen / 88未知 | pct |

未知码在模块中保留为 `attr_49`、`attr_60` 等且 `known:false`，不会假装成已知属性。元素编号是 **1=Aqua,2=Ignis,3=Terra,4=Ventus,5=Lux,6=Umbra**（与 17..22 的属性枚举是两套编号，别混）。

## 3. 模块 API

```js
const lib = require('./tools/dps-effect-lib.js');
const tables = lib.loadTables();            // 默认 tools/ss-data/EN/bin；缺表安全返回 {}
```

- `loadTables(dir?)` → `{ dir, Buff, BuffValue, BuffEffect, OnceAdditionalAttribute, OnceAdditionalAttributeValue, Talent, CharacterSkillUpgrade, CharacterUpgrade, EffectValue, Effect, ScriptParameterValue, ScriptParameter, PotentialDefs, loaded, missing, optionalMissing }`。所有表都按 Id 为 key 的 map；`PotentialDefs` 自动读取 `ss-data/CN/bin/Potential.json`（ParamN 引用定义）。缺必需表放空对象并进 `missing`；可选 EV 等缺表进 `optionalMissing`，不抛异常。
- `resolveEffect(tables, id, opts?)`（也兼容 `resolveEffect(id, tables, opts?)`）
  → `{ id, resolved, conditional, attributes:[{ attr, element, unit, value, attrCode, known, source, sourceId, valueMissing? }], buffs, buffEffects, unresolved, path }`。
  `opts.hint = { label, value }` 可在表里缺值时用标签+原始数值补一条 `source:'hint'` 属性。`opts.maxDepth` 默认 8。
- `attrsFromOav(oavRow)` → 属性数组（支持 AttributeType1/2 两条；`ValueN` 缺失则 `value:null,valueMissing:true`，不生成假 0 值）。
- `decodeEvEffectValue(evRow)` → 单条属性或 `null`（非 12/52/45）。
- `decodeAttrCode(code, elemCode?)` → `{attr,element,attrCode,unit,known,tentative,name}`。
- `parseLabel(text)` → 标签归一化 `{attr,element?,unit?,dynamic?,flags,raw}`。
- `parseParamRef(ref)` / `resolveParamRef(tables, ref)` — 解析 CN Potential.json 的参数引用字符串，如 `OnceAdditionalAttributeValue,NoLevel,13922011,Value1,10KHdPct` → 从 OAV/OAA/BuffValue/EV/Effect/ScriptParameterValue 取值。
- `extractCharBonuses(charRaw, potLevelsRowForChar?, opts?)`
  - `charRaw` = `tools/ss-data/character.json[sid]`（含 potential / talent / element）
  - `potLevelsRowForChar` = `assets/data/potential-levels.json[siteCharId]`（{ potId: {params, max, group, desc} }）；可省略，省略时从 raw params 自行按 `/` 展开
  - `opts.tables` 缺省懒加载默认表；`opts.levels`：省略=所有潜能取满级；数字=所有潜能同等级；对象 `{potId|name|nameCN: level}`=只返回 level>0 的潜能；`opts.includeTalents` 默认 true；`opts.charId` 可选。
  - 返回 `{ charElement, charId, potentials:{potId:{id,name,nameCN,group,groupCN,level,maxLevel,bonuses,unresolved}}, talents:[{groupIndex,boostIndex,groupName,groupNameCN,name,nameCN,bonuses,unresolved}], bonuses, unresolved, totals, totalsMaxStacks }`。
  - 每个 bonus：`{ source:'potential'|'talent', charId, potId, name, nameCN, group, groupCN, groupIndex, boostIndex, level, maxLevel, label, rawLabel, effectType, attr, element, unit:'pct'|'flat', value, rawValue, stacks, valueMax, duration, trigger:'buff'|'static', conditional, attrCode, known, tentative, resolvedBy, addAttrId, effectId, buffId, paramIndex, labelIndex, tableValue }`。
    - `value`：pct 为小数（0.05=5%），flat 为平值；`valueMax = value × stacks`（无叠层=value）。
    - `stacks`：来自 tooltip.buffStacks 或 BuffValue.LaminatedNum（>1 时）；`duration`：来自 tooltip.buffDuration 或 BuffValue.Time/1000 秒。
    - `trigger:'buff'`：tooltip 带 buffId/buffDuration/buffStacks 或 HITTED_ADDITIONAL；'static'：仅 addAttrId/effectId 且无 buff 元数据。
    - `conditional`：buff 或 DMG Taken 类为 true。**注意**：'static' 只是表结构上无 buff 元数据，描述里仍可能有条件（如 513926“命中目标数>3时”），描述文本未做语义解析，接入时可按需只取静态或按 uptime 建模。
- `extractBonusesFromParams(paramsByLevel, rawParams, tooltips, levelIdx, tables, meta)` — 低层通用抽取，返回 `{bonuses, unresolved}`。
- `sumBonuses(bonuses, opts?)` → `{ 'attr@element' 或 'attr': 数值 }`；`opts.applyStacks` 默认 false（单层），true 用 valueMax；`opts.onlyStatic`；`opts.element`（过滤其他元素条目）。
- `toDpsAcc(bonuses, opts?)` → dps.js 风格 acc：`atkFlat, atkPct, hpFlat, hpPct, defFlat, defPct, critRate, critDmg, skill, ult, minion, normal, mark, elemental, skillCritRate, skillCritDmg, ultCritRate, ultCritDmg, normalCritRate, normalCritDmg, markCritRate, markCritDmg, minionCritRate, minionCritDmg, defPen, elementPen, dmgMultiplier, allDmg, breakEff, atkSpeed, moveSpeed, shieldStrength, hpRecovery, chargeEff, vuln:{}, other:{}, pen`。
  - `opts.applyStacks` **默认 true**（满层口径；传 false 取单层）；`opts.onlyStatic` 默认 false；`opts.element` 给角色元素（umbra/ignis/aqua/terra/ventus/lux）时，元素增伤/元素穿透/元素易伤只在元素匹配时计入。
  - 易伤类 `*DmgTaken` 单独放 `acc.vuln`，**不**混入 `elemental`/`skill` 等增伤；`dmgMultiplier` 单独放，不是全局增伤；未知属性放 `acc.other`。`acc.pen = acc.defPen` 兼容旧字段。
- `runSelfTest()` → `{ text, tables, checked, mismatches }`；直接运行模块会打印自测并返回该对象。

## 4. 自测输出（`node tools/dps-effect-lib.js` 实际结果节选）

```
== loadTables ==
loaded: Buff, BuffValue, BuffEffect, OnceAdditionalAttribute, OnceAdditionalAttributeValue, Talent, CharacterSkillUpgrade, CharacterUpgrade, PotentialDefs
missing(required): (none)
optionalMissing: EffectValue, Effect, ScriptParameterValue, ScriptParameter

== resolveEffect 示例 ==
#13996111 resolved=true attrs=[{"attr":"skillCritRate","unit":"pct","value":0.15,"attrCode":71,"source":"OnceAdditionalAttributeValue"}]
#13996121 resolved=true attrs=[{"attr":"elementDmg","element":"aqua","unit":"pct","value":0.4,"attrCode":17,"source":"OnceAdditionalAttributeValue"}]
#13922011 resolved=true attrs=[{"attr":"elementDmg","element":"aqua","unit":"pct","value":0.2,"attrCode":17,"source":"OnceAdditionalAttributeValue"}]
#13902011 resolved=true attrs=[{"attr":"elementDmg","element":"aqua","unit":"pct","value":null,"attrCode":17,"valueMissing":true}]
#10852311 resolved=true attrs=[{"attr":"skillDmg","unit":"pct","value":0.38,"attrCode":57,"source":"OnceAdditionalAttributeValue"}]
#13913011 resolved=false unresolved=["missing_in_tables:13913001"]
#13905011 resolved=false unresolved=["missing_in_tables:13905001"]
#986131 resolved=false unresolved=["missing_effect_target:986132"]

== extractCharBonuses：翡冷翠(110) 满级 精选潜能 ==
511002 灵动步 group=mainCore level=13/13
   - skillDmg@umbra =45% raw=45% trigger=buff duration=7s attrCode=null by=label
   - defFlat =110 raw=110 trigger=static
511006 暗径旋舞 group=mainNormal level=9/9
   - atkPct =87% raw=87% trigger=buff duration=3s
511011 追猎指令 group=mainNormal level=9/9
   - elementDmg@umbra =39% x3层(max 117%) raw=39% trigger=buff
511043 买定离手 group=common level=9/9
   - ultDmg@umbra =101% x10层(max 1010%) raw=101% trigger=buff duration=20s

== 艾蕾(139) 扫间穿行 513913 各等级 ==
513913 lv1: elementDmg@aqua=5% x3层 → 15%
513913 lv3: elementDmg@aqua=11% x3层 → 33%
513913 lv9: elementDmg@aqua=29% x3层 → 87%
513902 多重清扫 unresolved: [{"reason":"no_numeric_value","potId":513902,"paramIndex":1,"label":"Aqua DMG",...}]
513902 bonuses: []

== 交叉校验（本地表）==
全部角色潜能 level 1：checked 435, mismatches 0
（标签值 vs OAV Value/10000）
```

把上游 EV/Effect/ScriptParameterValue/ScriptParameter 放入内存后验证：
- 全角色潜能 level 1：`checked 3591, mismatches 0`（标签+等级1原始值 vs OAV/EV 基准值）
- `resolveEffect(13905011)` → `skillDmg` aqua 0.02；`resolveEffect(13990010)` → atk flat 60；`resolveEffect(13990030)` → hp flat 690；`resolveEffect(13004011)` → hp pct 0.5；`resolveEffect(13996411)` → skillDmg aqua 0.03 + markDmg aqua 0.06。
- 全角色全潜能/全天赋抽取规模：1276 个潜能 → 1166 条加成（其余多为纯技能倍率/机制，不是角色面板加成；unresolved 仅 3 条 no_numeric_value）；天赋 boost 抽出 2438 条（含每角色 5 组重复的「攻击强化+60」「生命强化+690」「防御强化+10」「ATK%+1.5%」「元素增伤+1.5%」等永久树节点）。

## 5. 关键案例与坑

### 5.1 艾蕾 139 潜能「晾衣杆执式」513905（金潜能，非核心）
- raw params：`["Skill DMG","2%/3.2%/4.4%/5.6%/6.8%/8%/8.4%/8.8%/9.2%",8,6]`
- 标签是 `ELEMENTTYPE_:(Aqua) Skill DMG`（tooltip effectType），effectId=buffId=**13905011**，duration=8s，stacks=6。
- BuffValue 13905011：Time=80000ms，LaminatedNum=6，Effects=[13905001]；本地 BuffValue/EV 等表里没有 13905001（它是 EffectValue，本地缺表）→ 本地 `resolveEffect` 会给 unresolved，但 `extractCharBonuses` 仍通过 tooltip 标签+等级数值给出：满级 9.2% × 6 层 = 55.2% 水系技能增伤（条件/限时）。
- 上游 EV 13905011 = 52/57/1/0.02 → 水系 Skill DMG +2%（1 级），与 raw 第 1 级 2% 完全吻合。

### 5.2 艾蕾「扫间穿行」513913
- raw params：`[120,"Aqua DMG","5%/8%/11%/14%/17%/20%/23%/26%/29%"]`
- tooltip：effectId=buffId=**13913011**，buffStacks=3，`Aqua DMG (base)`；另有 buffId 13913012（Time=1200000ms=1200s，是触发冷却 120 秒，不是增伤持续时间）。
- BuffValue 13913011：LaminatedNum=3，Time=-10000（非常驻时间）；上游 EV 13913011=12/17/1/0.05 → Aqua DMG +5%（1 级）。
- 结果：1 级 5%×3=15%，3 级 11%×3=33%，9 级 29%×3=87%（“队伍中每有 1 个水系角色”叠 3 层，满配水队取满层）。
- 注意区分 tooltip 第一个 buff 的 buffDuration=120（proc 冷却）与增伤 buff 本身无 duration：模块优先取带 effectType 的那个 tooltip 的 buffStacks，duration 只从 stat tooltip 或 BV.Time>0 取，所以这里 duration=null、stacks=3，正确。

### 5.3 艾蕾「多重清扫」513902（**不要误加 386%**）
- raw params：`["114%/.../386%","Aqua DMG","OnceAdditionalAttribute,LevelUp,13902011,Value1,10KHdPct",4]`
- idx0 的 114%..386% 是刀影的技能伤害倍率（tooltip 是 damageType/hitDamageId 139502001），不是角色增伤。
- idx1 "Aqua DMG" 和 idx2 OnceAdditionalAttribute... 的 tooltip 都是 addAttrId=13902011, addAttrType="Aqua DMG (base)"；但 OAV 13902011 = `{Id:13902011, AttributeType1:17, ParameterType1:1}` **没有 Value1**，且 OAV（OAA）里也没有等级值。它是内部等级/伤害类型引用，不是可加在角色面板上的静态 +386% 水系增伤。
- 模块：只会尝试与标签共享 addAttrId/effectId 的数值 param；idx1 找不到共享 id 的数值 → `unresolved:[{reason:'no_numeric_value',...}]`，不产出任何 bonus。此前的错误实现把 idx0 的 386% 错配给 "Aqua DMG" 已修复。

### 5.4 翡冷翠 110「灵动步」511002（95%..322% 不是增伤）
- raw params：`[7,"95%/109%/.../322%","Skill DMG","45%","DEF",110]`
- idx1 95%..322% 是领域每 0.5s 的伤害倍率（tooltip damageType，无属性标签）；
- 实际角色加成：idx2+idx3 = `ELEMENTTYPE_:(Umbra) Skill DMG` +45%（固定，不随潜能等级变；buffId 11002011，duration=7s，BV Time=70000ms）；idx4+idx5 = DEF +110（flat 静态，effectId 11002012，本地缺 EV 但 tooltip 足够）。
- 自测输出：`skillDmg@umbra =45% (duration 7s)`、`defFlat=110`。

### 5.5 翡冷翠 511043「买定离手」
- `["Ultimate DMG","17%/.../101%",20,10]` → `ELEMENTTYPE_:(Umbra) Ultimate DMG`，buffDuration=20s，buffStacks=10（BV 11043011 Time=200000ms, LaminatedNum=10）。满级 101% × 10 层 = 1010% 理论满层绝招增伤（条件/叠层，触发暗系印记；施放绝招提前结束）→ 是否计入模型由接入方按实战覆盖率决定。

### 5.6 艾蕾 513908「拼刃横扫」：多个数值 param 共享同一 effectId
- params：`["1.3%","1%","50%/.../230%","Mark Crit Rate","-100%"]`，前三个 tooltip 都是 effectId 13908011 "Mark DMG (base)"。
- 上游 EV 13908011 = 12/64/1/0.01（Mark DMG +1%）。1.3% 是“每 1% 普攻伤害转化的印记伤害比例”，50%..230% 是上限，都不是独立属性值。
- 本地缺 EV 时无法区分，模块会取最靠前共享 id 的数值 1.3% → markDmg 1.3%（并把 50% 那项排除）；若在 EN/bin 放入 EffectValue.json，模块会用「level-1 原始值 == 表基准值」锁定 1% → markDmg 1%，不再输出 1.3%/50%。
- 同时 13908012 `ELEMENTTYPE_:(Aqua) Mark Crit Rate` = -100% 是真实减益，正常输出负值 markCritRate@aqua=-100%。

### 5.7 天赋（talent）节点
- character.json 的 `talent` 是 5 个组（每组有唯一天赋 boost + 若干强化节点）；强化节点参数是全角色重复的：ATK+60(flat)、DEF+10(flat)、HP+690(flat)、ATK+1.5% (pct)、元素增伤+1.5% 等。
- 例：Allie「Special Cleaning Tools」params ["15%","40%"]，tooltips 两个 addAttrId：13996111 (Skill Crit Rate 15%)、13996121 (Aqua DMG 40%) → 输出 skillCritRate 0.15、elementDmg@aqua 0.4，均 static。
- 例：Allie「Morning Kiss」params ["6%",6,4]，tooltips 全是 buffId=13996311 ATK% duration6 stacks4 → 模块只取第一个带 stat 的数值 6% 生成 atkPct=0.06, stacks=4, valueMax=0.24；后两个 6/4 不会重复计入（全局片段认领 + 每 boost 去重）。
- 例：Chixia「Blaze Unbound」params ["10%","31%"]，tooltip 组合标签 "Crit Rate (base), Crit DMG (base)"，addAttrId=14196211（OAV 两条属性：Crit Rate Value1=1000、Crit DMG Value2=3100）→ 正确拆成 critRate 0.10 + critDmg 0.31（修复了重复消费组合 tooltip 的 bug）。
- 唯一天赋 boost 中有条件效果（带 buffDuration/Stacks），而强化节点是静态；`toDpsAcc(...,{onlyStatic:true})` 可只取静态。

### 5.8 其它坑
- `ATK (base)` 不一定是 flat：潜能 511941「花影诗」tooltip 写 `ATK (base)`，但 raw 值 `10%/.../57%`，OAV 11954111 = AttributeType1=1, ParameterType1=1, Value1=1000 → 实为 ATK% +10%。模块规则：OAV code 1 一律 atkPct；标签写 atkFlat 但 OAV 为 pct 且原文带 % 时按 OAV 纠正（自测校验 0 mismatch）。
- 触发型 buff 的增伤标签是间接属性：如 513913 的 stat tooltip effectType 是 `Aqua DMG (base)`、effectId 13913011 指向 EV 52/17/1；而 513905 的 stat tooltip effectType 是 `ELEMENTTYPE_:(Aqua) Skill DMG`、普通标签是 "Skill DMG" → 模块把元素限定写入 `element` 字段，`toDpsAcc` 按角色元素过滤。
- 易伤/敌方受到增伤（`* DMG Taken`：elementDmgTaken、skillDmgTaken、markDmgTaken 等）不应与己方增伤相加：模块在 `toDpsAcc` 单独放 `acc.vuln`。
- `DMG multiplier (base)`（属性码 85）是单技能/单段倍率修正，不是全伤害/类型增伤：单独放 `dmgMultiplier`，未混入 `allDmg`。
- 未知属性码：49、51、53、54、60、62、67、86、88 目前保留 `attr_XX / known:false`；77 是按 70..79 推断的 `normalCritDmg / tentative:true`。这些在本地潜能/天赋文本里几乎不出现，不影响主体；若以后拿到完整枚举可补进 ATTR_CODES。
- 元素映射：EV52/ElementType：1 Aqua、2 Ignis、3 Terra、4 Ventus、5 Lux、6 Umbra。原始角色 element 字段是 `Ignis/Aqua/...` 首字母大写，模块输出统一小写。
- `PotentialDefs`（CN/bin/Potential.json）可帮助解释 ParamN 引用：`OnceAdditionalAttributeValue,NoLevel,id,ValueN,10KHdPct` 是直接 OAV 取值；`OnceAdditionalAttribute,LevelUp,...` 是等级动态引用（本地无对应数值）；`BuffValue,NoLevel,id,Time,10K` 是 Buff 时长 ms；`ScriptParameter,LevelUp,...` 是脚本参数（本地无表）。例：513902 的 Param4=4s 对应 ScriptParameterValue 13902011.CommonData=40000（上游）。
- 表中的 value 精度：OAV 为整数定点（/10000）；EV Param1 为浮点小数；raw params 为百分比字符串（/100）。模块输出的 pct 一律为小数（0.15=15%），flat 为原值。

## 6. 给 build-dps-data.js / dps.js 的接入建议

```js
const lib = require('./dps-effect-lib.js');
const tables = lib.loadTables();
const pl = require('../assets/data/potential-levels.json');
const raw = require('./ss-data/character.json');
// 对所有潜能取满级（或传 {potId: level} 只取选中的）：
const info = lib.extractCharBonuses(raw[String(sid)], pl[siteCharId] || {}, { tables, charId });
// 选中的潜能才能反映玩家加点：
const picked = lib.extractCharBonuses(raw[String(sid)], pl[siteCharId] || {}, {
  tables, charId,
  levels: { '513913': 9, '513905': 6 },   // 键可用 potId / name / nameCN；0 跳过
  includeTalents: true
});
const potsOnly = picked.bonuses.filter(b => b.source === 'potential');
const acc = lib.toDpsAcc(potsOnly, { element: 'aqua', applyStacks: true }); // 满层口径
```

- 想沿用 dps.js 现有字段：`toDpsAcc` 返回 `atkPct/skill/elemental/...` 风格字段；若想只加“无 buff、无条件”的永久加成，用 `onlyStatic:true`（或先过滤 `b.conditional`）。
- 想按层数/覆盖率细化：直接用 `bonus.value`（单层/单次）、`bonus.stacks`（上限层数）、`bonus.valueMax`、`bonus.duration`、`bonus.trigger`、`bonus.conditional`，由模型决定每次覆盖多少层。
- 元素增伤：目前 dps.js 把元素增伤合并为单一 `acc.elemental`；模块保留 `element`。单元素角色可按 `b.element === charElement || !b.element` 过滤后累加；混伤/召唤物请按实际伤害元素另算。
- buff 触发的`value`取自角色等级对应的 raw 参数（按所选潜能等级），比只用 OAV/EV 基准值更准确；`tableValue` 仅用于 level-1 交叉校验/调试。
- 接入时不要直接把 `dmgMultiplier` 或 `vuln` 加到增伤区。

## 7. 限制/未覆盖

- 本地快照缺 `EffectValue.json / Effect.json / ScriptParameterValue.json / ScriptParameter.json`：`resolveEffect` 对只存在于 EV 的 EffectId（如 13905011→13905001）只能给 buff 元数据+unresolved；`extractCharBonuses` 不受影响，因为数值/标签从 character.json 的 params/tooltips 取得。把上游表放进 `tools/ss-data/EN/bin` 后自动增强（可解决 513908 的 1.3% vs 1% 选择）。
- BuffEffect 只有 19 行，且 Param1 的目标在本地表里查不到；没有足够样本判定 BuffEffectType 1/2 的语义，模块只原样返回。
- OAA 的 `LevelData` 只是指向潜能 id 的元数据；本地无法从 OAA+OAV 重构升级曲线，升级曲线以 potential-levels.json / raw params 为准。
- 未解析描述文本里的“条件/持续/触发频率/是否只对某技能生效”（例如 513926、513908、511043 的层数触发条件）；这些属于战斗模型覆盖率，模块只标注 `trigger/conditional/duration/stacks`。
- 未知枚举 49/51/53/54/60/62/67/86/88 保留原码；77 为推断。
- 验证范围：本地 OAV 标签值 level-1 校验 435 条 0 误差；合并上游 EV 后全角色潜能 3591 条 level-1 校验 0 误差；全量 1276 潜能与 44 角色天赋抽取无异常抛出。
