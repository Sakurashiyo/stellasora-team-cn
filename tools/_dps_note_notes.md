# 秘纹「音符 / 协奏（副调）」数据结构解码笔记

> 配套模块：[tools/dps-note-lib.js](dps-note-lib.js)（CommonJS，零依赖，`require('./tools/dps-note-lib.js')`）。
> 本文结论来自仓库内 `tools/ss-data/*` 数据交叉验证（116 张秘纹全部通过），并对照了社区 wiki 的实机文本；外部结论在「证据」一节标注。

## 0. 名词对照（先统一口径）

| 游戏/站内叫法 | 数据字段 | 说明 |
|---|---|---|
| 音符（音） | `disc.supportNote` / `SubNoteSkill.json` / `SubNoteSkillPromoteGroup.json` | 13 种：强攻/幸运/暴发/体力/专注/技巧/绝招 + 水/火/风/地/光/暗之音。每 1 个音符 = 该「音」+1 级 = 15 分，等级上限 99。 |
| 音符技能（强攻之音等） | `SubNoteSkill`（EN/bin） + CN/language/zh_CN/SubNoteSkill.json | 13 条，每条给出每级加成 `Param1`、99 档阈值 `Scores`、`EffectId`。 |
| 辅位音符 / 阶段音符 | `disc.supportNote[phase]`，`SubNoteSkillPromoteGroup` | 秘纹作为**辅位**时「进入星塔获得」的音符；`phase=0..8`。 |
| 主旋律技能 | `disc.mainSkill`，EN/bin `MainSkill.json`（6 级） | 秘纹作为**主位**时的主技能；中文在 `disc.mainSkill.descCN` / CN `MainSkill.json`。 |
| 协奏技能（本题的「副调」） | `disc.secondarySkill1/2`，EN/bin `SecondarySkill.json`，网站 `disc-skills.json` 的 `h1/h2` | 每条秘纹 0~2 条（3 星无，4 星 1 条，5 星 2 条），每条 5 级，按若干种音符等级激活。 |
| 音符阶段（辅位阶段/突破阶段） | `supportNote` 下标 0..8 | `phase = clamp(floor(秘纹等级/10), 0, 8)`：等级 1-9→0，10-19→1，…，80-90→8。游戏内「阶段8」即下标 8（80 级起）。 |

数据文件：`tools/ss-data/disc.json`（116 条，含中文 `descCN/nameCN/params/requirements`）、`tools/ss-data/EN/bin/{SubNoteSkill,SubNoteSkillPromoteGroup,SecondarySkill,MainSkill}.json`、`tools/ss-data/CN/language/zh_CN/{SubNoteSkill,MainSkill}.json`（**键值映射**，键为 `SubNoteSkill.<id>.<1|2|3>` / `MainSkill.<id>.<1|2>`，不是数组）、`assets/data/disc-skills.json`（站内 `p001…` 结构：`supportNote/main/h1/h2/dupeAtk/stat/statKeys`）。

---

## 1. 音符：supportNote → 音符技能（SubNoteSkill）

### 1.1 数据长什么样

`disc.json[id].supportNote` 是长度 9 的数组（阶段 0..8），每个元素是 `{"Melody of X": 数量}`，最多两种：

```json
// disc.json 214008（飞越青空）
"supportNote": [
  {"Melody of Pummel": 4, "Melody of Luck": 2},   // 阶段0（1-9级）
  {"Melody of Pummel": 5, "Melody of Luck": 2},   // 阶段1（10-19级）
  ...
  {"Melody of Pummel": 10, "Melody of Luck": 4}   // 阶段8（80-90级）
]
```

`disc-skills.json[pid].supportNote` 与原始 `disc.json` 的 `supportNote` 逐项一致（116 条全部一致，`dps-note-lib` 会校验并提示）。

### 1.2 Melody 名 ↔ 音符技能 id ↔ 属性（13 种，全量验证）

`SubNoteSkillPromoteGroup.json` 的 `GroupId` = 该秘纹 `mainSkill.id`；每组 9 条（`Phase` 缺省=0，`Phase:1..8`），`SubNoteSkills` 是 JSON 字符串 `{"90011":3,"90014":3}`。把 `supportNote` 的名字按下面映射换成 id 后，116 张 × 9 阶段 = **1044 个阶段全部与 PromoteGroup 一致（0 处不一致）**。

| 音符 id | Melody（supportNote 字段名） | 前端 key（`assets/js/data.js` NOTE_TYPES） | 中文名（CN `SubNoteSkill.<id>.1`） | 每级加成 `Param1` | 中文简述（`.2` 键） | 计入 dps 口径字段 |
|---|---|---|---|---|---|---|
| 90011 | Melody of Pummel | `power` | 强攻之音 | 0.3% | 每个提升0.3%攻击力 | `atkPct` |
| 90012 | Melody of Luck | `luck` | 幸运之音 | 0.1% | 每个提升0.1%暴击率 | `critRate` |
| 90013 | Melody of Burst | `burst` | 暴发之音 | 0.46% | 每个提升0.46%暴击伤害 | `critDmg` |
| 90014 | Melody of Stamina | `stamina` | 体力之音 | 0.3% | 每个提升0.3%生命上限 | `hpPct` |
| 90015 | Melody of Focus | `focus` | 专注之音 | 1.2% | 每个提升1.2%普攻伤害 | `normalDmg` |
| 90016 | Melody of Skill | `technique` | 技巧之音 | 0.46% | 每个提升0.46%技能伤害 | `skillDmg` |
| 90017 | Melody of Ultimate | `ultimate` | 绝招之音 | 1% | 每个提升1%绝招伤害 | `ultDmg` |
| 90018 | Melody of Aqua | `water` | 水之音 | 0.3% | 每个提升0.3%水系伤害 | `elementDmg.water` |
| 90019 | Melody of Ignis | `fire` | 火之音 | 0.3% | 每个提升0.3%火系伤害 | `elementDmg.fire` |
| 90020 | Melody of Ventus | `wind` | 风之音 | 0.3% | 每个提升0.3%风系伤害 | `elementDmg.wind` |
| 90021 | Melody of Terra | `earth` | 地之音 | 0.3% | 每个提升0.3%地系伤害 | `elementDmg.earth` |
| 90022 | Melody of Lux | `light` | 光之音 | 0.3% | 每个提升0.3%光系伤害 | `elementDmg.light` |
| 90023 | Melody of Umbra | `dark` | 暗之音 | 0.3% | 每个提升0.3%暗系伤害 | `elementDmg.dark` |

`SubNoteSkill.json[id]` 结构（以 90011 为例）：

```json
{
  "Id": 90011,
  "Scores": [15, 30, 45, ..., 1485],          // 等差数列，步长15，共99项
  "EffectId": [90011001],
  "Name": "SubNoteSkill.90011.1", "BriefDesc": "SubNoteSkill.90011.2", "Desc": "SubNoteSkill.90011.3",
  "Param1": "0.3%",
  "Param2": "Effect,LevelUp,90011001,EffectTypeParam1,HdPct"
}
```

### 1.3 触发规则与数值公式（结论）

- **音符等级 = 该种音符的累计数量（每 1 个 +1 级，+15 分）**，上限 **99 级**。`Scores[i]` 是升到 `Lv.(i+1)` 的分数阈值：`15,30,…,1485`，等价于 `Lv.N ⇔ 15×N 分 ⇔ N 个音符`（13 条 `SubNoteSkill` 的 `Scores` 都是这个序列，已校验）。
- **每级加成 = `SubNoteSkill.Param1`**（见上表）。**总加成 = min(音符数, 99) × Param1**。
  - 例：强攻之音 7 个 → Lv.7 → 攻击力 +0.3%×7 = **+2.1%**；70 个 → +21%；99 个封顶 +29.7%。
  - 例：暴发之音 70 个 → 暴击伤害 +0.46%×70 = **+32.2%**；技巧之音 70 个 → 技能伤害 +32.2%；绝招之音 70 个 → 绝招伤害 +70%；六系伤害之音 70 个 → 对应元素伤害 +21%。
- 音符加成是**全队常驻面板加成**（攻击%/暴击率/暴击伤害/生命上限%/普攻·技能·绝招伤害%/元素伤害%），没有触发条件；`SubNoteSkill.Desc` 的 `攻击力提升&Param2&` 只是模板残留（`&Param2&` 在表里实际是脚本串），中文简述 `.2` 键才是人话。
- **EffectId 表缺失说明**：`90011001` 在随仓库提供的 `EN/bin` 各表里**不存在**（`Buff.json`/`BuffValue.json`/`OnceAdditionalAttribute*.json` 均查无此 id），ss-data 没有附 `Effect.json/EffectValue.json`。`Param2 = "Effect,LevelUp,90011001,EffectTypeParam1,HdPct"` 是游戏内的参数绑定脚本：`Effect` 表的 `90011001`，按等级（LevelUp）把 `EffectTypeParam1` 作为百分比数值（`HdPct`；同格式见 Skill/Talent/Word 表，如 `OnceAdditionalAttribute,LevelUp,10893001,Value1,10KHdPct`）输出。**逐级数值只能由 `Param1 × 等级` 得到**，这也与中文简述「每个/每级提升 0.3% 攻击力」一致。

**外部实机证据**（与上面公式互相印证）：
- BWiki「飞越青空」：阶段0 的辅位音符为「幸运之音 Lv.2（每级提升0.1%暴击率）、强攻之音 Lv.4（每级提升0.3%攻击力）」——正好等于 `disc[214008].supportNote[0] = {Pummel:4, Luck:2}`。
- BWiki「星光的印记」：阶段8「强攻之音 每级提升0.3%攻击力，7 个」——`disc[214049].supportNote[8] = {Pummel:7, Stamina:7}`。
- Namu wiki（별의 탑 탐색）：音符效果「공격의 소리 레벨마다 공격력 0.3% 증가…소리의 최대 레벨은 99」——每级 0.3%、最高 99 级。
- NGA 帖子：辅位秘纹突破/升级少 24 个音符，「至少亏了 24×15=360 分」——1 音符 = 15 分，对应 `Scores[0]=15`。
- BWiki 协奏技能「激活条件 强攻之音≥Lv.10」对应 `NeedSubNoteSkills {"90011":10}`；「≥Lv.70」对应 70。说明阈值里的数字就是音符等级（=数量）。

**站内 `main.js` 的 `noteIdxFor(lv) = clamp(floor(lv/10),0,8)` 与数据 map 一致**（本项目图鉴页已这样用），可直接沿用。

### 1.4 「主位/辅位」规则（社区结论，数据表本身不编码）

- 一队 6 张秘纹：**3 张主位 + 3 张辅位**。主位生效：基础属性 + 主旋律技能 + 协奏技能；辅位生效：基础属性 + 进入星塔时获得 `supportNote[phase]` 的音符（**音符不计入主位秘纹**）。
- 主位秘纹只通过「协奏技能所需的音符」影响局内这些音符的掉落率权重，不直接提供初始音符。
- 因此 DPS 的**初始音符** = 3 张辅位秘纹在各自等级对应阶段上的 `supportNote` 求和；`dps.js` 当前 `st.main`/`st.sub`（来自 `team.mainPatterns`/`team.subPatterns`）正好对应主位/辅位，模块提供 `teamNoteCounts(discs, {includeMain:false})` 默认只累加 `slot!=='main'`。
- 局内还会通过战斗/事件持续掉落音符（`main.js` 与社区都说明存在「音符掉落」），**掉落数量无法从静态数据得出**，只能作为计算器的可调假设（例如让用户填「每类音符的局内音符等级」或「额外音符数」）。
- 主位/辅位规则仅来自社区攻略，不是 ss-data 字段；若日后游戏改规则，只需调整求和时使用的 slot 集合。

### 1.5 站内数据示例（`disc-skills.json` 是按 `sid` 映射到 `pNNN`）

站内 `pid` 与原始 `sid` **不是简单相等关系**：例如 `213001`（柠柚好奇）↔ `p098`，`214008`（飞越青空）↔ `p061`，`214049`（星光的印记）↔ `p086`，`214041`（启程的礼物）↔ `p001`。请始终用 `patterns.json` 的 `p.sid` 查 `disc.json`，或直接把 `disc.json` 条目传给库。`describePatternNotes(rawEntry, discSkillsEntry, dataDir)` 同时接受两种输入（`discRawEntry` 可传 sid 字符串，自动从 `dataDir/disc.json` 取；`discSkillsEntry` 也可传 `pNNN` 字符串，从 cwd 下 `assets/data/disc-skills.json` 取）。

---

## 2. 协奏技能（副调 / h1 / h2）

### 2.1 字段结构与读取顺序

`disc.json[id].secondarySkill1 / secondarySkill2`：

```json
{
  "id": 30011,                    // = SecondarySkill.json 的 GroupId（不是条目 Id；条目 Id=3001101..3001105）
  "name": "Flowing Amber", "nameCN": "橙光流转",
  "descCN": "主控角色释放技能时，援护角色技能伤害提升<color=#ec6d21>{1}</color>，持续{2}秒。\u000b主控角色释放绝招时，援护角色绝招伤害提升{3}，持续{4}秒。",
  "effectType": ["ADDBUFF:Skill DMG", "Skill DMG (base)", "ADDBUFF:Ultimate DMG", "Ultimate DMG (base)"],
  "addAttrType": [], "buffIcon": ["No Icon"],
  "params": "3%,12,7.2%,12/6%,12,14.4%,12/9%,12,21.6%,12/12%,12,28.8%,12/15%,12,36%,12",
  "requirements": [
    {"Melody of Burst": 10, "Melody of Skill": 10, "Melody of Ultimate": 10},
    ... 共 5 档（25/40/55/70）
  ],
  "icon": "DiscSkill_4", "iconBg": "db_DiscSkill_3"
}
```

- **等级与 params**：`params` 用 `/` 分 **5 级**（Lv.1..Lv.5）；每级内用 `,` 分参数，`{1}` 取第 1 个、`{2}` 取第 2 个……。百分比按小数（`0.03`）理解。`disc-skills.json` 的 `h1/h2.params` 是 `splitParams` 后的二维数组 `[[lv1,lv2,...]]`，`dps-note-lib` 两种格式都吃（优先 `disc.json` 原始 `params`，用 `disc-skills` 的 `desc`/`params` 兜底）。
- **激活条件（5 级）**：`disc.requirements[i]` 是 `{Melody 名: 所需等级}`；`SecondarySkill.json` 中 `GroupId=id` 的 5 条（`Level:1..5`）的 `NeedSubNoteSkills` 是同一份条件的 id 版 `{"90013":10,"90016":10,"90017":10}`。**172 条协奏技能 × 5 级全部逐项一致（0 警告）**。等级 N 的激活条件 = 所列每种音符计数（等级）都 ≥ 对应值；任意一档不满足就只能取更低档，全部不满足 = 未激活（0 级）。
  - 常见阈值：h1 多为 10/25/40/55/70；h2 常见 15/30/45/60/75，也有 10/25/…、15/30/… 等，**以 `levels[i].requirements` 为准**。
  - `SecondarySkill.json` 的 `Score` 字段为 120/240/360/480/600（=120×Level，仅见规律，游戏中未见直接引用，模块原样保留为 `levels[i].score`，不参与计算）。
  - 每条 `SecondarySkill` 还有 `EffectId: [a, b]`（如 `[3001101, 3001121]`）。**除 1 条例外（见 2.4），这些 id 在仓库所有 bin 表中都查不到**（没有 Effect 表）；数值直接用 `params` + `descCN` 即可，不需要追 Buff 表。
- **中文描述**：`disc.json[*].secondarySkill1/2.descCN` 是唯一中文来源（`CN/language/zh_CN` 下没有 SecondarySkill.json）；`SecondarySkill.json` 里只有英文 key `Name/Desc`。站内 `disc-skills.json` 的 `h1/h2.name/desc` 是 build-skills 清洗后的版本（去掉 `##名称#编号#` 标记为普通文字、`\u000b`→空格；注意站内清洗把段落分隔也压成空格，原 `descCN` 用 `\u000b` 分段更利于解析）。
- **h1/h2 对应**：`h1 = secondarySkill1`、`h2 = secondarySkill2`。3 星无协奏；4 星只有 h1；5 星 h1+h2（数据校验：3星17张无、4星26张仅h1、5星73张有h1+h2）。
- **谁生效**：协奏技能只对**主位**秘纹生效（与主旋律技能一样），辅位只贡献音符（社区结论）。且要按上一条的**音符等级条件**实际达到某级才生效。

### 2.2 子句解析：条件子句 vs 无条件（常驻）子句

`descCN` 用 `\u000b` 分段，每段是一个独立子句（结算上可分开看）。模块把每个子句拆成 clause，并做：

1. **条件判定 `conditional`**：段内出现时机/前提/层数/目标限制等触发词即视为有条件：`时、后、如果、若、每层、累计、消灭、战斗开始、触发、附带、拥有、满层、首次、在场、基于、获得、对精英及以上目标、对普通目标、弱点、可叠加、施放、被命中、恢复、召唤、命中、结束、转化为、额外效果、该效果、每N、高于、至少…`。
2. **数值抽取**：把每个 `{n}` 按上下文判定为属性/持续时长/层数/次数/间隔/能量/防御等（如「攻击力提升{1}」「提升{1}攻击力」「技能和绝招伤害提升{1}」「全队火系伤害提升{1}」「水系技能伤害提升{1}」「技能暴击伤害提升{1}」「该目标受到风系伤害提升{1}」→ 易伤 `vuln`）。
3. **受益对象 `scope`**：解析出 `team`（全队/队伍中/己方）、`elements`（某系）、`positions`（`main` 主控 / `support` 援护）、`classes`（`vanguard` 先锋 / `balanced` 均衡 / `support` 辅助）、`affiliations`（花令旅团）、`anyOf`（「火系角色和花令旅团成员」是并集）、`self`、`enemy`（易伤/减益给敌方）、`minion`。
4. **继承**：同一技能后一句的「该效果额外提升{n}」会继承前一句的属性与 scope；214027 h1 的「队伍中火系角色技能伤害提升{1}，对附带「燃烧」的目标额外提升{2}」拆成前句常驻 + 后句条件（`inherits:true`、`scope.enemy:true`）。

**无条件（常驻）的定义**：子句不含上面任一触发词，即不依赖施放/命中/受击/护盾/层数/目标状态/时间，抽到的是纯属性提升。模块输出：
- `clauses[i].static === true`：非条件且有数值效果；
- `unconditionalClauses` / `conditionalClauses`；
- `unconditionalEffects`：所有常驻效果（含防御向 `dmgReduction`/`defFlat`）；
- `staticTotalsByLevel[0..4]`：把常驻效果按等级求和（**忽略 scope 的粗汇总**，且 `dmgReduction/defFlat` 不进伤害合计；`minionDmg` 单独字段）；
- `hasStaticBonus`：是否存在对输出有意义的常驻加成（43 条协奏技能为 true；纯防御向不计）。

### 2.3 无条件数值的统计结果（全量 116 张 / 172 条协奏技能）

- 只有 **43 条协奏技能**带常驻输出加成，来自 **41 种不同的常驻子句**；其余 ~199 种子句（时/层数/护盾/印记/特定目标/满层后额外效果等）均为条件效果，**不应默认计入打桩**。
- 其中 2 张秘纹的 h1 仅含防御向常驻（`dmgReduction`，不计 DPS）：214018（风系主控受伤降低）、214019 h1（火系主控受伤降低）等；`unconditionalEffects` 仍会列出，由调用方决定是否使用。
- 214041 h1（启程的礼物·礼炮齐鸣）同时有「火系主控技能伤害提升」和「火系援护仆从伤害提升」——都是常驻，但作用对象不同（`scope.positions`），用 `applyStaticBonuses` 按角色档案过滤即可。

常驻子句全表（`{n}` 为占位符；数值随协奏等级 1..5 递增）：

| # | 常驻子句（清洗后） | 属性 | 参数 | 作用域要点 |
|---|---|---|---|---|
| 1 | 全队光系伤害提升{1}。 | elementDmg.light | {1} | team+light |
| 2 | 队伍中水系角色技能伤害提升{1}。 | skillDmg | {1} | team+water |
| 3 | 队伍中暗系角色绝招伤害提升{1}。 | ultDmg | {1} | team+dark |
| 4 | 全队水系伤害提升{1}。 | elementDmg.water | {1} | team+water |
| 5 | 全队风系伤害提升{1}。 | elementDmg.wind | {1} | team+wind |
| 6 | 全队火系伤害提升{1}。 | elementDmg.fire | {1} | team+fire |
| 7 | 风系主控角色受到伤害降低{2}。 | dmgReduction | {2} | main+wind（防御向） |
| 8 | 火系主控角色受到伤害降低{2}。 | dmgReduction | {2} | main+fire（防御向） |
| 9 | 队伍中火系角色攻击力提升{1}。 | atkPct | {1} | team+fire |
| 10 | 光系主控角色受到伤害降低{2}。 | dmgReduction | {2} | main+light（防御向） |
| 11 | 队伍中光系角色普攻和技能伤害提升{1}。 | normalDmg + skillDmg | {1} | team+light |
| 12 | 水系主控角色受到伤害降低{2}。 | dmgReduction | {2} | main+water（防御向） |
| 13 | 队伍中水系角色普攻和技能伤害提升{1}。 | normalDmg + skillDmg | {1} | team+water |
| 14 | 暗系主控角色受到伤害降低{2}。 | dmgReduction | {2} | main+dark（防御向） |
| 15 | 地系主控角色受到伤害降低{2}。 | dmgReduction | {2} | main+earth（防御向） |
| 16 | 队伍中地系角色技能和绝招伤害提升{1}。 | skillDmg + ultDmg | {1} | team+earth |
| 17 | 队伍中风系角色绝招伤害提升{1}。 | ultDmg | {1} | team+wind |
| 18 | 队伍中火系角色技能伤害提升{1}（214027 h1 前半句） | skillDmg | {1} | team+fire |
| 19 | 队伍中地系角色攻击力提升{1}。 | atkPct | {1} | team+earth |
| 20 | 光系主控角色普攻和技能伤害提升{1}。 | normalDmg + skillDmg | {1} | main+light |
| 21 | 队伍中光系角色技能伤害提升{1}。 | skillDmg | {1} | team+light |
| 22 | 队伍中火系角色技能伤害提升{1}。 | skillDmg | {1} | team+fire |
| 23 | 火系主控角色的技能伤害提升{1}。 | skillDmg | {1} | main+fire |
| 24 | 火系援护角色的仆从伤害提升{2}。 | minionDmg | {2} | support+fire（仆从，默认不进 acc） |
| 25 | 地系均衡角色攻击力提升{1}。 | atkPct | {1} | balanced+earth |
| 26 | 地系主控角色的普攻伤害提升{2}。 | normalDmg | {2} | main+earth |
| 27 | 地系均衡角色技能暴击伤害提升{1}。 | skillCritDmg | {1} | balanced+earth |
| 28 | 暗系均衡角色暴击伤害提升{1}。 | critDmg | {1} | balanced+dark |
| 29 | 风系主控角色绝招伤害提升{1}。 | ultDmg | {1} | main+wind |
| 30 | 队伍中水系角色攻击力提升{1}。 | atkPct | {1} | team+water |
| 31 | 全队攻击力提升{1}。 | atkPct | {1} | team（无元素限制） |
| 32 | 全队全元素伤害提升{1}。 | elementDmg 全六系 | {1} | team；六系都加 |
| 33 | 暗系均衡角色绝招伤害提升{1}。 | ultDmg | {1} | balanced+dark |
| 34 | 全队地系伤害提升{1}。 | elementDmg.earth | {1} | team+earth |
| 35 | 队伍中水系角色暴击伤害提升{1}。 | critDmg | {1} | team+water |
| 36 | 队伍中水系角色绝招伤害提升{1}。 | ultDmg | {1} | team+water |
| 37 | 风系均衡角色造成的普攻和技能伤害提升{1}。 | normalDmg + skillDmg | {1} | balanced+wind |
| 38 | 队伍中风系角色攻击力提升{1}。 | atkPct | {1} | team+wind |
| 39 | 全队水系技能伤害提升{1}。 | skillDmg（damageElement=water） | {1} | team+water；仅水系技能伤害 |
| 40 | 队伍中地系角色技能伤害提升{1}。 | skillDmg | {1} | team+earth |
| 41 | 队伍中火系角色和花令旅团成员攻击力提升{1}。 | atkPct | {1} | anyOf: 火系 OR 花令旅团 |

带常驻加成的 43 条协奏技能（Lv.1 → Lv.5 的粗汇总，`%` 为小数×100）：

| 秘纹 sid | 名称 | 星级 | 协奏 | 技能名 | Lv.1 常驻 | Lv.5 常驻 |
|---|---|---|---|---|---|---|
| 214003 | 你与我相似 | 5 | h1 | 命运爆发 | elem.light=1% | elem.light=5% |
| 214005 | 晴之花 | 5 | h2 | 彷若昨日 | skillDmg=4% | skillDmg=20% |
| 214006 | 魔女的秋千 | 5 | h2 | 雁过留痕 | ultDmg=6% | ultDmg=30% |
| 214008 | 飞越青空 | 5 | h1 | 幸福气球 | elem.water=5% | elem.water=25% |
| 214015 | 鹿鸣 | 5 | h1 | 流淌于梦的清风 | elem.wind=2.5% | elem.wind=12.5% |
| 214016 | 春日纪事 | 5 | h1 | 暖风融雪 | elem.wind=6% | elem.wind=30% |
| 214017 | 花火 | 5 | h1 | 拥入怀抱的暖意 | elem.fire=4% | elem.fire=20% |
| 214019 | 一发破的 | 5 | h2 | 热斗激奏 | atkPct=2.5% | atkPct=12.5% |
| 214020 | 闪光之时 | 5 | h2 | 友情的闪光 | normalDmg=3%,skillDmg=3% | normalDmg=15%,skillDmg=15% |
| 214021 | 因缘而聚 | 5 | h2 | 同心的瞬间 | normalDmg=3%,skillDmg=3% | normalDmg=15%,skillDmg=15% |
| 214023 | 涂鸦彩虹 | 5 | h2 | 干完这票就跑 | skillDmg=3%,ultDmg=3% | skillDmg=15%,ultDmg=15% |
| 214024 | 一二三，跳！ | 5 | h1 | 潇洒速降 | ultDmg=6% | ultDmg=30% |
| 214027 | 龙飞凤舞 | 5 | h1 | 泼墨狂草 | skillDmg=4% | skillDmg=20% |
| 214028 | 白日花园 | 5 | h1 | 芬芳幻象 | ultDmg=8% | ultDmg=40% |
| 214029 | 猫之珍藏 | 5 | h1 | 喵神诅咒 | elem.fire=6% | elem.fire=30% |
| 214036 | 迷途的朝圣者 | 5 | h1 | 铁与爱的怀抱 | atkPct=2.5% | atkPct=12.5% |
| 214038 | 波光漫游 | 5 | h1 | 粼粼共舞 | normalDmg=5%,skillDmg=5% | normalDmg=25%,skillDmg=25% |
| 214039 | 夏日栖息地 | 5 | h1 | 一望无际的晴空 | skillDmg=3% | skillDmg=15% |
| 214040 | 勇气之拳 | 5 | h1 | 名为团长的热情 | skillDmg=5% | skillDmg=25% |
| 214041 | 启程的礼物 | 5 | h1 | 礼炮齐鸣 | skillDmg=2.4%,minionDmg=5% | skillDmg=12%,minionDmg=25% |
| 214042 | 酒暖灯明时 | 5 | h1 | 温润绵长 | atkPct=2%,normalDmg=5% | atkPct=10%,normalDmg=25% |
| 214044 | 罗帷春染岁朝新 | 5 | h1 | 此谓灵丹妙药 | skillCritDmg=15% | skillCritDmg=35% |
| 214045 | 繁花幻梦 | 5 | h1 | 落瓣烟消 | critDmg=15% | critDmg=35% |
| 214046 | 冬夜后的黎明 | 5 | h1 | 踏雪无痕 | ultDmg=7% | ultDmg=35% |
| 214047 | 信笺乘风而去 | 5 | h1 | 词句融为思念 | atkPct=3% | atkPct=15% |
| 214049 | 星光的印记 | 5 | h1 | 踏上星途 | atkPct=10% | atkPct=20% |
| 214049 | 星光的印记 | 5 | h2 | 记忆共鸣 | elem.*=10%（六系） | elem.*=20%（六系） |
| 214050 | 夜宴谜影 | 5 | h1 | 黯影同律 | ultDmg=6% | ultDmg=30% |
| 214051 | 星之所向 | 5 | h1 | 开始「对话」 | elem.light=4% | elem.light=20% |
| 214052 | 奇迹一触 | 5 | h1 | 幻想星穹 | elem.earth=1% | elem.earth=5% |
| 214053 | 欢聚时刻 | 5 | h2 | 黑暗庆典 | atkPct=2% | atkPct=10% |
| 214054 | 微小的乐园 | 5 | h1 | 发条华尔兹 | elem.earth=6% | elem.earth=30% |
| 214055 | 浮光掠影 | 5 | h1 | 碧海回音 | critDmg=12% | critDmg=28% |
| 214056 | 斑驳夏影 | 5 | h1 | 夏日私语 | ultDmg=6% | ultDmg=30% |
| 214059 | 飞吧，笼中鸟 | 5 | h1 | 梦想之翼 | normalDmg=5%,skillDmg=5% | normalDmg=25%,skillDmg=25% |
| 214060 | 荣誉时刻 | 5 | h1 | 光辉道路 | atkPct=2.4% | atkPct=12% |
| 214061 | 睡前童话 | 5 | h1 | 空白绘本 | skillDmg=4% | skillDmg=20% |
| 214068 | 帐幕下的酣梦 | 5 | h1 | 觅迹之击 | elem.earth=4% | elem.earth=20% |
| 214069 | 紧急救援 | 5 | h1 | 领域扫描 | skillDmg=3% | skillDmg=15% |
| 214070 | 乐在其中 | 5 | h1 | 红枫漫舞 | elem.fire=4% | elem.fire=20% |
| 214071 | 欢迎回家 | 5 | h1 | 聚火成炬 | atkPct=2% | atkPct=10% |
| 214072 | 掌间星芒 | 5 | h1 | 摘星揽风 | elem.wind=5% | elem.wind=25% |
| 214073 | 谢幕时刻 | 5 | h1 | 雪夜剧场 | atkPct=1.6% | atkPct=8% |

（其中 214049 h2 的六系各 10%→20%；表中 `elem.*` 表示 water/fire/wind/earth/light/dark 六个字段都相同。）

### 2.4 条件效果与例外

- 除上表外的子句全是条件/触发式：例如 213001 h1「主控角色释放技能时，援护角色技能伤害提升{1}，持续{2}秒 / 主控角色释放绝招时，援护角色绝招伤害提升{3}，持续{4}秒」；也有 `该效果额外提升`、`可叠加{n}层`、`每层...`、`如果...`、`对附带「X」的目标`、`对精英及以上目标`、`对X系弱点目标`、`本次伤害提升`、`该目标受到...提升`（易伤，敌方 debuff）等。它们都被标注 `conditional:true`、`triggers:[...]`，不进入常驻。
- 214018/214019/214020/214021/214022/214023 h1 的常驻部分只有「X系主控角色受到伤害降低」——属于减伤，不进输出合计。
- 214027 h1（龙飞凤舞·泼墨狂草）的 desc 是一个混合句：「队伍中火系角色技能伤害提升{1}，对附带燃烧的目标额外提升{2}。」模块拆成两条 clause：前句 `static:true`（skillDmg, {1}），后句 `conditional:true, inherits:true, scope.enemy:true`（额外 +{2}，仅对燃烧目标）。
- 214049 h1/h2 的 `params` 源数据每级有**多余且重复 `%` 的第二参数**（`"10%,10%%/12%,12%%/…"`），描述只引用 `{1}`；模块取 `{1}` 得到 10/12/14/16/20%，对 `10%%` 做了容错（`sanitizeToken`），不会产生 NaN。
- 唯一的 EffectId 可落地例外：`SecondarySkill 4021101`（GroupId 40211，214012 h1）的 `EffectId[1]=4021120` 命中 `OnceAdditionalAttributeValue`（`AttributeType1:17, Value1:2000`，5 级相同），但该技能 `EffectId[0]=4021101` 仍不在表中；主技能侧也只有 4012 组（214012 主技能）的 `[4012001..4012006]` 命中 Buff/BuffValue（仅含 Buff 壳与 `Effects:[id]`，数值同样在缺失的 Effect 表）。**结论：不要依赖 EffectId 追值，统一读 `ParamN`。**

---

## 3. 模块 API（`tools/dps-note-lib.js`）

```js
const notes = require('./tools/dps-note-lib.js');
const tables = notes.loadTables('tools/ss-data');           // 可省略 dataDir，默认 tools/ss-data；带缓存
```

约定：所有百分比输出为小数（`0.03` = 3%），与 `assets/js/dps.js` 的 `acc` 同口径；原始字符串保留在 `valuesRaw` / `raw`。

### 3.1 总入口

```js
const extras = notes.describePatternNotes(discRawEntry, discSkillsEntry, dataDir);
// 等价别名：notes.extractPatternExtras(...)
```
- `discRawEntry`：`disc.json[sid]` 原始对象；也接受 `'214049'` 这类 sid 字符串（自动读 `dataDir/disc.json`）。
- `discSkillsEntry`：`assets/data/disc-skills.json[pid]`（可省略/null；省略时 h1/h2/supportNote 以 disc.json 为准）。
- `dataDir`：ss-data 目录（可省略；传了 tables 对象也接受）。
- 返回：
```text
{
  id, sid, name, nameCN, star, element, tag,
  support: { phaseCount:9, phases:[Phase...], noteDefs:[…用到的音符…], maxPhaseCounts:{noteId:count} },
  phases,                 // = support.phases
  noteDefs,               // = support.noteDefs
  secondary: { h1: DescribedSecondary|null, h2: DescribedSecondary|null },
  h1, h2,                 // 同 secondary.h1/h2
  main: DescribedMain,    // 主旋律技能轻量解析（6 级），非本任务重点
  promoteGroup: { groupId, ok, issues },  // 与 SubNoteSkillPromoteGroup 的交叉校验
  warnings: []
}
```
`Phase`：`{ phase, levelMin, levelMax, counts:{'90011':n,...}, byMelody:{'Melody of Pummel':n,...}, notes:[{noteId,key,melody,nameCN,count,stat,element,perNote}], total, unknown }`。

### 3.2 音符相关

| API | 说明 |
|---|---|
| `getNoteDefs(dataDir?)` | 13 种音符定义：`noteId,key,short,melody,nameCN,stat,element,perNoteRaw,perNote,perNotePct,brief,desc,scores,maxLevel(99),scorePerNote(15),linearScores,effectIds,param2` |
| `phaseForLevel(level)` | 等级 → 阶段 `clamp(floor(level/10),0,8)`；1-9→0，10-19→1，…，80-90→8 |
| `levelFromNotes(count, defOrId?)` | 音符数 → 等级（1 音符=1 级=15 分，上限 99；超 99 封顶） |
| `describeNoteCount(noteIdOrKey, count, dataDirOrTables?)` | 单音符明细：`{noteId,key,nameCN,count,level,score,capped,stat,element,perNote,perNoteRaw,bonus,bonusPct,brief}` |
| `noteBonusesFromCounts(counts, dataDirOrTables?)` | **常用**。`counts` 键可为 noteId/ Melody 名 / 前端 key / 中文名；返回 `{atkPct,hpPct,critRate,critDmg,normalDmg,skillDmg,ultDmg,elementDmg:{water,fire,wind,earth,light,dark},totalElementDmg,details:[…],counts,levels,unknown}` |
| `normalizeNoteCounts(counts, tables?)` | 归一化为 `{counts:{'90011':n}, unknown:{}}` |
| `sumNoteCounts(...sources)` | 合并多份计数（支持计数对象 / `{counts}` / `{counts,byMelody}` / 数组）；返回 `{'90011':n}` |
| `noteCountsByPhase(discRawEntry, discSkillsEntry?, dataDir?)` | 解析 9 个阶段（返回数组） |
| `discNoteCountsAtLevel(discRawEntry, level, discSkillsEntry?, dataDir?)` | 某等级时该秘纹作为辅位提供的 `{phase,level,counts,byMelody,notes,total}` |
| `teamNoteCounts(discs, opts?)` | **新增**。`discs:[{discRawEntry,discSkillsEntry?,level,slot}]`，`slot:'main'|'sub'|'support'`；默认**只累加辅位**（`slot==='main'` 跳过，`opts.includeMain` 可强制计入）。返回 `{counts,phases,byDisc,skippedMain}`；`opts.dataDir` 可指定 |
| `verifyPromoteGroup(discRawEntry, dataDirOrTables?)` | 校验 `supportNote` 与 `SubNoteSkillPromoteGroup` 是否一致，返回 `{groupId,ok,issues}` |

### 3.3 协奏 / 副调相关

| API | 说明 |
|---|---|
| `describeSecondarySkill(rawSec, discSkillsSec?, dataDirOrTables?, opts?)` | 解析单条协奏技能（通常直接经 `extras.h1/h2` 拿）。`opts.key` 可为 `'h1'|'h2'` |
| `secondaryLevelForCounts(describedSec, counts)` | 给定音符计数求可达到的协奏等级：`{level(0=未激活), active, next:{level,requirements,requirementText}|null}` |
| `applyStaticBonuses(acc, node, opts)` | **推荐接入方式**。把「常驻」加成按角色档案过滤后累加进 `acc`：`opts={level:1..5, profile:{element:'fire',position:'main'|'support',cls:'vanguard'|'balanced'|'support',affiliation:'花令旅团',self:false}, includeMinion:false}`。`acc` 可用 `{atkPct,critRate,critDmg,normalDmg,skillDmg,ultDmg,elementDmg:{...}}`，写入 `acc.normal/acc.skill/acc.ult`（与 `dps.js` 一致），暴击子类写入 `skillCritRate/skillCritDmg/normalCritDmg/ultCritDmg` 等 |
| `matchesScope(scope, profile)` | 判断 scope 是否作用于给定角色档案（enemy 恒 false；anyOf、positions/classes/elements/affiliations 全部匹配） |
| `totalsFromEffects(effects, levelIdx)` | 粗汇总（忽略 scope/enemy）——一般不用自己调，`staticTotalsByLevel` 已给 |

`DescribedSecondary` 结构：
```text
{
  id, groupId, key:'h1'|'h2', name, nameCN, icon, descRaw, desc(清洗后纯文本),
  maxLevel:5,
  levels: [{ level, params:{'1':'3%','2':'12',...}, paramsRaw:[…], values:[小数/数…],
             requirements:{'90013':10,...}, requirementsByMelody:{'Melody of Burst':10,...},
             requirementText:'暴发之音≥Lv.10、技巧之音≥Lv.10、绝招之音≥Lv.10',
             score:120, effectIds:[…] }],
  paramsLevels: [[…5级…]],
  clauses: [Clause…],
  unconditionalClauses, conditionalClauses,
  unconditionalEffects: [Effect…],        // 常驻效果（含防御向）
  staticTotalsByLevel: [Totals×5],        // 粗汇总（dmgReduction/defFlat 不计入伤害合计；另含各自字段）
  hasStaticBonus: boolean,                // 是否有对输出有意义的常驻加成
  warnings: []
}
```
`Clause`：`{ raw, text, conditional, triggers:[…], static, defensive, effects:[Effect…], meta:{durationParam,stacksParam,stacksFixed,intervalParam,countParams,thresholdParam,perStack} }`。
`Effect`：`{ stat, element?, damageElement?, damageType?, valueParam(1-based), values:[5级小数], valuesRaw:[5级原文], inherits, vuln, clauseConditional, scope }`。
`Totals` 字段：`atkPct, hpPct, critRate, critDmg, normalDmg, skillDmg, ultDmg, minionDmg, markDmg, allDmg, skillCritRate, skillCritDmg, normalCritDmg, ultCritDmg, dmgReduction, defFlat, elementDmg:{water..dark}`。
如遇尚未覆盖的写法，`effect.stat` 不会乱填；`meta` 里记录占位符用途，`clauses[].text` 永远保留可读原文供人工核对。

### 3.4 接入 dps.js 的建议骨架（仅供 lead 参考，本任务未改 dps.js）

```js
const notes = require('./tools/dps-note-lib.js');
const discRaw = JSON.parse(fs.readFileSync('tools/ss-data/disc.json','utf8'));
// st.sub 的 pid → patterns.json 的 sid → discRaw[sid]
const subDiscs = st.sub.filter(Boolean).map(pid => {
  const pat = findPattern(pid); const raw = discRaw[String(pat.sid)];
  const ds = DATA.discSkills[pid];
  return { discRawEntry: raw, discSkillsEntry: ds, level: PAT_LEVEL, slot: 'sub' };
});
const teamNotes = notes.teamNoteCounts(subDiscs);              // 只算辅位初始音符
// 若希望计入局内掉落：const finalCounts = notes.sumNoteCounts(teamNotes.counts, userAssumeCounts);
const nb = notes.noteBonusesFromCounts(teamNotes.counts);      // {atkPct, critRate, critDmg, normalDmg, skillDmg, ultDmg, elementDmg{...}}
// 对每个角色：acc 累加 nb.atkPct/nb.critRate/nb.critDmg/nb.normalDmg/nb.skillDmg/nb.ultDmg，acc.elemental += nb.elementDmg[char.element]
// 协奏：只对主位秘纹（st.main）的 h1/h2，先按队内音符等级求等级：
st.main.filter(Boolean).forEach(pid => {
  const pat = findPattern(pid); const raw = discRaw[String(pat.sid)];
  const ext = notes.describePatternNotes(raw, DATA.discSkills[pid], 'tools/ss-data');
  [ext.h1, ext.h2].forEach(sec => {
    if (!sec) return;
    const lv = notes.secondaryLevelForCounts(sec, teamNotes.counts).level;
    if (!lv) return;
    notes.applyStaticBonuses(acc, sec, { level: lv, profile: { element: char.element, position: i === 0 ? 'main' : 'support', cls: char.role, affiliation: char.affiliation } });
  });
});
```
注意：`dps.js` 当前把 `st.main` 与 `st.sub` 都当秘纹属性/主效果来源，本模块不改变其既有行为；接入时请按游戏规则只让 `st.sub` 贡献初始音符、只让 `st.main` 的协奏生效（若 lead 决定简化，可调整）。

---

## 4. 数据校验与边界

- 116/116 张秘纹：`describePatternNotes` 无 warning；`supportNote ↔ PromoteGroup.Phase 0..8` 1044/1044 匹配；`PromoteGroup` 另有 6 个无对应秘纹的 GroupId（3027~3032，音符数量呈 1..9 递增，疑似未实装/测试数据，未使用）。
- 172/172 条协奏技能：`disc.json.params` 与 `SecondarySkill.ParamN` 逐级逐参数一致；`requirements` 与 `NeedSubNoteSkills` 逐项一致；每级需求单调不减；`levels` 均 5 级。
- 41 个常驻子句抽取无遗留占位符；16 个条件子句仍有非伤害类占位符未结构化（触发条件文本、能量/层数等），已保留在 `text/meta` 中，不影响常驻数值。
- `disc-skills.json` 的 `pNNN` 与 `disc.json` 的 `sid` 不是数字相等关系，务必用 `patterns.json` 的 `p.sid` 或直接传原始条目；`extractPatternExtras` 传 sid 字符串时会自动从 `dataDir/disc.json` 取。
- 源数据小瑕疵：214049 协奏 params 的 `10%%` 重复百分号已容错；主技能/协奏 desc 里 `##名称#编号#` 富文本已被 `cleanCn` 去标记，原 `descCN` 保留在 `descRaw`。
- 外部规则的时效性：「音符等级=数量」「每级数值=Param1」「辅位才提供音符」「协奏仅主位生效」来自 2025-2026 社区资料并与数据表吻合；若版本更新出现新 `SubNoteSkill`/新档位，模块按表自动读取，无需改代码（`NOTE_DEFS` 的 id→key 映射若新增音符类型则需补一条）。

## 5. 证据来源

- 仓库数据：`tools/ss-data/disc.json`、`tools/ss-data/EN/bin/SubNoteSkill.json`、`SubNoteSkillPromoteGroup.json`、`SecondarySkill.json`、`MainSkill.json`、`tools/ss-data/CN/language/zh_CN/SubNoteSkill.json`、`MainSkill.json`、`assets/data/disc-skills.json`、`assets/data/patterns.json`、`assets/js/data.js`、`assets/js/main.js`（3165 行音符档位注释、3119-3203 行协奏渲染）。
- BWiki 秘纹页（实机文本）：<https://wiki.biligame.com/stellasora/飞越青空>、<https://wiki.biligame.com/stellasora/星光的印记>、<https://wiki.biligame.com/stellasora/鹿鸣>。
- Namu wiki「별의 탑 탐색」（音符每级效果、最高 99 级）：<https://namu.wiki/w/별의%20탑%20탐색>。
- NGA 讨论（3 主位 + 3 辅位、主位/辅位生效范围、1 音符=15 分）：<https://ngabbs.com/read.php?tid=46180541>、<https://ngabbs.com/read.php?tid=45629077>。
- GameKee「秘纹基础知识/音符权重/秘纹协奏」：<https://www.gamekee.com/stellasora/705623.html>；「塔8纪录发育指南」：<https://www.gamekee.com/stellasora/705111.html>。
