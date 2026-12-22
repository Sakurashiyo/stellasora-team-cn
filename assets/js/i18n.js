/**
 * i18n.js —— 全站日语 / 英语界面
 *
 * 做法：站点数据和逻辑一律保持中文（流派、潜能名等同时是逻辑键和配队存档键），
 * 只在「显示」这一层替换：
 *   · 固定界面文字：下面的 messages / patterns
 *   · 游戏名词和描述：assets/i18n/<语言>.json（tools/build-i18n.js 生成）
 *   · 页面上的文本节点和提示属性由 MutationObserver 统一翻译
 * 中文模式下不做任何事。管理员手写的内容（队伍名、简介、更新日志等）保持原文。
 */
const I18N = (() => {
  // 中文原文: [English, 日本語]
const messages = {
    '首页': ['Home', 'ホーム'],
    '旅人': ['Trekkers', '巡遊者'],
    '秘纹': ['Discs', 'ロスレコ'],
    '配队': ['Teams', '編成'],
    '统计': ['Stats', '統計'],
    '星塔旅人配队一览': ['Stella Sora Teams', 'ステラソラ 編成一覧'],
    '语言': ['Language', '言語'],
    '切换深色模式': ['Switch to dark mode', 'ダークモードに切り替え'],
    '切换到深色模式': ['Switch to dark mode', 'ダークモードに切り替え'],
    '切换到浅色模式': ['Switch to light mode', 'ライトモードに切り替え'],
    '管理员登录': ['Admin sign-in', '管理者ログイン'],
    '请输入管理员密码': ['Enter the admin password', '管理者パスワードを入力'],
    '密码错误': ['Incorrect password', 'パスワードが違います'],
    '取消': ['Cancel', 'キャンセル'],
    '登录': ['Sign in', 'ログイン'],
    '管理员': ['Admin', '管理者'],
    '退出': ['Sign out', 'ログアウト'],
    '配队方案': ['Team Builds', '編成一覧'],
    '搜索旅人': ['Search Trekkers', '巡遊者を検索'],
    '输入旅人名字，会自动切到对应元素': ['An exact Trekker name selects their element.', '巡遊者の名前が一致すると、対応する属性に切り替わります。'],
    '+ 新建配队': ['+ New team', '+ 編成を作成'],
'共': ['Total:', '全'],
    '个配队 · 3 名上场旅人 + 3 主位秘纹 + 3 辅位秘纹': ['teams · 3 Trekkers + 3 main Discs + 3 support Discs', '件の編成 · 巡遊者3人 + メインロスレコ3枚 + サブロスレコ3枚'],
    '元素': ['Element', '属性'],
    '流派': ['Playstyle', 'ビルド'],
    '强度': ['Power', '評価'],
    '适用场合': ['Use case', '適正'],
    '适用': ['Use case', '適正'],
    '全部': ['All', 'すべて'],
    '水': ['Aqua', '水'],
    '火': ['Ignis', '火'],
    '风': ['Ventus', '風'],
    '土': ['Terra', '地'],
    '光': ['Lux', '光'],
    '暗': ['Umbra', '闇'],
    '普攻流': ['Auto Attack', '通常攻撃型'],
    '技伤流': ['Skill DMG', 'スキル型'],
    '绝招流': ['Ultimate', '必殺技型'],
    '印记流': ['Mark', '印型'],
    '仆从流': ['Minion', '従者型'],
    '混伤流': ['Mixed DMG', 'ハイブリッド型'],
    '力大转飞，跨属执法': ['Top tier, even off-element', '環境トップ・属性無視'],
    '环境优解，对策使用': ['Strong in the right matchup', '環境最適・対策枠'],
    '中规中矩，常规配队': ['Solid general-purpose team', '標準・汎用編成'],
    '未来可期，静静等待': ['Promising but needs support', '将来性あり（パーツ待ち）'],
    '数值过低，时代淘汰': ['Underpowered for current content', '火力不足・型落ち'],
    '娱乐配队，仅供参考': ['For fun', 'ネタ・ロマン編成'],
    '单体环境': ['Single target', '単体戦'],
    '群体环境': ['Multiple targets', '複数戦'],
    '新手向': ['Beginner-friendly', '初心者向け'],
    '没有符合筛选条件的配队': ['No teams match these filters.', '条件に一致する編成がありません。'],
    '没有找到包含「{query}」的配队': ['No teams found for “{query}”.', '「{query}」を含む編成が見つかりません。'],
    '还没有配队方案，点「新建配队」开始': ['No team builds yet.', '編成はまだありません。「編成を作成」から始めましょう。'],
    '潜能总等级': ['Total Potential Level', '素質の合計レベル'],
    '✓ 已设置预设码': ['✓ Preset code available', '✓ プリセットコードあり'],
    '未设置预设码': ['No preset code set', 'プリセットコード未設定'],
    '暂无预设码': ['No preset code', 'コードなし'],
    '复制预设码': ['Copy preset code', 'プリセットコードをコピー'],
    '✓ 已复制': ['✓ Copied', '✓ コピーしました'],
    '查看': ['View', '詳細'],
    '编辑': ['Edit', '編集'],
    '删除': ['Delete', '削除'],
    '推荐配队': ['Recommended team', 'おすすめ編成'],
    '未命名配队': ['Unnamed team', '名称未設定の編成'],
    '未找到该配队': ['Team not found', '編成が見つかりません'],
    '返回配队方案': ['Back to team builds', '編成一覧に戻る'],
    '预设码': ['Preset Code', 'プリセットコード'],
    '复制': ['Copy', 'コピー'],
    '队伍简介': ['Overview', '編成概要'],
    '暂无简介': ['No overview yet.', '概要はまだありません。'],
    '前往原攻略': ['Original guide', '元の攻略記事へ'],
    '前往原攻略（在新标签页打开）': ['Open the original guide in a new tab', '元の攻略記事を新しいタブで開く'],
    '上场旅人 & 潜能': ['Trekkers & Potentials', '巡遊者＆素質'],
    '先锋': ['Vanguard', 'アタッカー'],
    '均衡': ['Versatile', 'バランサー'],
    '辅助': ['Support', 'サポーター'],
    '选择旅人': ['Select a Trekker', '巡遊者を選択'],
    '选择秘纹': ['Select a Disc', 'ロスレコを選択'],
    '备选': ['Alternative', '代用候補'],
    '主位秘纹': ['Main Discs', 'メインロスレコ'],
    '主位备选秘纹': ['Alternative Main Discs', 'メインロスレコ代用候補'],
    '辅位秘纹': ['Support Discs', 'サブロスレコ'],
    '辅位备选秘纹': ['Alternative Support Discs', 'サブロスレコ代用候補'],
    '（上限 5 个）': ['(up to 5)', '（最大5枚）'],
    '队伍标签': ['Team Tags', '編成タグ'],
    '暂无标签': ['No tags yet.', 'タグはまだありません。'],
    '保存': ['Save', '保存'],
    '配队名称': ['Team name', '編成名'],
    '复制配队': ['Duplicate team', '編成を複製'],
    '复制一份这个配队（方便做变种/派生配队）': ['Create a copy of this team', 'この編成を複製（派生編成の作成に便利）'],
    '删除配队': ['Delete team', '編成を削除'],
    '更新日期': ['Updated', '更新日'],
    '未设置': ['Not set', '未設定'],
    '取消编辑': ['Cancel editing', '編集をキャンセル'],
    '一键导入': ['Import', 'インポート'],
    '一键生成': ['Generate', '生成'],
    '粘贴游戏内预设码，或点右侧一键生成': ['Paste a game preset code or generate one', 'ゲーム内のコードを貼り付けるか、右側で生成'],
    '使用字体：MiSans，MiSansLatin': ['Fonts: MiSans and MiSansLatin', '使用フォント：MiSans、MiSansLatin'],
    '金潜能': ['Gold Potential', '金素質'],
    '彩潜能': ['Rainbow Potential', '虹素質'],
    '核心潜能': ['Core Potential', 'コア素質'],
    '特有潜能': ['Unique Potentials', '固有素質'],
    '通用潜能': ['Common Potentials', '共通素質'],
    '潜能': ['Potentials', '素質'],
    '潜能等级': ['Potential Level', '素質レベル'],
    '召唤物': ['Minion', '従者'],
    '本站为玩家自制的非官方资料整理工具，与游戏官方无任何关联。站内游戏素材（立绘、头像、图标等）版权归原发行商所有，仅用于资料展示，本站不以任何形式盈利，不提供素材下载。如有侵权或不当之处，请联系 3910443008@qq.com，我会立即删除或调整。': ['This is an unofficial fan-made reference site with no affiliation to the game\'s developers or publisher. Game assets (artwork, portraits, icons and so on) belong to their respective rights holders and are used for reference only. The site makes no profit and offers no asset downloads. For infringement or other concerns, contact 3910443008@qq.com and the content will be removed or corrected promptly.', '当サイトはプレイヤーが作成した非公式の資料サイトであり、ゲーム公式とは一切関係ありません。サイト内のゲーム素材（立ち絵・アイコンなど）の著作権は権利元に帰属し、資料掲載のみを目的としています。営利目的の利用や素材の配布は行っていません。権利侵害などの問題がある場合は 3910443008@qq.com までご連絡ください。速やかに削除・修正いたします。'],
    '等级': ['Level', 'レベル'],
    '主控': ['Main', '主力'],
    '援护': ['Support', '支援'],
    '主控技': ['Main Skill', '主力スキル'],
    '援护技': ['Support Skill', '支援スキル'],
    '绝招': ['Ultimate', '必殺技'],
    '普攻': ['Auto Attack', '通常攻撃'],
    '纹章': ['Emblems', '徽章'],
    '纹章配置': ['Emblem Setup', '徽章構成'],
    '不使用纹章（无流派推荐）': ['No emblems (no recommendation for this playstyle)', '徽章なし（このビルドの推奨なし）'],
    '不使用纹章（无推荐）': ['No emblems (no recommendation)', '徽章なし（推奨なし）'],
    '← 返回秘纹图鉴': ['← Back to Discs', '← ロスレコ図鑑に戻る'],
    '← 返回旅人图鉴': ['← Back to Trekkers', '← 巡遊者図鑑に戻る'],
    '主效果': ['Melody (Main Effect)', 'コア効果'],
    '协奏效果': ['Harmony Effect', 'アシスト効果'],
    '协奏等级': ['Harmony Level', 'アシストレベル'],
    '秘纹等级': ['Disc Level', 'ロスレコレベル'],
    '秘纹阶数': ['Disc Limit Break', 'ロスレコ突破'],
    '无音符需求': ['No note requirement', '必要音符なし'],
    'DPS 估算（理论推测）': ['DPS Estimate (theoretical)', 'DPS試算（理論値）'],
    '按固定输出轴估算 · 不代表实战 · 仅保存在本机': ['Fixed rotation estimate · not real combat · saved in this browser only', '固定ローテ試算 · 実戦値ではありません · このブラウザにのみ保存'],
    '稳态 DPS（满层）': ['Steady-state DPS (max stacks)', '定常DPS（最大スタック）'],
    '1 分钟伤害期望': ['Expected damage, 1 min', '1分間の期待ダメージ'],
    '3 分钟伤害期望': ['Expected damage, 3 min', '3分間の期待ダメージ'],
    '调整计算参数（只保存在本机浏览器，不影响网页默认值）': ['Adjust parameters (saved in this browser only)', '計算条件を調整（このブラウザにのみ保存）'],
    '推荐秘纹（主属性 / 音符 / 协奏常驻）': ['Recommended Discs (stats / notes / always-on Harmony)', '推奨ロスレコ（ステータス / 音符 / 常時アシスト）'],
    '敌方防御（默认 500）': ['Enemy DEF (default 500)', '敵の防御力（初期値500）'],
    '恢复队伍默认': ['Reset to team defaults', '編成の初期値に戻す'],
    '免责声明：': ['Disclaimer: ', 'ご注意：'],
    '本页所有数值': ['All numbers on this page are ', 'このページの数値はすべて'],
    '仅为理论推测': ['theoretical estimates', '理論上の試算です'],
    '，没有模拟实战中的走位、吃拐、爆发窗口、破韧与 buff 覆盖；': ['. Positioning, buff timing, burst windows, Resilience Break and buff uptime are not simulated; ', '。立ち回り、バフ合わせ、バースト時間、ブレイク、バフの維持率は考慮していません。'],
    '实际 DPS 还请玩家自行测试': ['please test real DPS yourself', '実際のDPSはご自身でご確認ください'],
    '，本页数字只适合用来大致比较。': ['; use these figures for rough comparison only.', '。数値は大まかな比較にのみご利用ください。'],
    '实际 DPS 还请玩家自行测试。': ['Please test real DPS yourself.', '実際のDPSはご自身でご確認ください。'],
    '伤害期望是怎么算的？（点开看说明）': ['How is expected damage calculated? (click to expand)', '期待ダメージの計算方法（クリックで展開）'],
    '一句话：': ['In short: ', '概要：'],
    '每个人每秒大约打出「面板 × 每秒技能倍率 × 暴击折算 × 增伤 × 防御系数」，三个人加起来就是全队 DPS。': ['each Trekker deals roughly "stats × skill multiplier per second × average crit × DMG bonus × DEF factor" per second; team DPS is the sum of all three.', '各巡遊者の秒間ダメージは、おおよそ「ステータス × 秒間スキル倍率 × 会心期待値 × 与ダメ補正 × 防御係数」です。3人の合計が編成DPSになります。'],
    '面板怎么来：': ['Stats: ', 'ステータス：'],
    '取角色 90 级的基础攻击（': ['level 90 base ATK (', 'Lv.90の基礎攻撃力（'],
    '尘沙（源初）比较特殊，是按生命上限结算，所以用生命代替攻击': ['a Trekker whose damage scales with max HP uses HP instead of ATK', 'セイナ(原点)は最大HP参照のため、攻撃力の代わりにHPを使用'],
    '）与基础暴击/暴伤，再加上纹章、潜能、天赋、音符、秘纹主属性等加成；攻击类加成先加固定值再乘百分比。具体按当前配队的推荐配置匹配，没推荐技能就按 1 级、纹章留空，可在上面展开修改（只存在本机浏览器）。': [') and base crit stats, plus Emblems, Potentials, talents, notes and Disc stats. Flat ATK is added before percentages. Settings follow the team\'s recommendation; without one, skills are level 1 and Emblems are empty. You can change them above (saved in this browser only).', '）と基礎会心値に、徽章・素質・才能・音符・ロスレコのステータスなどを加算します。攻撃力は固定値を加えてから割合を掛けます。設定は編成の推奨に合わせ、推奨がない場合はスキルLv.1・徽章なしとしています。上の欄から変更可能です（このブラウザにのみ保存）。'],
    '技能倍率：': ['Skill multipliers: ', 'スキル倍率：'],
    '每个技能按游戏数据里每个伤害类型（普攻 / 技能 / 绝招 / 印记 / 仆从）的倍率相加，并乘上数据里写明的重复次数（如 ×7）。': ['each skill adds up its multipliers per damage type (Auto Attack / Skill / Ultimate / Mark / Minion) from game data, times any listed hit count (such as ×7).', '各スキルは、ゲームデータのダメージ種別（通常攻撃 / スキル / 必殺技 / 印 / 従者）ごとの倍率を合計し、明記されたヒット数（×7など）を掛けています。'],
    '释放频率（固定输出轴）：': ['Cast frequency (fixed rotation): ', 'スキル回し（固定ローテ）：'],
    '普攻按每 3 秒打完一套估算；主控技按自身冷却放一次；援护技按自身冷却放一次；绝招按 30 秒一次。也就是默认「技能好了就放、一直站着打」，': ['one Auto Attack string every 3 s; Main and Support Skills on cooldown; Ultimate every 30 s. In other words, skills are used as soon as they are ready while standing still, ', '通常攻撃は3秒で1コンボ、主力・支援スキルはCTごと、必殺技は30秒に1回とします。つまり「撃てるようになったら即撃ち、立ち止まって攻撃し続ける」想定で、'],
    '不模拟吃拐、爆发窗口、破韧、走位与卡刀': ['with no buff timing, burst windows, Resilience Break, movement or animation cancelling', 'バフ合わせ、バースト時間、ブレイク、移動、モーションキャンセルは考慮しません'],
    '按「1 + 暴击率 ×（暴伤 − 1）」折算成平均伤害（暴击率、暴伤按角色面板 + 各类加成，分伤害类型的暴击也各自计算）。': ['Average damage uses "1 + Crit Rate × (Crit DMG − 1)", from stats plus bonuses, computed separately for each damage type.', '「1 + 会心率 ×（会心ダメージ − 1）」で平均化します（ステータスと各種補正を合算し、ダメージ種別ごとに計算）。'],
    '按伤害类型（普攻/技能/绝招/印记/仆从）的增伤与属性增伤分开相乘，互相是乘法关系；其余还有易伤、全伤倍率等会被叠加。': ['Damage-type bonuses (Auto Attack / Skill / Ultimate / Mark / Minion) and elemental bonuses multiply each other; vulnerability and overall multipliers also apply.', 'ダメージ種別（通常攻撃 / スキル / 必殺技 / 印 / 従者）の与ダメ補正と属性ダメ補正は乗算です。被ダメージ増加や全体倍率も反映します。'],
    '敌人防御默认 500，减伤系数 = （3000 − 防御）÷（3000 + 4 × 防御），500 时就是 ×0.5；可以在上面改。': ['Enemy DEF defaults to 500. DEF factor = (3000 − DEF) ÷ (3000 + 4 × DEF), which is ×0.5 at 500. You can change it above.', '敵の防御力の初期値は500です。防御係数 =（3000 − 防御力）÷（3000 + 4 × 防御力）で、500なら×0.5です。上の欄で変更できます。'],
    '1 分钟 / 3 分钟：': ['1 min / 3 min: ', '1分間 / 3分間：'],
    '按实测打桩曲线做了简单暖机拟合——前 30 秒从稳态的 25% 慢慢升到 100%，之后按稳态算（1 分钟 ≈ 稳态 DPS × 48.75，3 分钟 ≈ 稳态 DPS × 168.75）。': ['a simple ramp-up fit: damage rises from 25% to 100% of steady state over the first 30 s (1 min ≈ DPS × 48.75, 3 min ≈ DPS × 168.75).', '最初の30秒で定常値の25%から100%まで上がる簡易モデルです（1分間 ≈ 定常DPS × 48.75、3分間 ≈ 定常DPS × 168.75）。'],
    '已计入：': ['Included: ', '考慮しているもの：'],
    '基础面板与暴击、纹章、潜能的逐级加成、天赋、秘纹主属性 / 音符 / 协奏常驻、各类增伤与全伤倍率、易伤、攻速（只作用于普攻循环）。': ['base stats and crit, Emblems, per-level Potential bonuses, talents, Disc stats / notes / always-on Harmony, damage bonuses and multipliers, vulnerability, and Attack Speed (Auto Attack rotation only).', '基礎ステータスと会心、徽章、素質のレベル別補正、才能、ロスレコのステータス / 音符 / 常時アシスト効果、各種与ダメ補正と全体倍率、被ダメージ増加、攻撃速度（通常攻撃のみ）。'],
    '没有计入：': ['Not included: ', '考慮していないもの：'],
    '命座（默认 0 命）、实战走位 / 吃拐 / 爆发与破韧时机、未被数据写明的多次或持续伤害段数、抗性与穿透换算（穿透只做了 250 上限，不再往伤害里折算）、部分潜能与天赋里文字描述很模糊的效果。': ['duplicate upgrades (assumes 0), positioning / buff and burst timing, multi-hit or damage-over-time counts not stated in the data, resistance and penetration conversion (penetration is only capped at 250), and some vaguely worded Potential and talent effects.', '凸（無凸を想定）、立ち回り・バフやバーストのタイミング、データに明記のない多段・継続ダメージの回数、耐性と貫通の換算（貫通は上限250の処理のみ）、説明があいまいな一部の素質・才能効果。'],
    '提醒：': ['Note: ', '補足：'],
    '因此这里的数字': ['These figures are ', 'そのため、この数値は'],
    '仅供横向参考、不代表真实打桩': ['for side-by-side comparison only, not real training-dummy results', '比較の目安であり、実測値ではありません'],
    '；同一套配置可能比实测低或高。': ['; the same setup may test higher or lower.', '。同じ構成でも実測はこれより高くも低くもなります。'],
    '技能加点': ['Skill Priorities', 'スキル育成優先度'],
    '技能加点仅为推荐加点，可根据自身情况或需求自行调节': ['These skill levels are suggestions; adjust them to your needs.', 'スキルレベルはあくまで目安です。状況に合わせて調整してください。'],
    '纹章都按最高配置（或极高配置）推荐，可根据自身条件以及培养素材降低配置': ['Emblem recommendations assume a top-end build; scale down to fit your materials.', '徽章は理想構成を想定しています。素材の状況に合わせて妥協してください。'],
    '所属': ['Affiliation', '所属'],
    '攻击距离': ['Range', '攻撃距離'],
    '远程': ['Ranged', '遠距離'],
    '近战': ['Melee', '近接'],
    '基础数值': ['Base Stats', '基礎ステータス'],
    '技能等级': ['Skill Level', 'スキルレベル'],
    '初始': ['Initial', '初期'],
    '满级': ['Max', '最大'],
    '未加强': ['Not buffed', '強化前'],
    '已加强': ['Buffed', '強化後'],
    '加强': ['Buffed', '強化'],
    '后台': ['Off-field ', '控え'],
    '伤害%': ['DMG%', 'ダメージ%'],
    '攻击%': ['ATK%', '攻撃力%'],
    '生命%': ['HP%', 'HP%'],
    '暴击率': ['Crit Rate', '会心率'],
    '暴击伤害': ['Crit DMG', '会心ダメージ'],
    '技能伤害': ['Skill DMG', 'スキルダメージ'],
    '普攻伤害': ['Auto Attack DMG', '通常攻撃ダメージ'],
    '绝招伤害': ['Ultimate DMG', '必殺技ダメージ'],
    '印记伤害': ['Mark DMG', '印ダメージ'],
    '仆从伤害': ['Minion DMG', '従者ダメージ'],
    '衍生伤害': ['Derivative DMG', '派生物ダメージ'],
    '元素伤害': ['Elemental DMG', '属性ダメージ'],
    '元素穿透': ['Elemental PEN', '属性貫通'],
    '普攻暴击率': ['Auto Attack Crit Rate', '通常攻撃会心率'],
    '技能暴击率': ['Skill Crit Rate', 'スキル会心率'],
    '绝招暴击率': ['Ultimate Crit Rate', '必殺技会心率'],
    '印记暴击率': ['Mark Crit Rate', '印会心率'],
    '仆从暴击率': ['Minion Crit Rate', '従者会心率'],
    '衍生暴击率': ['Derivative Crit Rate', '派生物会心率'],
    '充能效率（主控）': ['Charge Efficiency (Main)', 'エネルギー回復効率（主力）'],
    '充能效率（援护）': ['Charge Efficiency (Support)', 'エネルギー回復効率（支援）'],
    '主控技等级': ['Main Skill Level', '主力スキルLv'],
    '援护技等级': ['Support Skill Level', '支援スキルLv'],
    '普攻等级': ['Auto Attack Level', '通常攻撃Lv'],
    '绝招等级': ['Ultimate Level', '必殺技Lv'],
    '土系穿透': ['Terra PEN', '地属性貫通'],
    '水元素': ['Aqua', '水属性'],
    '火元素': ['Ignis', '火属性'],
    '风元素': ['Ventus', '風属性'],
    '土元素': ['Terra', '地属性'],
    '光元素': ['Lux', '光属性'],
    '暗元素': ['Umbra', '闇属性'],
    '水元素伤害': ['Aqua DMG', '水属性ダメージ'],
    '火元素伤害': ['Ignis DMG', '火属性ダメージ'],
    '风元素伤害': ['Ventus DMG', '風属性ダメージ'],
    '土元素伤害': ['Terra DMG', '地属性ダメージ'],
    '光元素伤害': ['Lux DMG', '光属性ダメージ'],
    '暗元素伤害': ['Umbra DMG', '闇属性ダメージ'],
    '共鸣': ['Verse', '共鳴'],
    '易伤': ['Vulnerability', '被ダメージ増加'],
    '充能': ['Charge', 'エネルギー回復'],
    '技能': ['Skill', 'スキル'],
    '生命': ['HP', 'HP'],
    '攻击': ['ATK', '攻撃力'],
    '防御': ['DEF', '防御力'],
    '印记': ['Mark', '印'],
    '减伤': ['DMG Reduction', 'ダメージ軽減'],
    '护盾': ['Shield', 'シールド'],
    '属性': ['Element', '属性'],
    '查看全部 →': ['View all →', 'すべて見る →'],
    '✦ 星塔旅人 · 配队与图鉴': ['✦ Stella Sora · Teams & Database', '✦ ステラソラ · 編成＆図鑑'],
    '快速找到配队方案 · 一键导入预设码': ['Find team builds fast · import preset codes in one click', '編成をすばやく検索 · プリセットコードをワンクリックで取り込み'],
    '浏览配队方案': ['Browse team builds', '編成一覧を見る'],
    '旅人图鉴': ['Trekkers', '巡遊者図鑑'],
    '秘纹图鉴': ['Discs', 'ロスレコ図鑑'],
    '更新日志': ['Changelog', '更新履歴'],
    '配队概览': ['Team Overview', '編成ピックアップ'],
    '水队': ['Aqua Teams', '水パ'],
    '火队': ['Ignis Teams', '火パ'],
    '风队': ['Ventus Teams', '風パ'],
    '土队': ['Terra Teams', '地パ'],
    '光队': ['Lux Teams', '光パ'],
    '暗队': ['Umbra Teams', '闇パ'],
    '旅人速览': ['Trekker Spotlight', '巡遊者ピックアップ'],
    '配队推荐与预设码': ['Team builds & preset codes', 'おすすめ編成＆プリセットコード'],
    '名旅人': ['Trekkers', '人'],
    '职业': ['Role', 'ロール'],
    '星级': ['Rarity', 'レアリティ'],
    '品质': ['Rarity', 'レアリティ'],
    '音符': ['Musical Note', '音符'],
    '功能': ['Function', 'タイプ'],
    '没有符合条件的角色': ['No Trekkers match these filters.', '条件に一致する巡遊者がいません。'],
    '没有符合条件的秘纹': ['No Discs match these filters.', '条件に一致するロスレコがありません。'],
    '个秘纹 · 凑齐音符触发协奏效果': ['Discs · collect notes to trigger Harmony effects', '枚 · 音符を揃えるとアシスト効果が発動'],
    '记录这个站点每次更新的内容 · 共': ['Site update history ·', 'サイトの更新内容を記録 · 全'],
    '条': ['entries', '件'],
    '搜索名称…': ['Search by name…', '名前で検索…'],
    '暂无数据': ['No data', 'データなし'],
    '冷却': ['CD', 'CT'],
    '数据加载失败': ['Failed to load data', 'データの読み込みに失敗しました'],
    '网站维护中': ['Under maintenance', 'メンテナンス中'],
    '后台辅助': ['Off-field support', '控えサポート'],
    '后排辅助': ['Support-slot helper', '支援サポート'],
    '主控印记核心': ['Main Mark core', '主力・印コア'],
    '后台技伤辅': ['Off-field Skill DMG support', '控え・スキルサポート'],
    '后台地伤辅': ['Off-field Terra DMG support', '控え・地属性サポート'],
    '主控技伤': ['Main Skill DMG', '主力・スキル型'],
    '不推荐培养纹章': ['Emblems not worth investing in', '徽章の育成は非推奨'],
    '后排毕业必要纹章': ['Endgame support Emblems', '支援向け理想徽章'],
    '主控毕业必要纹章': ['Endgame main Emblems', '主力向け理想徽章'],
    '前台辅助（配合枫）': ['On-field support (with Kaede)', '主力サポート（カエデ併用）'],
    '后排通用': ['General support slot', '支援汎用'],
    '后排援护辅助': ['Support Skill helper', '支援スキルサポート'],
    '后排辅助（与枫组队）': ['Support slot (with Kaede)', '支援サポート（カエデ編成）'],
    '技伤援护': ['Skill DMG support', 'スキル型支援'],
    '一般不玩，过渡也不要加点': ['Rarely played; do not invest, even temporarily', 'ほぼ使わないため、つなぎでも育成不要'],
    '后台技伤': ['Off-field Skill DMG', '控え・スキル型'],
    '后台绝招': ['Off-field Ultimate', '控え・必殺技型'],
    '无需纹章': ['No Emblems needed', '徽章不要'],
    '技伤毕业必要纹章': ['Endgame Skill DMG Emblems', 'スキル型の理想徽章'],
    '普攻毕业必要纹章': ['Endgame Auto Attack Emblems', '通常攻撃型の理想徽章'],
    '后台印记': ['Off-field Mark', '控え・印型'],
    '主控通用': ['General main', '主力汎用'],
    '后排直伤纹章': ['Support direct-damage Emblems', '支援・直ダメ型徽章'],
    '印记流纹章': ['Mark Emblems', '印型の徽章'],
    '主控印记': ['Main Mark', '主力・印型'],
    '前排增益': ['Front-line buffer', '主力バッファー'],
    '主控普攻': ['Main Auto Attack', '主力・通常攻撃型'],
    '后排技伤流': ['Support Skill DMG', '支援・スキル型'],
    '后排普攻流': ['Support Auto Attack', '支援・通常攻撃型'],
    '无法给出纹章推荐': ['No Emblem recommendation', '徽章のおすすめなし'],
    '主控技伤dot': ['Main Skill DoT', '主力・スキルDoT型'],
    '主控绝招': ['Main Ultimate', '主力・必殺技型'],
    '主控绝招流': ['Main Ultimate', '主力・必殺技型'],
    '主控技伤流（刚需枫）': ['Main Skill DMG (requires Kaede)', '主力・スキル型（カエデ必須）'],
    '跑A流纹章': ['Run-and-attack Emblems', '引き撃ち通常型の徽章'],
    '援护普攻': ['Support Auto Attack', '支援・通常攻撃型'],
    '绝招纹章': ['Ultimate Emblems', '必殺技型の徽章'],
    '普攻纹章': ['Auto Attack Emblems', '通常攻撃型の徽章'],
    '后排副c+辅助': ['Sub-DPS and support', 'サブアタッカー兼サポート'],
    '主控技伤纹章': ['Main Skill DMG Emblems', '主力スキル型の徽章'],
    '后台标准32的纹章': ['Standard off-field 3+2 Emblems', '控え向け標準徽章'],
    '光尘沙队': ['Lux team', 'セイナ(原点)編成'],
    '希娅队': ['Shia team', 'シア編成'],
    '主控技伤（新手可过渡）': ['Main Skill DMG (beginner stopgap)', '主力・スキル型（初心者のつなぎ可）'],
    '援护辅助': ['Support Skill helper', '支援サポート'],
    '混伤流纹章': ['Mixed DMG Emblems', 'ハイブリッド型の徽章'],
    '仆从流纹章': ['Minion Emblems', '従者型の徽章'],
    '主控仆从流': ['Main Minion', '主力・従者型'],
    '主控过渡': ['Main (stopgap)', '主力（つなぎ）'],
    '援护仆从流': ['Support Minion', '支援・従者型'],
    '援护位': ['Support slot', '支援枠'],
    '援护辅助（与枫配队）': ['Support helper (with Kaede)', '支援サポート（カエデ編成）'],
    '过渡不要加点': ['Do not invest as a stopgap', 'つなぎでの育成は不要'],
    '过渡不要加点，枫组队同理': ['Do not invest as a stopgap, including Kaede teams', 'つなぎでの育成は不要（カエデ編成も同様）'],
    '主控（配合枫）': ['Main (with Kaede)', '主力（カエデ併用）'],
    '主控混伤流（技能加绝招）': ['Main mixed DMG (Skill + Ultimate)', '主力・ハイブリッド型（スキル＋必殺技）'],
    '主要流派无需加点': ['No points needed for the main build', '主流ビルドでは育成不要'],
    '主控辅助': ['Main-slot support', '主力サポート'],
    '前台辅助（新手过渡）': ['On-field support (beginner stopgap)', '主力サポート（初心者のつなぎ）'],
    '后排副c': ['Sub-DPS', 'サブアタッカー'],
    '援护辅助位': ['Support helper slot', '支援サポート枠'],
    '主控位': ['Main slot', '主力枠'],
    '主控技伤流': ['Main Skill DMG', '主力・スキル型'],
    '后排c': ['Support-slot DPS', '支援アタッカー'],
    '印记（后排）': ['Mark (support slot)', '印（支援）'],
    '水援护': ['Aqua support', '水属性支援'],
    '主控玩法': ['Main-slot build', '主力運用'],
    '后排通用加点': ['General support levels', '支援汎用の育成'],
    '技伤': ['Skill DMG', 'スキル型'],
    '援护技伤': ['Support Skill DMG', '支援・スキル型']
  };

  const storageKey = 'ss_team_language';
  const languages = { 'zh-CN': '简体中文', en: 'English', ja: '日本語' };
  const explicit = new URLSearchParams(location.search).get('lang');
  function rememberedLanguage() {
    try { return localStorage.getItem(storageKey); } catch (e) { return null; }
  }
  const stored = rememberedLanguage();
  const valid = value => Object.prototype.hasOwnProperty.call(languages, value);
  const lang = valid(explicit) ? explicit : valid(stored) ? stored : 'zh-CN';
  if (valid(explicit) && explicit !== stored) {
    try { localStorage.setItem(storageKey, lang); } catch (e) { /* 当前页面仍使用网址中的语言 */ }
  }
  const index = ['en', 'ja'].indexOf(lang);
  const active = index >= 0;
  document.documentElement.lang = lang;

  let names = {}, texts = {};
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // 固定句式：[正则, 英文生成函数, 日文生成函数]
  const patterns = [
    [/^(\d)星$/, n => n + '★', n => '★' + n],
    [/^冷却\s*([\d.]+)\s*秒?$/, n => 'CD ' + n + 's', n => 'CT ' + n + '秒'],
    [/^([\d.]+)\s*秒$/, n => n + 's', n => n + '秒'],
    [/^(主位|辅位)\s*(\d)$/, (k, n) => (k === 'Main' ? 'Main ' : 'Support ') + n, (k, n) => (k === '主力' ? 'メイン' : 'サポート') + n],
    [/^潜能等级 · (.+)$/, x => 'Potential Level · ' + x, x => '素質レベル · ' + x],
    [/^当前防御区系数：(×[\d.]+)（公式 (.+)）$/, (a, f) => 'Current DEF factor: ' + a + ' (formula ' + f + ')', (a, f) => '現在の防御係数：' + a + '（計算式 ' + f + '）'],
    [/^本属性共 (\d+) 个配队，另有 (\d+) 个未展示 ·$/, (a, b) => a + ' teams for this element, ' + b + ' more not shown ·', (a, b) => 'この属性の編成は' + a + '件（未表示' + b + '件） ·'],
    [/^配置 (\d+)$/, n => 'Setup ' + n, n => '構成' + n],
    [/^(\d{1,2})月(\d{1,2})日$/, (m, d) => ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m - 1] + ' ' + d, (m, d) => m + '月' + d + '日'],
    [/^(.+) - 星塔旅人配队一览$/, x => x + ' - Stella Sora Teams', x => x + ' - ステラソラ 編成一覧']
  ];

  function count(value, unit) {
    const n = Number(String(value).replace(/,/g, '')) * (unit === '亿' ? 1e8 : unit === '万' ? 1e4 : 1);
    if (lang === 'ja') return value + (unit === '万' ? '万' : unit === '亿' ? '億' : '');
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    return n >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : value;
  }

  // 单个词条：界面词条 → 游戏名词 → 固定句式；都不认识返回 null
  function lookup(s) {
    if (has(messages, s)) return messages[s][index];
    if (has(names, s)) return names[s];
    let n = /^([\d.,]+)\s*([万亿])$/.exec(s);
    if (n) return count(n[1], n[2]);
    n = /^单人 DPS ≈ ([\d.,]+) ?([万亿]?) · 攻击 ([\d.,]+) ?([万亿]?) · 暴击 (.+)$/.exec(s);
    if (n) return (lang === 'en' ? 'Solo DPS ≈ ' : '個人DPS ≈ ') + count(n[1], n[2]) + (lang === 'en' ? ' · ATK ' : ' · 攻撃力 ') + count(n[3], n[4]) + (lang === 'en' ? ' · Crit ' : ' · 会心 ') + n[5];
    for (const p of patterns) {
      const m = p[0].exec(s);
      if (m) return p[index + 1](...m.slice(1).map(x => x === undefined ? '' : text(x)));
    }
    return null;
  }

  const han = /[\u3400-\u9fff]/;

  // 显示用文字。整串认不出时按分隔符拆开逐段翻译
  function text(source) {
    const raw = String(source == null ? '' : source);
    if (!active) return raw;
    const s = raw.trim();
    if (!/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/.test(s)) return raw;
    let out = lookup(s);
    if (out == null) {
      const parts = s.split(/(\s*[·\/、，|]\s*|：\s*|\s{1,})/);
      if (parts.length > 1) {
        // 要么每一段都认得，要么整串保持原文，避免出现半中半外的句子
        let ok = true;
        const done = parts.map((p, i) => {
          if (i % 2) return p.replace(/[、，]/, lang === 'en' ? ', ' : '、').replace('：', lang === 'en' ? ': ' : '：');
          const t = lookup(p);
          if (t == null && han.test(p)) ok = false;
          return t == null ? p : t;
        });
        if (ok) out = done.join('');
      }
    }
    return out == null ? raw : raw.replace(s, () => out);
  }

  // 描述模板（带占位符的整段文字）
  const tx = source => (active && has(texts, source)) ? texts[source] : source;

  // 描述里填进去的参数值：数据里是英文标签或中文词
  function param(value) {
    const v = String(value);
    if (!active) return null;
    if (lang === 'en') return /[\u3400-\u9fff]/.test(v) ? text(v) : v;
    if (/[\u3400-\u9fff]/.test(v)) return text(v);
    if (!/[A-Za-z]/.test(v)) return v;
    if (has(statNames, v)) return statNames[v];
    return v.replace(statRe, m => statNames[m]);
  }

  async function load() {
    if (!active) return;
    try {
      const resp = await fetch('assets/i18n/' + lang + '.json', { cache: 'no-cache' });
      if (resp.ok) { const j = await resp.json(); names = j.names || {}; texts = j.texts || {}; }
    } catch (e) { /* 对照表缺失时保留中文名称，界面词条照常翻译 */ }
  }

  // ===== 页面翻译 =====
  // 这些区域是管理员手写内容或输入框内容，保持原文
  const SKIP = 'script, style, textarea, .team-desc-view:not(.empty), .update-body, .update-title, .lu-title, .team-card-name, .team-title, .emb-config-desc, .team-language';
  const ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
  const done = new WeakMap();   // 节点 → 已写入的译文，避免自己触发自己

  function translateText(node) {
    const value = node.nodeValue;
    if (!value || done.get(node) === value) return;
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) return;
    const out = text(value);
    if (out !== value) { done.set(node, out); node.nodeValue = out; }
  }
  function translateAttrs(el) {
    if (el.closest(SKIP) && el.tagName !== 'TEXTAREA') return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const out = text(v);
      if (out !== v) el.setAttribute(a, out);
    }
  }
  function translate(root) {
    if (root.nodeType === 3) { translateText(root); return; }
    if (root.nodeType !== 1) return;
    translateAttrs(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 3) translateText(n); else translateAttrs(n);
    }
  }

  function start() {
    if (!active) return;
    translate(document.documentElement);
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'childList') r.addedNodes.forEach(translate);
        else if (r.type === 'characterData') translateText(r.target);
        else translateAttrs(r.target);
      }
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });

    const nativeAlert = window.alert.bind(window), nativeConfirm = window.confirm.bind(window);
    window.alert = m => nativeAlert(text(m));
    window.confirm = m => nativeConfirm(text(m));
  }

  // 导航栏里的语言菜单（initNavbar 之后调用）
  function init() {
    const select = document.getElementById('teamLanguage');
    if (!select) return;
    select.replaceChildren(...Object.entries(languages).map(([value, label]) => {
      const option = new Option(label, value, false, value === lang);
      option.lang = value;
      return option;
    }));
    select.addEventListener('change', () => {
      const url = new URL(location.href);
      try {
        localStorage.setItem(storageKey, select.value);
        url.searchParams.delete('lang');
      } catch (e) {
        url.searchParams.set('lang', select.value);
      }
      location.replace(url);
    });
  }

  window.addEventListener('pageshow', event => {
    if (!event.persisted || valid(explicit)) return;
    const remembered = rememberedLanguage();
    if ((valid(remembered) ? remembered : 'zh-CN') !== lang) location.reload();
  });

  // 英文属性标签 → 日文
  const statNames = {
    'Auto Attack DMG': '通常攻撃ダメージ',
    'Skill DMG': 'スキルダメージ',
    'Ultimate DMG': '必殺技ダメージ',
    'Minion DMG': '従者ダメージ',
    'Mark DMG': '印ダメージ',
    'Auto Attack Crit Rate': '通常攻撃の会心率',
    'Skill Crit Rate': 'スキル会心率',
    'Ultimate Crit Rate': '必殺技会心率',
    'Minion Crit Rate': '従者会心率',
    'Skill Crit DMG': 'スキル会心ダメージ',
    'Ultimate Crit DMG': '必殺技会心ダメージ',
    'Crit Rate': '会心率',
    'Crit DMG': '会心ダメージ',
    'Attack Speed': '攻撃速度',
    'Movement Speed': '移動速度',
    'DEF PEN': '防御貫通',
    'DMG multiplier': 'ダメージ倍率',
    'DMG Taken': '被ダメージ',
    'Ignis DMG': '火属性ダメージ',
    'Aqua DMG': '水属性ダメージ',
    'Ventus DMG': '風属性ダメージ',
    'Terra DMG': '地属性ダメージ',
    'Lux DMG': '光属性ダメージ',
    'Umbra DMG': '闇属性ダメージ',
    'ATK': '攻撃力',
    'DEF': '防御力',
    'HP': 'HP',
    'DMG': 'ダメージ',
  };
  const statRe = new RegExp(Object.keys(statNames).sort((a, b) => b.length - a.length).join('|'), 'g');

  start();
  return { lang, active, text, tx, param, load, init };
})();
