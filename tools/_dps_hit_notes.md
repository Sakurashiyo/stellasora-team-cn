# HitDamage / Skill 多段倍率与伤害类型解码笔记

> 范围：`tools/ss-data/character.json`、`tools/ss-data/EN/bin/{HitDamage,Skill,MainSkill,SecondarySkill}.json`、`tools/ss-data/disc.json`、`assets/data/character-skills.json`、`assets/data/disc-skills.json`。
> 结论对应模块：`tools/dps-hit-lib.js`（CommonJS，只读数据，不改任何现有文件）。验证命令：`node tools/dps-hit-lib.js`。

## 0. 结论速览

- **可以给出**：44 个角色 × 4 槽（普攻/主控/援护/绝招）= 176 个技能，对每个命中参数给出「逐档倍率曲线 + 伤害类型（DamageType）+ 元素类型（ElementType）+ 能量 + 其它透传字段」。
- **已解析命中引用 520 条**（去重 473 个 HitDamage Id）：倍率曲线与 `character.params[N-1]` 文本 **520/520 完全一致**；元素类型 520/520 与角色属性一致；`Skill.ParamN → hitId` 与 `paramsTooltips[N-1].hitDamageId` 顺序 0 错位。
- **174 / 176 个槽完全可解**；剩 2 个槽部分可解：141 Chixia 绝招（Param2/3 缺 HitDamage 行）、158 Snowish Laru 绝招（Param1 缺 HitDamage 行），共 3 条引用无法给出倍率/类型。
- **不能直接给出「一次技能实际几段」**：HitDamage 每行只描述「一次命中」的模板，表里没有段数/次数/时序字段；段数写在技能描述文本（`&ParamN&xM`、每 N 秒、持续、每道…）或行为脚本里。模块附带文本启发式 `repeatFromDesc`（133 条，覆盖 79/176 个槽），只能识别 `&ParamN&xM` 这一类写法。
- **槽位名 ≠ 伤害类型**：同一槽里可以混合普攻/技能/绝招/印记/仆从，必须按 `hit.damageType` 分类（例：157 主控 = 普攻 + 绝招 + 印记；162 绝招 = 普攻 + 技能 + 印记，双形态）。

## 1. 表间关系（正向链才是权威）

```text
character.json[103].skill.id = 10331000
   │
   ├─ Skill.json[10331000]
   │     Param1 = 'HitDamage,DamageNum,103310002'  ──> HitDamage.json[103310002]
   │     Param2 = 'HitDamage,DamageNum,103310001'  ──> HitDamage.json[103310001]
   │     Param3 = 'HitDamage,DamageNum,103000001'  ──> HitDamage.json[103000001]
   │     Param4 = 'EffectValue,NoLevel,10331001,...'（增益，不是伤害段）
   │     Param5 = 'BuffValue,NoLevel,10331001,Time,10K'（增益时长，不是伤害段）
   │
   ├─ character.json[103].skill.params[0] = '46%/51%/55%/69%/73%/78%/87%/92%/96%/106%/110%/115%/119%'
   │        == HitDamage.json[103310002].SkillPercentAmend 每项 / 1e4 加 '%' 再用 '/' 连接
   │
   └─ character.json[103].skill.paramsTooltips[0] = {
          hitDamageId: '103310002',
          damageType: 'Skill (5.78e, from Skill, scale with Skill)',
          damageTag: ['FireTag1_Trigger','Skill','103_P9'] }
```

**对齐规则**（已在全部 176 个槽验证）：

- 下标一一对应：`paramsTooltips[k]` ↔ `params[k]` ↔ `Skill.json[skillId].Param{k+1}`（`k` 从 0 开始，`ParamN` 的 N 从 1 开始）。176 个槽的 `params.length === paramsTooltips.length`。
- `Skill.ParamN` 以 `HitDamage` 开头 ⇒ 对应位置就是一次命中参数；其余前缀（`Effect`、`EffectValue`、`Buff`、`BuffValue`、`Shield`、`ShieldValue`、`ScriptParameterValue`、`OnceAdditionalAttribute`、`OnceAdditionalAttributeValue`、`Skill` 文本参数、`Character.Main` 等）不是伤害段，模块放进 `otherParams`。
- `Skill.ParamN` 的完整形态：`HitDamage,DamageNum,<hitId>`，少数带尾部 `,10K`（共 35 处，如 116、140、149；数值与不带 `10K` 无差别，可忽略）。`DamageNum` 只是参数类型「伤害倍率」，**不是段数**。
- **不要用 HitDamage.SkillId 反查**：已解析的 520 次命中引用里有 28 次 `HitDamage.SkillId !== 槽位技能 id`（涉及 107、108、130、142、144、147、155、157），另有 83 个唯一命中 Id（出现 127 次）没有 SkillId（多为共享印记）。例：147 Caramel 的命中全部带 142 Cosette 的 SkillId（复用模板）；155 Shia 复用 117 Jinglin 的；107 绝招的 107400002 其 SkillId=10731000。
- **不要按 `SkillId == 槽位技能 id` 反查「全部命中」**：HitDamage 中有 772 行的 SkillId 属于某个角色槽技能，但只有 387 行被 `paramsTooltips` 实际引用；其余 **385 行是「孤儿行」**（按类型：普攻 96、技能 226、绝招 27、印记 12、仆从 24）。它们是条件替换/变体/其它分支模板，例如 139 普攻的 `hitDamageNote` 写着 `Replaced by 139100101 when: hit deals no damage; ... Replaced by 139100201 when: Wide Blade Arc (513908) is active...`；107400002 属于 107 绝招却因 SkillId=10731000 被误算进 107 主控。模块只输出 `paramsTooltips` 引用到的基础命中，把变体留在原始表。

**其余文件的作用**：

- `assets/data/character-skills.json`：由 `tools/build-skills.js` 从 `character.json` 的 `params` / `paramsTooltips` 直接转出（`params` 拆成二维数组、`tips` 原样带过），是站内展示的派生视图，不包含新信息；其 `tips[].hitDamageId`、`tips[].damageType` 就是解码线索。`assets/data/disc-skills.json` 同理由 `disc.json` 生成。
- `disc.json` + `MainSkill.json` + `SecondarySkill.json`：秘纹（disc）效果表，`ParamN` 为纯文本百分比/数值，全文不含 `HitDamage` 引用；`HitDamage.SkillId` 与 MainSkill 的 Id 交集为 0（与 SecondarySkill 仅 2 个数值撞号，无引用关系证据）。它们不参与角色四槽的 HitDamage 链，Disc 技能不在本模块范围。
- `SkillDamage.json`、`PotentialPassiveSkill.json` 均为空对象 `{}`；`Potential.json`/`CharPotential.json` 不在本任务范围。
- `Skill.json` 角色槽技能：`Type` 1=普攻、3=主控、4=援护、5=绝招（各 44 个）；`MaxLevel` 大多数为 10（174 个），另有 1 个 11、1 个 12；`FCPath` 指向 Lua 行为脚本（本地没有），所以段数/时序/条件无法从这些表得到。

## 2. 字段解码（HitDamage.json）

全表 2630 行、键为字符串 Id。行内字段出现次数：Id 2630、SourceType 2630、DamageType 2630、EffectType 2630、SkillAbsAmend 2630、DistanceType 2627、DamageBonusType 2629、SkillPercentAmend 2629、ElementType 1693、levelTypeData 1397、LevelData 1278、SkillSlotType 1284、SkillId 1909、EnergyCharge 359、MainOrSupport 453、SingleDamage 157、PerkId 78、HitImmunityTime 200、DamageTag 1117、TalentPercentAmend/TalentAbsAmend 1048、AdditionalSource/AdditionalType/AdditionalPercent 16、IsDenseType 2。

### 2.1 已确认 / 可验证字段

| 字段 | 解码 | 证据 |
|---|---|---|
| `SkillPercentAmend` | 整数数组，每档倍率。`小数 = v / 1e6`，`百分数 = v / 1e4`（99000→9.9%，460000→46%，1900000→190%）。 | 520/520 与 `character.params` 对应项逐字符一致（格式：`v/1e4` 去尾零 + `%`，`/` 连接）。 |
| `SkillAbsAmend` | 固定加值数组。角色关联命中里全为 0。 | 已解析 520 条全部为 0；仅 15 个非关联行非零（如 1010201 的 `[63,72,...,158]`）。语义/单位未验证，不参与倍率。 |
| `TalentPercentAmend` / `TalentAbsAmend` | 全表所有行均为 0 | 非零行 0。 |
| `DamageType` | 1=普攻（Auto Attack）、2=技能（Skill）、3=绝招（Ultimate）、5=印记（Mark）、7=仆从（Minion）；4、6 未在角色关联命中出现。 | 520/520 与 tooltip `damageType` 文本前缀一一对应；Minion 对应中文描述里的「仆从」（如 130 主控、141 援护）。4 在全表 88 行（角色槽未引用；其中 90101–90106 六行带 AdditionalPercent，见 2.3）。 |
| `ElementType` | 1=Aqua 水、2=Ignis 火、3=Terra 地、4=Ventus 风、5=Lux 光、6=Umbra 暗。 | 520/520 与角色 `element` 字段一致；中文描述用字「火/水/光/暗/风/地系」。7 仅出现在非关联行（见 2.3）。 |
| `EnergyCharge` | 整数；`/ 10000` 即 tooltip 文本里的 `xe` 数值（7100→0.71e、57800→5.78e、150000→15e）。 | 251/520 条两边都有值且完全相等；其余 269 条两边都无值；没有单边有值或数值不等的情况。 |
| `levelTypeData` | 3 = 技能等级曲线，13 档；4 = Upgrade（突破/升级）曲线，9 档。 | 已解析命中：3 → 436 条（全部 13 位非零）；4 → 84 条且全是 Mark（76 条长度 9；8 条长度 13 但后 4 位是 0）。tooltip 文本 `Mark (scale with Upgrade)` 佐证 4。 |
| `LevelData` | 未作语义定论，仅作原始元数据；与槽位强相关。 | 已解析：5 ↔ normalAtk(184)，2 ↔ skill(81)+supportSkill(91)，4 ↔ ultimate(78)，lt4/Mark 无 LevelData；少量交叉（skill 2 条 L5、ultimate 1 条 SST2 等）。分类请用 DamageType 而不是 LevelData。 |
| `SourceType` | 角色关联命中全部为 1；未解码其它值。 | 已解析 520/520 SourceType=1；全表另有 2(1166)、3(12)、5(82)，均非角色槽引用。 |
| `SkillId` | 模板归属参考，不是正向关联依据。 | 1909 行有；800 个唯一值中 751 个在 Skill.json、49 个不在；已解析引用里 28 次与槽位技能不一致、83 个唯一命中无 SkillId。 |
| `DistanceType` / `SkillSlotType` / `MainOrSupport` / `DamageTag` / `PerkId` / `SingleDamage` / `HitImmunityTime` / `IsDenseType` | 未解码，原样保留在 HitDamage 表（可经 `getHitDamage(id)` 取）。 | 已解析里 `MainOrSupport`：1=主控类（skill 81、normalAtk 1、ultimate 1），2=援护（supportSkill 91），其余 null；`SkillSlotType` 与槽位高度相关但不完全干净（如 supportSkill 有 8 条 SST5、skill 有 2 条 SST5）。 |

### 2.2 `DamageBonusType`（重要，直接影响倍率乘谁的面板）

- 已解析命中分布：`1` → 502 条；`3` → 18 条。
- `1` 视为按 **ATK（攻击力）** 结算：绝大多数角色的描述都是「攻击力&ParamN&」。
- `3` **只出现在 162 Firstlight Noya（源初尘沙）** 的全部 18 条命中，且其四个技能的 CN/EN 描述全部写「最大生命&ParamN&…」（`ATK` 一词不出现）；因此推断 `3 = MAX_HP（最大生命）`。模块标记 `damageBonusType.inferred = true`。
- 交叉检查：另有 121 枫（主控）与 158 圣夜菈露（绝招）的描述出现「最大生命」，但那是**护盾值**（「获得基础最大生命&ParamN&的护盾」），其命中行 `DamageBonusType` 仍为 1，不矛盾。
- **使用建议**：算伤害时 `DamageBonusType=3` 的命中应以角色最大生命为基数，而不是 ATK。这是高置信推断而非表内明文字段说明，若要硬编码进 DPS 公式建议再核对行为/实测。

### 2.3 未解 / 未用于角色技能的字段与枚举

- `DamageType=4`：全表 88 行，无一被角色槽引用。前 6 行（90101–90106）形如 `SkillPercentAmend:[0,0]` + `AdditionalSource:1, AdditionalType:1, AdditionalPercent:[6..12]`；其它包括 `levelTypeData:7` 的大数组（如 980000，100 档、SourceType 5）。疑似附加/环境伤害，但无角色关联证据，**模块不解码**。
- `ElementType=7`：全表 568 行，全部非角色槽引用（主要是无 SkillId 的 SourceType 1 行与带 SkillId 的 SourceType 2 行；SourceType 3 仅 5 行）；可能为无属性/通用，未确认。
- `EffectType`：已解析里 1 → 510 条；7 → 10 条（139 Allie 的 normalAtk 8 条 + ultimate 2 条）。全表另有 5(11 行)、6(37 行) 均非角色关联。`1` 在模块里仅标为 `normal/常规`，`7/5/6` 语义未解（不要假设 7=持续伤害等）。
- `AdditionalSource / AdditionalType / AdditionalPercent`：仅 16 个非关联行有值（90101–90106 的 AdditionalType=1、AdditionalPercent 6–12；990xx 行的 AdditionalType=3、AdditionalPercent 1–5）。角色技能不引用，未解。
- `SkillAbsAmend`（非零行）、`HitImmunityTime`、`PerkId`、`IsDenseType` 等同样只在非关联行出现或未解，保留原表。

### 2.4 Tooltip 中随附的其它信息（模块原样透传在对应 hit 上）

| 字段 | 出现数（已解析 520 条命中里） | 说明 |
|---|---|---|
| `damageTag` | 458 | 数值/字符串标签（很多是 hash），未解。 |
| `hitSources` | 254 | 单次命中的实体快照文本，如 `AreaEffectEntity(Snapshot): duration 2s (2.0333s), hit delay 0s, hit interval 0s, 1 hits, Circle (radius 4)`；有时给多条并列实体（如普攻的两发 AdventureBullet）。可从中读到部分 `N hits`、间隔、延迟、范围。 |
| `hitDamageNote` | 21 | 条件/替换说明，如 139 的 `Replaced by ... when ...`、126 的 `Conditional hit damage: only when Ending Song (512602) is active`。 |
| `summonAttrType` / `summonAttrPercent` | 35 / 13 | 召唤物/仆从继承方式，如 `InheritByInitialSnapshot, copies owner's stats from the start of battle (later buffs excluded)`，130 印记有 `summonAttrPercent: 100`。仆从伤害（DamageType 7）不应直接当本体攻击力倍率。 |
| `areaEffectVariants` | 34 | 条件变体列表（如 111 援护有 3 个 variants：15/8/15 hits，各带 requirement）。 |
| `damageType` 文本 | 520 | 人类可读摘要：`类别 (能量e, from X, scale with Y)`；与 HitDamage 解码结果一致（520/520 前缀一致、251/251 能量一致）。 |

## 3. 每段倍率 / 类型：已确认什么、限制是什么

### 3.1 已确认（全量核对，针对 `tools/ss-data` 当前快照）

- 角色 44 个；四槽 176 个，全部能在 `Skill.json` 找到对应行（0 个缺行）。
- 674 条 `paramsTooltips` 中 520 条带 `hitDamageId`，全部能在 `HitDamage.json` 找到；另有 3 条 `params` 是未解析的原始 `HitDamage,DamageNum,<id>`（见 3.4）。
- 已解析命中引用（按 Param 出现次数）520：普攻 196、技能 145、绝招 78、印记 84、仆从 17。去重后 473 个 HitDamage Id（唯一 Id 按类型：普攻 193、技能 145、绝招 78、印记 40、仆从 17）。
- 元素分布（按出现次数）：水 107、火 93、地 59、风 88、光 88、暗 85（合计 520）。
- 曲线：`levelTypeData=3` 436 条（全部 13 档，无印记）；`levelTypeData=4` 84 条（全部印记：9 档 76 条 + 13 位但有效 9 档 8 条）。
- `EffectType` 1 → 510，7 → 10；`DamageBonusType` 1 → 502，3 → 18。
- 跨角色没有共享的 hitDamageId（0 个）；共享只发生在同一角色不同槽之间（共享印记/强化普攻模板）。例：Amber 的 103000001 被主控/援护/绝招共用；花铃 157000001 被主控/援护/绝招共用；源初尘沙 162000001 被四个槽共用。
- **槽位 ≠ 类型** 的全部典型例子：
  - 157 花铃 主控：Param1=普攻、Param2=绝招、Param3=印记；援护：技能/绝招/印记；普攻只含普攻；绝招只含绝招+印记。
  - 162 源初尘沙 普攻：Param1–3 普攻、Param4–5 技能；主控：技能+普攻+印记；援护：技能+普攻+印记；绝招：普攻+技能+印记（双形态共用一套 Param）。
  - 130 Donna 主控：Param1 仆从、Param2/3 普攻、Param4 印记；援护：6 条全是技能。
  - 141 Chixia 援护：Param1/2 仆从；107 绝招：Param2 的技能行 SkillId 指向主控 10731000。
- **同一槽内 hitId 可重复**：117 Jinglin 普攻 Param1/Param2 都指向 117100001（一段/二段共用同一模板）；130 主控 Param2/Param3 都指向 130310003。模块按 Param 各保留一条 `hits` 记录，并提供 `uniqueHitDamageIds`、`duplicateHitDamageIds`。

### 3.2 段数（一次技能打几次）不在表里

- HitDamage 每行只是「单次命中模板」，没有 count / interval / duration 字段；`DamageNum` 是参数类型名。
- **文本启发式**：`descCN`/`desc` 中 `&ParamN&xM`（兼容 `&ParamN& xM`、`×`、`*`）可提取段数提示。当前数据提取到 **133 条**，覆盖 79/176 个槽（普攻 25 槽、主控 14、援护 17、绝招 23），全部能挂到对应命中参数上。例：Amber 主控 Param1 x2、Param2 x4；157 援护 Param1 x4、Param2 x4；157 绝招 Param1 x14；149 绝招 Param1 x3；162 普攻 Param1 x2、Param2 x3、Param3 x2、Param5 x3。
- **正则覆盖不到的写法**（必须读描述或行为脚本）：
  - 162 普攻「发射2道流光，每道造成最大生命&Param4&…」；162 主控「产生1道坠星…&Param3&」。
  - 141 主控「每0.2秒造成…&Param1&…持续3秒」；141 援护「每2秒召唤1只赤龙，共召唤3只…&Param1&… &Param2&…」。
  - 149 主控「铁笼…每秒造成…&Param3&…存在8秒」。
  - 162 绝招「巨剑形态 / 长剑形态」两套段数写在同一段描述里。
  - 130 援护「持续发射9次…分别造成&Param1&、&Param2&x2、&Param3&x3、&Param4&x2、&Param5&…」只覆盖带 xM 的几项，Param1 的次数要靠读文本。
  - 统计：58 个槽没有正则命中，但描述里含 每N秒/持续/段：/共N只/N次/N道 等字样。
- `hitSources` 里偶尔有 `N hits`（如 141 绝招 Param1 的 141400001：`duration 3.9s… hit interval 0.5s… 7 hits`；130 印记：1 hits；130 援护的某条可能写 1 hits 而文本是 9 次齐射）——它是「单个实体/单次施放」的命中快照，不等于技能总段数，且有 254/520 条才有。
- `areaEffectVariants`（34 条）给的是条件变体的命中参数（hits 数/间隔/范围/requirement），也不是无条件总段数。
- **因此**：模块只提供「每段倍率随等级曲线 + 类型 + 段数文本提示」。计算单次技能总倍率时，请把 `hit.percentByLevel[i] * (hit.repeatFromDesc ?? 手动解析的次数)` 再求和，并处理多阶段/条件变体/持续 tick/召唤物；不要把 `repeatFromDesc` 当权威。`repeatFromDesc` 为 null 不代表只有 1 段。

### 3.3 倍率曲线的「档位」口径

- `levelTypeData=3`（普攻/技能/绝招的非印记命中）：`SkillPercentAmend` 长度 13、全部非零，与 `character.params` 的 13 段一一对应。`Skill.json.MaxLevel` 却是 10（174 个槽；另 1 个 11、1 个 12），表内没有写明 13 档各叫什么（可能是技能等级 1–10 + 3 个突破/觉醒档）。模块只承诺「第 i+1 档（数组下标 i）」，`levelType.scale='skill'`、`levelCount=13`，不擅自把第 11–13 档命名为 Lv11–13。前端/公式若按游戏技能等级显示，需要自行对照角色技能升级表（`character.skillUpgrade` / `CharacterSkillUpgrade.json`）确认映射。
- `levelTypeData=4`（全部是印记 Mark，84 次）：`scale='upgrade'`，有效 9 档（下标 0–8）。76 条数组长度就是 9；8 条数组长度 13 但后 4 位全是 0（如 157000001 = `[38,49,61,72,83,95,106,117,129,0,0,0,0]` → 9 档 38%…129%）。**不能**把印记的 9 档和技能的 13 档按下标混用（tooltip 也写 `Mark (scale with Upgrade)`）。
- 印记的 `DamageBonusType` 同样有效：162 的印记也是 3（MAX_HP，推断）。
- 少数命中 `levelTypeData` 非 3/4 的（1/6/7）只在非角色引用里；若以后数据出现，模块会给出 `scale:'unknown'` 与 `levelType`。

### 3.4 缺失与数据质量问题

1. **3 条 HitDamage 引用缺行**：
   - `141` 绝招（Skill 14140000）：`Param2` → `141400002`、`Param3` → `141400003`，在 `HitDamage.json` 中都不存在；`character.params[1]`、`params[2]` 与 `Skill.Param2/3` 均为原始字符串 `HitDamage,DamageNum,141400002/141400003`，`paramsTooltips[1]/[2]` 为 `{}`。
   - `158` 绝招（Skill 15840000）：`Param1` → `158400001`，同上，`params[0]` 为原始字符串，`paramsTooltips[0]` 为 `{}`。
   - 模块对它们输出 `hits` 条目：`missing:true, source:'paramRaw', damageType:null, percentByLevel:[]`，并写入 `warnings`；不影响同槽其它命中。
2. **6 个槽的 Skill.json `Param` 键稀疏**：126 主控（8 键 vs params 9）、126 援护（7 vs 9）、139 主控（7 vs 9）、139 援护（4 vs 9）、139 绝招（6 vs 9）、149 绝招（2 vs 3）。缺键位置在 `character.params` / `paramsTooltips` 里仍存在（空串或文本或占位）。**必须用数组下标对齐**，不要用 Skill 行 Param 键数推 params 长度；模块用 `paramsTooltips[i]` 对齐 `Param{i+1}` 已处理。
3. **params 里混有非数值/调试残留**（如 139 主控 Param7/8 为空串、126 主控 Param5/6 是原始 `Effect,LevelUp,...` 字符串、`params[1]='Aqua DMG'`、141 绝招 Param4 `"Dragon's Ascension"`、158 绝招 `"Sweet Dream Waltz"` 等），这些归入 `otherParams`，不是伤害段。
4. `HitDamage.json` 里 `SkillId` 与 `Skill.json` 并非完全闭合：800 个唯一 SkillId 中 49 个在 Skill.json 无行，且并非所有带 SkillId 的行都被角色引用（385 孤儿行）。这不是错误，是行为脚本/条件分支的附带模板；但不能当作基础伤害段。
5. `assets/data/character-skills.json` 的 `tips` 里，带 `hitDamageId` 的 520 条都有 `damageType` 文本；无 `hitDamageId` 的 tip 是 buff/效果说明（如 `effectType`、`buffId`），不是命中，模块归入 `otherParams`。

## 4. 模块 API（tools/dps-hit-lib.js）

```js
const lib = require('./tools/dps-hit-lib.js');
const chars = lib.loadCharacters();              // tools/ss-data/character.json 全量对象（键=数字字符串）
const amber = lib.buildCharacterHits(chars['103']); // 也支持 lib.buildCharacterHits(103)
const hit = amber.skills.skill.hits[0];
hit.hitDamageId;      // 103310002
hit.damageType;       // { code:2, key:'Skill', zh:'技能', known:true }
hit.element;          // { code:2, key:'Ignis', zh:'火', known:true }
hit.levelType;        // { code:3, scale:'skill', zh:'技能等级', levels:13 }
hit.percentByLevel;   // [46,51,55,69,73,78,87,92,96,106,110,115,119]
hit.fractionByLevel;  // [0.46,0.51,...]  （= percent/100 = rawAmend/1e6）
hit.repeatFromDesc;   // 2  （仅文本启发式：&Param1& x2）
hit.energyGain;       // 5.78 （EnergyCharge 57800/10000）
```

### 4.1 导出

| 导出 | 说明 |
|---|---|
| `SLOT_KEYS` | `['normalAtk','skill','supportSkill','ultimate']` |
| `SLOT_LABELS` | `{normalAtk:'普攻',skill:'主控',supportSkill:'援护',ultimate:'绝招'}` |
| `ENUMS` | `damageType` / `element` / `effectType` / `damageBonusType` / `levelType` 的解码表（未确认项 `key:null`，推断项带 `inferred:true`）。 |
| `loadTables(opts)` | 读取并缓存 `HitDamage.json`、`Skill.json`，返回 `{HD, SK, binDir}`；`opts` 可传 `{binDir}` 或直接注入 `{HD, SK}`。默认目录 `tools/ss-data/EN/bin`（相对模块所在目录）。 |
| `resetCache()` | 清空表缓存（测试/热重载用）。 |
| `loadCharacters(file?)` | 读取 `character.json`（默认 `tools/ss-data/character.json`）。 |
| `getHitDamage(id, opts)` / `getSkillRow(id, opts)` | 直接取原始表行。 |
| `extractRepeatHints(desc)` | 从描述里抓 `&ParamN& xM`：返回 `[{paramKey,count,raw}]`。 |
| `formatPercentCurve(hit)` | 把 `percentByLevel` 还原成 `9.9%/10.9%/...`（用于和 `params` 对拍）。 |
| `buildSkillHits(skillObj, slot, opts)` | 单个槽对象（`charRaw[slot]`）→ 结构化技能；`skillObj` 为空返回 null。 |
| `buildCharacterHits(charRaw, opts)` | **主入口**。`charRaw` 可以是 `character.json` 的角色对象，也可以是数字/数字字符串 id（如 103、'103'）。返回见 4.2。`opts` 同 `loadTables`（还支持 `characterFile`）。 |
| `auditCharacters(chars?, opts?)` | 全量核对，返回统计对象；`chars` 省略时读默认 character.json。自测用它做断言。 |

### 4.2 `buildCharacterHits` 返回结构

```text
{
  id, name, nameCN,
  element: { code:2, key:'Ignis', zh:'火' },
  skills: {
    normalAtk: <SkillResult> | null, skill: ..., supportSkill: ..., ultimate: ...
  },
  warnings: [ { code, slot, skillId, message } ]   // 汇总各槽 warnings
}
```

`<SkillResult>`：

| 字段 | 含义 |
|---|---|
| `slot` / `label` | 槽键与中文标签 |
| `skillId` | `charRaw[slot].id`（Skill.json 键） |
| `name` / `nameEn` / `desc` / `descEn` | 中文名/英文名/中文描述(优先)/英文描述 |
| `skillType` / `maxLevel` | 来自 Skill.json 的 `Type` / `MaxLevel`（缺失为 null） |
| `cooldown` / `energyCost` / `energyLimit` / `icon` | 来自角色技能对象（`cooldown` 如 `'8s'`；`energyCost` 仅绝招常有；`energyLimit` 为技能耗能上限的展示值） |
| `paramsRaw` | 原始 `params` 数组（含非伤害项，便于对拍） |
| `hits` | **命中段数组**（每个 `HitDamage` 参数一条，按 `paramIndex` 升序；含 missing 条目）。字段见 4.3。 |
| `uniqueHitDamageIds` / `duplicateHitDamageIds` | 去重后的命中 Id / 同槽内重复出现的 hitId（117 普攻 117100001、130 主控 130310003） |
| `otherParams` | 非命中参数：`[{paramKey, paramIndex, value, tip}]`（buff/效果/文本/空占位） |
| `repeatHints` | 描述里抓到的段数提示：`[{paramKey,count,raw,lang:'CN'|'EN'}]` |
| `warnings` | 本槽告警（`HITDAMAGE_UNRESOLVED` 等） |

### 4.3 `hits[]` 条目字段

| 字段 | 含义 |
|---|---|
| `paramKey` / `paramIndex` | `ParamN` 与 0-based 下标（对应 `params[N-1]`） |
| `hitDamageId` | HitDamage Id（数字；缺失行时为原始引用中的 id） |
| `missing` | `true` = HitDamage 表无此行（141 绝招 2 条、158 绝招 1 条） |
| `source` | `'tooltip'`（由 paramsTooltips 解析）或 `'paramRaw'`（params 里残留原始引用但无表行） |
| `rawReference` | Skill.json 对应 `ParamN` 字符串（如 `'HitDamage,DamageNum,103310002'`；稀疏槽缺键时为 null） |
| `damageType` | `{code,key,zh,known}`；1 普攻 / 2 技能 / 3 绝招 / 5 印记 / 7 仆从（missing 时为 null） |
| `element` | `{code,key,zh,known}`；1 水 / 2 火 / 3 地 / 4 风 / 5 光 / 6 暗 |
| `effectType` | `{code,key,zh,known}`；1 标 `normal`，7 为未解（仅 139 的 10 条）；missing 时 null |
| `damageBonusType` | `{code,key,zh,known,inferred?}`；1=ATK，3=MAX_HP（inferred） |
| `levelType` | `{code,scale,zh,levels}`；`scale:'skill'`(13档) / `'upgrade'`(9档) / `'unknown'` |
| `levelCount` | 有效档位数（去掉尾部补 0 后） |
| `rawAmendByLevel` | 原始整数数组（有效位） |
| `fractionByLevel` | 小数倍率（= rawAmend/1e6，乘 ATK 或 MaxHP 用） |
| `percentByLevel` | 百分数（= rawAmend/1e4，1–13 档按 0-based 下标） |
| `energyCharge` / `energyGain` | 原始 EnergyCharge 与 `/10000` 后的能量值（无则 null） |
| `damageTag` / `hitSources` / `hitDamageNote` / `summonAttrType` / `summonAttrPercent` / `areaEffectVariants` | tooltip 原样透传（无则 `[]` / `null`） |
| `repeatFromDesc` | 文本启发式段数（`&ParamN&xM`），无则 null；**不是权威段数** |
| `skillIdInHit` / `skillIdMatchesSlotSkill` | HitDamage.SkillId 原值 / 是否等于槽位 skillId（不等不作为错误） |
| `damageTypeText` | tooltip 的 `damageType` 文本（人类摘要） |
| `note` | 目前仅 missing 条目有说明文本，其余 null |

### 4.4 使用示例

```js
const lib = require('./tools/dps-hit-lib.js');
const chars = lib.loadCharacters();

// 汇总某角色某槽在技能第 1 档的「单段倍率合计」——不含段数，仅供核对
function sumFirstLevel(charId, slot) {
  const d = lib.buildCharacterHits(chars[String(charId)]);
  return d.skills[slot].hits.reduce((acc, h) => {
    if (h.missing || h.damageBonusType.code !== 1) return acc; // 162 为 MAX_HP，别和 ATK 相加
    return acc + (h.percentByLevel[0] || 0);
  }, 0);
}
```

对接建议：

1. 展示/入库可遍历 `SLOT_KEYS`，对每个 `hit` 取 `damageType.key` 分桶（普攻/技能/绝招/印记/仆从），`element` 取元素，`percentByLevel` 作倍率曲线。
2. 公式里按 `damageBonusType.code` 选基数：`1 → ATK × fraction`；`3 → MaxHP × fraction`（带 inferred 标记）。
3. 段数不要只信 `repeatFromDesc`：无提示时回退到读 `desc`/`hitSources`（或另行做描述解析），并标注不确定性。
4. 印记（DT=5）用 `scale:'upgrade'` 的 9 档曲线，且同一 hitId 被多槽共享时注意只展示一次或按槽分别归属（例如 103000001 被 Amber 主控/援护/绝招共用；130310003 同时被 130 普攻与主控引用，但各有自己的 Param 条目）。
5. 遇到 `missing:true` 直接跳过并保留 warning，不要用 0 倍率静默替代。

## 5. 自测结果

命令：`node tools/dps-hit-lib.js`（退出码 0，内置 assert 全部通过）。输出摘要：

```text
== 全量核对 ==
角色 44 / 技能槽 176（有 Skill 行 176）
tooltip 总数 674，其中带 hitDamageId 520
已解析命中 520，曲线与 params 文本一致 520，不一致 0
Skill.ParamN -> hitId 顺序不一致 0；元素不一致 0；能量文本不一致 0（其中可比 251）
未解析引用 3：141/ultimate/Param2->141400002，141/ultimate/Param3->141400003，158/ultimate/Param1->158400001
DamageType 分布(按出现次数) {"1":196,"2":145,"3":78,"5":84,"7":17}
EffectType 分布 {"1":510,"7":10}；DamageBonusType 分布 {"1":502,"3":18}
levelTypeData=3 命中 436（其中印记 0）；levelTypeData=4 命中 84（印记 84）
SkillId 指向别的技能的出现次数 28；唯一命中 Id 473；唯一命中中无 SkillId 的 83（出现次数 127）
重复同一 hitId 的槽 [{"char":"117","slot":"normalAtk","id":117100001,"times":2},{"char":"130","slot":"skill","id":130310003,"times":2}]
Skill.ParamN 少于 params 的槽 [126 skill 8/9, 126 supportSkill 7/9, 139 skill 7/9, 139 supportSkill 4/9, 139 ultimate 6/9, 149 ultimate 2/3]
HitDamage 孤儿行（SkillId 属角色技能但未被引用）385 / 772，按类型 {"1":96,"2":226,"3":27,"5":12,"7":24}
```

样例（Amber 103）：

```text
[普攻] 二重奏 skill=10310000
  Param1 hit=103100001 Auto Attack/普攻 Ignis/火 skill Lv1=9.9% Lv13=25.7% +0.71 能量
[主控] 烟火摇滚 skill=10331000
  Param1 hit=103310002 Skill/技能 Ignis/火 skill Lv1=46% Lv13=119% x2 +5.78 能量
  Param2 hit=103310001 Skill/技能 Ignis/火 skill Lv1=3.3% Lv13=8.6% x4 +2.89 能量
  Param3 hit=103000001 Mark/印记 Ignis/火 upgrade Lv1=54% Lv9=142%
[援护] 枪弹圆舞 skill=10332000
  Param1 hit=103320001 Skill/技能 Ignis/火 skill Lv1=30% Lv13=77%
  Param2 hit=103000001 Mark/印记 Ignis/火 upgrade Lv1=54% Lv9=142%
[绝招] 究极火花 skill=10340000
  Param1 hit=103400001 Ultimate/绝招 Ignis/火 skill Lv1=479% Lv13=1245%
  Param2 hit=103000001 Mark/印记 Ignis/火 upgrade Lv1=54% Lv9=142%
```

其它自测样例：花铃 157（主控混合普攻/绝招/印记；援护 Param1 x4、Param2 x4；绝招 Param1 x14）；源初尘沙 162（全部 DamageBonusType=3，含 x2/x3/x5/x7/x8 等提示）；Chixia 141 绝招（2 条 missing）；Donna 130 主控（130310003 重复两次）。

## 6. 局限与后续建议

- **段数/时序/条件**：表内没有；需要读 `descCN`/`desc`（本项目可做更完善的规则/LLM 解析，输出每个 Param 的次数与阶段），或从行为脚本/实测补全。模块的 `repeatFromDesc` 只解决 `&ParamN&xM` 这一种写法（133/523 条命中带提示，79/176 槽有至少一条）。
- **3 条缺行引用**（141400002、141400003、158400001）：本地 `EN/bin/HitDamage.json` 无这些 Id，`CN/bin` 下也没有 HitDamage 表，无法从现有文件补；如果上游 ss-data 更新后补上，模块会自动解码（无需改代码）。
- **推断项**：`DamageBonusType=3 → MAX_HP`（高置信但属推断）、`EffectType=1 → 常规`（仅标签）；`DamageType=4`、`ElementType=7`、`EffectType 5/6/7`、`SkillAbsAmend` 非零行、`Additional*` 的语义未解。不要把未解项硬编码成确定含义。
- **13 档 vs MaxLevel=10**：曲线有 13 项但 Skill.json MaxLevel 多为 10，档位与游戏内「技能等级/突破」的显示映射需要另查升级表；模块保留原始下标。
- **印记/共享模板**：印记 9 档（Upgrade）与技能 13 档不可混；同一 hitId 多槽共享（同角色内）不要重复计总倍率。
- **仆从/召唤物**：DamageType=7 的命中可能按召唤者快照继承属性（`summonAttrType`），也有 `summonAttrPercent`；直接乘角色 ATK 前需确认继承规则（本表只给文本，不给结算公式）。
- **伤害公式其它乘区**（暴击、增伤、抗性、防御、等级压制、印记触发等）不在 HitDamage/Skill 表内，本模块只给倍率基数和类型/元素/能量元数据。
- **数据快照**：以上统计基于当前工作区 `tools/ss-data`（AutumnVN/ss-data 拉取）与 `character.json` 的已解码字段（`paramsTooltips` 等）；未联网拉取更新、未改任何现有文件。
