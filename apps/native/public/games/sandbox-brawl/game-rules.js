import { CLASSES } from './classmates.js';

/* ================= 数据 ================= */
const TAGS = {
  melee:  { name: '近战', c: '#e0473c' },
  ranged: { name: '远程', c: '#3f97e8' },
  gun:    { name: '枪械', c: '#9aa3b5' },
  magic:  { name: '魔法', c: '#a46bff' },
  summon: { name: '召唤', c: '#f0a623' },
};
const PLAYER_SPEED = 5.7;
// 饰品：每件效果都很小，同一件可以一直叠。r = 稀有度（0 普通 / 1 稀有 / 2 传奇），curse = 有代价
const RELICS = {
  wrist:    { name: '护腕',       tag: 'melee',  r: 0, desc: '近战伤害 +8%' },
  drink:    { name: '运动饮料',   tag: 'melee',  r: 0, regen: 0.1, desc: '生命上限 +10，每秒多回 0.1 血' },
  dumbbell: { name: '哑铃',       tag: 'melee',  r: 0, desc: '近战范围 +8%' },
  bucket:   { name: '水桶',       tag: 'melee',  r: 0, desc: '近战范围 +5%，水渍多留 1 秒' },
  sharpener:{ name: '削笔刀',     tag: 'ranged', r: 1, desc: '远程穿透 +1' },
  scratch:  { name: '草稿纸',     tag: 'ranged', r: 2, desc: '铅笔、纸飞机、拖鞋数量 +1' },
  scope:    { name: '望远镜',     tag: 'ranged', r: 1, crit: 0.01, desc: '暴击率 +1 个百分点' },
  lens:     { name: '精磨镜片',   tag: 'ranged', r: 1, icon: 'critDmg', iconCategory: 'stats', critDmg: 0.08, desc: '暴击伤害 +8 个百分点（倍率 +0.08）' },
  mom:      { name: '妈妈的怒吼', tag: 'ranged', r: 0, knockback: 0.08, desc: '所有击退 +8%' },
  mag:      { name: '大弹匣',     tag: 'gun',    r: 0, desc: '枪械冷却 -7%' },
  dual:     { name: '双持',       tag: 'gun',    r: 2, desc: '订书机枪一次多射一发' },
  reddot:   { name: '红点瞄具',   tag: 'gun',    r: 0, gunCrit: 0.01, desc: '枪械暴击率 +1 个百分点' },
  caffeine: { name: '咖啡因',     tag: 'magic',  r: 0, desc: '魔法冷却 -7%' },
  ink:      { name: '荧光墨水',   tag: 'magic',  r: 1, desc: '魔法范围 +10%，闪电多跳 1 次' },
  grimoire: { name: '魔导笔记',   tag: 'magic',  r: 1, burnDamage: 0.08, desc: '燃烧伤害 +8%' },
  laundry:  { name: '脏衣篮',     tag: 'magic',  r: 0, desc: '臭气、旋风、燃烧这些持续伤害 +10%' },
  redpen:   { name: '红笔',       tag: 'magic',  r: 0, desc: '对精英和 Boss 伤害 +10%' },
  poster:   { name: '招新海报',   tag: 'summon', r: 2, desc: '每次多召唤一个' },
  snack:    { name: '团建零食',   tag: 'summon', r: 0, summonDamage: 0.08, desc: '召唤物伤害 +8%' },
  banner:   { name: '加油横幅',   tag: 'summon', r: 0, summonSpeed: 0.08, desc: '召唤物攻速 +8%' },
  bath:     { name: '浴缸',       tag: 'summon', r: 0, desc: '召唤物存在时间 +10%' },
  allnight: { name: '通宵',       tag: '', curse: 1, desc: '所有伤害 +15%，生命上限 -10%' },
  slack:    { name: '摸鱼',       tag: '', curse: 1, desc: '移速 +10%，拾取范围 +20%，伤害 -4%' },
  glass:    { name: '玻璃心',     tag: '', curse: 1, desc: '暴击伤害 +50%，生命上限 -15%' },
  band:     { name: '运动手环',   tag: 'melee',  r: 0, icon: 'speed', iconCategory: 'stats', st: { speed: 0.04 }, desc: '移速 +4%' },
  kneepad:  { name: '护膝',       tag: 'melee',  r: 1, icon: 'armor', iconCategory: 'stats', st: { armor: 1 }, desc: '护甲 +1' },
  sticky:   { name: '便签条',     tag: 'ranged', r: 0, icon: 'scratch', tagDmg: 0.08, desc: '远程伤害 +8%' },
  powder:   { name: '火药纸',     tag: 'gun',    r: 0, icon: 'mag', tagDmg: 0.08, desc: '枪械伤害 +8%' },
  starSticker: { name: '星星贴纸', tag: 'magic', r: 0, icon: 'ink', tagDmg: 0.08, desc: '魔法伤害 +8%' },
  flower:   { name: '小红花',     tag: 'summon', r: 0, icon: 'regen', iconCategory: 'stats', desc: '打倒怪时 3% 概率回 1 点血' },
  milk:     { name: '牛奶',       tag: '', r: 0, icon: 'maxHp', iconCategory: 'stats', hp: 8, desc: '生命上限 +8' },
  magnet:   { name: '吸铁石',     tag: '', r: 0, icon: 'xp', iconCategory: 'stats', magnet: 1.12, desc: '拾取范围 +12%' },
  umbrella: { name: '折叠伞',     tag: '', r: 1, icon: 'dodge', iconCategory: 'stats', st: { dodge: 0.02 }, desc: '闪避 +2 个百分点' },
  stopwatch:{ name: '秒表',       tag: '', r: 1, icon: 'atkSpd', iconCategory: 'stats', st: { atkSpd: 0.03 }, desc: '攻速 +3%' },
  clover:   { name: '四叶草书签', tag: '', r: 1, icon: 'luck', iconCategory: 'stats', st: { luck: 0.01 }, desc: '幸运 +1 个百分点' },
  piggy:    { name: '小猪存钱罐', tag: '', r: 1, icon: 'xp', iconCategory: 'stats', st: { xp: 0.05 }, desc: '经验 +5%' },
  trophy:   { name: '奖杯',       tag: '', r: 2, icon: 'dmg', iconCategory: 'stats', st: { dmg: 0.06, crit: 0.02 }, desc: '所有伤害 +6%，暴击率 +2 个百分点' },
  energy:   { name: '功能饮料',   tag: '', curse: 1, icon: 'drink', st: { atkSpd: 0.15, armor: -2 }, desc: '攻速 +15%，护甲 -2' },
  copyhw:   { name: '抄作业',     tag: '', curse: 1, icon: 'scratch', st: { xp: 0.25, crit: -0.03 }, desc: '经验 +25%，暴击率 -3 个百分点' },
  heavybag: { name: '超重书包',   tag: '', curse: 1, icon: 'dumbbell', hpMul: 1.25, st: { speed: -0.08 }, desc: '生命上限 +25%，移速 -8%' },
  bonusStamp: { name: '加分印章', tag: '', r: 0, icon: 'redpen', pointsRate: 10, desc: '结算积分 +10%，每件叠加' },
  mealVoucher: { name: '食堂饭票', tag: '', r: 1, icon: 'snack', pointsFlat: 3, desc: '结算额外获得 3 积分，每件叠加' },
  // study = 连续学习这么多天才解锁，抽卡抽不到（见 STUDY_REWARDS）
  attendance: { name: '全勤徽章', tag: '', r: 2, icon: 'first', iconCategory: 'ach', study: 3, st: { xp: 0.08, luck: 0.02 }, desc: '经验 +8%，幸运 +2 个百分点' },
};
const RAR = [['普通', '#b9ad98', 'q0'], ['稀有', '#3fae5a', 'rare'], ['传奇', '#e0473c', 'legend']], RAR3 = [0xf2ead8, 0x5fd07a, 0xff5a4a];
const rarOf = (id) => (RELICS[id].curse ? { n: '代价', c: '#4a6ad8', k: 'curse' } : { n: RAR[RELICS[id].r][0], c: RAR[RELICS[id].r][1], k: RAR[RELICS[id].r][2] });

const DUOS = {
  zapcafe:  { a: 'coffee', b: 'bolt',     name: '电咖啡',   desc: '咖啡旋风会不停电里面的怪' },
  parry:    { a: 'sweep',  b: 'shotgun',  name: '弹反尺',   desc: '每次挥砍向四周弹出 8 块橡皮' },
  binder:   { a: 'minion', b: 'stapler',  name: '装订小队', desc: '便利贴小人也会远程射订书钉' },
  harbor:   { a: 'lamp',   b: 'plane',    name: '灯塔航线', desc: '台灯每 1.5 秒放出一架纸飞机' },
  boomer:   { a: 'spin',   b: 'pencil',   name: '回旋铅笔', desc: '尺子砍中怪时顺手甩出一支铅笔' },
  cleanup:  { a: 'mop',    b: 'sock',     name: '大扫除',   desc: '湿地板也冒臭气，踩上去的怪持续掉血' },
  quack:    { a: 'duck',   b: 'rollcall', name: '点名鸭',   desc: '橡皮鸭爆炸时，顺便把附近血最厚的怪点名' },
};
const MAXW = 4, EVO_L = 6, SKILL_LV = [4, 8, 12];
// 元素注入：技能 4 / 8 级各选一次，两次的元素会组合
const ELEMS = {
  fire: { name: '火', c: '#ff6a2a', desc: '命中后灼烧 3 秒，总伤害为该次命中伤害的 1/3' },
  ice:  { name: '冰', c: '#4ab8ee', desc: '命中后减速' },
  acid: { name: '酸', c: '#7ab82e', desc: '命中后 4 秒内，怪受到的所有伤害 +25%' },
  elec: { name: '电', c: '#2f86f0', desc: '35% 概率连锁至多 2 只附近的怪，每跳造成 40% 命中伤害' },
};
const COMBOS = {
  'fire+fire': ['烈焰', '每次命中附加可叠加的 3 秒灼烧，总伤害 80%，对精英和 Boss 为 100%。目标灼烧期间死亡会小范围爆炸'],
  'ice+ice':   ['冻伤', '减速并附加 1 秒冻伤，总伤害为命中伤害的 30%。普通怪有 15% 概率冻结 1.2 秒'],
  'acid+acid': ['强酸', '同一目标的易伤逐次升到 25%、35%、45%，持续 4 秒。满层后此技能对它再多打 35%，死亡时溅出一层强酸'],
  'elec+elec': ['雷暴', '50% 概率连锁至多 4 只怪，每跳造成 50% 命中伤害'],
  'elec+fire': ['导火索', '每击附加 40% 灼烧伤害。35% 概率跳至多 3 只怪，每跳打 50% 并附加 10% 灼烧'],
  'fire+ice':  ['蒸汽爆', '减速并附加 30% 灼烧伤害。20% 概率炸出蒸汽，对每只附近的怪造成 37.5% 命中伤害'],
  'acid+fire': ['毒焰', '挂上 25% 易伤并附加可叠加的灼烧，总伤害 50%，对精英和 Boss 为 60%。死亡时把火传给周围'],
  'elec+ice':  ['超导', '减速。35% 概率连锁至多 2 只怪，每跳打 60%，命中的普通怪冻结 0.6 秒'],
  'acid+ice':  ['脆化', '减速并挂上 25% 易伤，对脆化怪的暴击率提高 30 个百分点。死亡碎裂的基础伤害为死者最大血量的 30%，上限为触发命中伤害的 20%'],
  'acid+elec': ['腐蚀电流', '挂上 25% 易伤。35% 概率连锁至多 2 只怪，每跳按易伤前的命中伤害的 85% 计算，并给目标挂酸'],
};
// 地图遗物：在地图上找到祭台，三选一
const VAMP_HEAL_RATE = 0.012, VAMP_HEAL_MAX_HP_RATE = 0.15;
const ARTS = {
  vamp:   { name: '吸血红笔',   c: '#e0473c', ic: 'curse',   desc: `每次暴击回复伤害的 ${VAMP_HEAL_RATE * 100}%，单次最多 生命上限的 ${VAMP_HEAL_MAX_HP_RATE * 100}%` },
  mirror: { name: '反光镜',     c: '#38b2c9', ic: 's_dodge', desc: '闪避成功时，回复等同于这次伤害的血，单次最多生命上限的 15%' },
  plate:  { name: '铁饭盒',     c: '#7a8394', ic: 's_armor', desc: '护甲 +3。每 1 点护甲让基础伤害 +1%' },
  koi:    { name: '锦鲤挂件',   c: '#ff6fa8', ic: 's_luck',  desc: '升级时每抽到一张普通属性卡，幸运 +1%，最多 +10%' },
  thorn:  { name: '仙人掌盆栽', c: '#5fb04f', ic: 'sparkle', desc: '受伤时把 3 倍伤害反弹给身边的怪' },
  watch:  { name: '停走的怀表', c: '#a46bff', ic: 'watch',   desc: '每 12 秒时间暂停 1.5 秒，小怪全部定住' },
  copier: { name: '复印机',     c: '#3f97e8', ic: 'link',    desc: '每次攻击有 20% 概率马上再来一次' },
  grant:  { name: '奖学金',     c: '#ffab2e', ic: 'star',    desc: '经验 +30%，拾取范围 +50%' },
  last:   { name: '最后一搏',   c: '#ff7a3a', ic: 's_dmg',   desc: '生命低于 35% 时，伤害 +60%' },
  bubble: { name: '橡皮护盾',   c: '#4ab8ee', ic: 'bubble',  desc: '每 10 秒获得一层护盾，挡掉一次伤害' },
  judge:  { name: '红叉判官',   c: '#c84a4a', ic: 'target',  desc: '小怪血量低于 15% 时直接打倒' },
  fourth: { name: '第四个选项', c: '#3fc98a', ic: 'plus',    desc: '升级时多一张卡可选' },
  retake: { name: '补考机会',   c: '#4ab8ee', icon: 'bubble', desc: '每局一次：倒下时不会倒，回到 40% 血并震飞身边的怪' },
  bell:   { name: '课间铃',     c: '#ffab2e', icon: 'watch',  desc: '每 30 秒响一次，全场的经验都飞过来' },
  errbook:{ name: '错题本',     c: '#c84a4a', icon: 'judge',  desc: '每挨一次打，这局伤害 +1%，最多 +40%' },
  merit:  { name: '三好学生奖状', c: '#ed9b32', icon: 'grant', desc: '生命高于 80% 时，伤害 +25%，移速 +10%' },
  warmer: { name: '暖宝宝',     c: '#ff7a3a', icon: 'last',   desc: '身边 4 米的怪每半秒被烫一下，还会烧起来' },
  bouncy: { name: '弹力球',     c: '#3fc98a', icon: 'copier', desc: '打倒怪时 20% 概率弹出一颗球，连弹 4 个怪' },
  badge:  { name: '校徽',       c: '#3f97e8', icon: 'koi',    desc: '身上每有一种饰品，伤害 +3%' },
  lunch:  { name: '加餐饭盒',   c: '#7a8394', icon: 'plate',  desc: '每打倒 60 个怪，生命上限 +2，最多 +60' },
  honorRoll: { name: '荣誉证书', c: '#ed9b32', icon: 'grant', pointsRate: 25, desc: '结算积分 +25%' },
  finalVoucher: { name: '通关奖券', c: '#4aa8ff', icon: 'fourth', pointsWin: 12, desc: '通关时额外获得 12 积分' },
};
const MON_INFO = {
  cross: ['小红叉', '跑得快，喜欢成群包围'], bomber: ['自爆闹钟', '靠近 1.5 秒后爆炸，会炸到旁边的怪，还会连锁'], chalk: ['粉笔射手', '站在远处瞄准你，看到红线就横着走'],
  mole: ['钻地鼹鼠', '靠近后钻地冲过来再跳出来顶你。跳出来会晕一会，趁这时候打它'], clock: ['闹钟仔', '响完铃会猛冲过来'], ink: ['墨水史莱姆', '打死会分裂成两只'],
  ghost: ['纸团幽灵', '飘在空中扔纸团'], phone: ['手机精', '靠近会让你分心变慢'], snail: ['拖延蜗牛', '爬得很慢，但是血特别厚'],
};
const MON_ARRIVAL_TAUNTS = {
  bomber: '我都开始倒数了，你还打算站这儿听完？',
  chalk: '红线都画给你看了，还要我手把手教你躲？',
  cross: '一道错题都改不对，还敢让一群错题来找你？',
  mole: '盯着地面看什么，我都钻到你脚下了！',
  clock: '铃都响完了，你还没决定往哪边跑？',
  ink: '一个我都嫌多，那就试试两个吧！',
  ghost: '我随手扔个纸团，都比你答题准。',
  phone: '就看一眼嘛，反正你的血条也没什么好看的。',
  snail: '我爬这么慢都追上你了，你到底拖了多久？',
};
// 每 30 秒一个事件，下标是第几个 30 秒。最后一个任务在 8:00，联机最长的 120 秒任务也能在 Boss 出场前做完
const TIMELINE = [null, ['mon', 'bomber'], ['mon', 'chalk'], ['task'], ['mon', 'cross'], ['relic'], ['mon', 'mole'], ['task'], ['mon', 'clock'], ['relic'], ['elite'], ['mon', 'ink'], ['task'], ['mon', 'ghost'], ['relic'], ['mon', 'phone'], ['task'], ['mon', 'snail'], ['relic'], ['rush']];
const EV_NAME = { mon: '新怪物', task: '新任务', relic: '遗物', elite: '期中考', rush: '考前冲刺' };
// 每把武器自己的升级项
const UPS = {
  dmg:    { name: '伤害', fl: '更痛', desc: '伤害 +25%',          max: 6 },
  rate:   { name: '攻击速度', fl: '更快', desc: '攻速 +20%',          max: 5 },
  area:   { name: '攻击范围', fl: '范围更大', desc: '范围 +18%',          max: 5 },
  n:      { name: '数量', fl: '数量更多', desc: '',                   max: 3 },
  pierce: { name: '穿透', fl: '多穿一只', desc: '每支多穿一只怪',     max: 3 },
  cd:     { name: '召唤冷却', fl: '召唤更快', desc: '召唤冷却 -15%',      max: 4 },
  dur:    { name: '存在时间', fl: '待得更久', desc: '召唤物存在时间 +30%', max: 4 },
  lv:     { name: '升级', fl: '', desc: '', max: 9 },
};
const WBASE = {
  sweep:    { cd: 1.0, dmg: 44, range: 2.6 },
  spin:     { n: 2, dmg: 46, spin: 3, rad: 2.5 },
  mop:      { cd: 0.9, dmg: 32, range: 3.2 },
  pencil:   { cd: 0.7, n: 1, dmg: 30, pierce: 1 },
  plane:    { cd: 1.2, n: 1, dmg: 52 },
  slipper:  { cd: 1.3, n: 1, dmg: 28 },
  stapler:  { cd: 0.25, n: 1, dmg: 12 },
  shotgun:  { cd: 1.2, n: 5, dmg: 18 },
  bolt:     { cd: 1.4, n: 3, dmg: 60 },
  coffee:   { cd: 3.0, rad: 2.5, dmg: 24 },
  sock:     { cd: 0.5, rad: 2.2, dmg: 22 },
  rollcall: { cd: 4, n: 1, dmg: 176 },
  minion:   { cd: 4.5, n: 2, dmg: 11, atk: 0.62, dur: 8 },
  lamp:     { cd: 7, n: 1, dmg: 34, atk: 0.9, dur: 10 },
  duck:     { cd: 7, n: 1, dmg: 300, dur: 5 },
};
// 技能升级：每升一级只加一样东西。Lv 4 和 Lv 8 注入元素，Lv 10 变成终极形态
const LVUP = {
  sweep: 'dmg', spin: 'dmg', mop: 'dmg', pencil: 'dmg', plane: 'dmg', slipper: 'dmg',
  stapler: 'rate', shotgun: 'dmg', bolt: 'dmg', coffee: 'dmg', sock: 'dmg', rollcall: 'dmg',
  minion: 'dmg', lamp: 'rate', duck: 'dmg',
};
const SKILL_GAIN_LABELS = { dmg: '伤害', rate: '攻速' };
const SKILL_UPGRADE_AMOUNTS = [12, 16, 20, 24];
// 臭袜子一开始伤害就高，每级少加一点
const skillUpgradeAmounts = (id) => id === 'sock' ? [8, 11, 14, 17] : SKILL_UPGRADE_AMOUNTS;
const skillUpgradeAmount = (id, tier = 0) => skillUpgradeAmounts(id)[tier];
const MAXLV = 10, INF_LV = [4, 8];
// 特殊升级优先来自任务宝箱；增加数量的卡只出现在任务宝箱。
const G = { big: '范围 +30%', cd: '冷却 -25%', twice: '45% 概率快速再放一次', crit: '这个技能暴击率 +20 个百分点，暴击倍率 +1', exec: '对血量低于 30% 的怪伤害 +80%', first: '对满血的怪伤害 +60%', knockback: '命中时击退敌人', kb: '击退力度翻倍，需要先获得本技能的一级击退', stun: '命中有 15% 概率把怪打晕 0.8 秒', mark: '打中的怪 3 秒内受到的所有伤害 +25%', elite: '对精英和 Boss 伤害 +80%', boom: '用它打倒的怪会爆炸，伤到并击退周围的怪', leech: '用它打倒怪有 8% 概率回 2 点血', gem: '用它打倒的怪 20% 多掉一颗经验', long: '存在时间 +50%' };
const SP = {
  sweep:    [['wave', '剑气', '每次挥砍向前甩出一道会穿透的气刃'], ['again', '二连斩', '挥完马上再挥一次，第二下打出完整伤害'], ['block', '格挡', '挥砍会打掉范围内的粉笔和子弹'], ['big', '加长尺'], ['knockback', '击退'], ['kb', '一尺拍飞'], ['exec', '收卷'], ['crit', '划重点'], ['leech', '越打越精神']],
  spin:     [['fast', '加速', '尺子转速 +40%'], ['outer', '双圈', '一半尺子绕到外圈，打得更远'], ['fling', '甩尺', '每 4 秒所有尺子向外甩一下再收回来'], ['big', '大三角尺', '绕圈半径 +30%'], ['stun', '敲脑门'], ['mark', '画记号'], ['boom', '碎尺'], ['crit', '棱角'], ['two', '多一把尺子', '绕身回旋的尺子数量 +1']],
  mop:      [['trail', '边走边拖', '你走过的地方也会留下水渍'], ['deep', '深水渍', '水渍更大，多留 3 秒'], ['slip', '打滑', '踩进水渍的怪有概率滑倒 0.6 秒'], ['big', '加宽拖把'], ['cd', '手脚麻利'], ['knockback', '击退'], ['kb', '一拖到底'], ['exec', '擦干净'], ['first', '泼水']],
  pencil:   [['split', '断铅', '铅笔命中后分裂成两支'], ['bounce', '弹射', '铅笔穿完后弹向下一只怪，最多 2 次'], ['back', '回马枪', '同时向背后射出同样多的铅笔'], ['pierce', '削尖', '每支多穿 2 只怪'], ['crit', '笔尖'], ['twice', '连射'], ['elite', '专治难题'], ['boom', '炸铅'], ['two', '备用铅笔', '每次多射 1 支铅笔']],
  plane:    [['split', '双机编队', '纸飞机命中后分裂成两架小飞机'], ['loop', '特技飞行', '命中后不消失，掉头再打 2 只'], ['bomb', '轰炸机', '命中时爆炸并击退附近的怪，越靠近爆点伤害越高'], ['life', '长途航线', '飞得更久，追得更远'], ['crit', '机头加固'], ['twice', '连续起飞'], ['first', '先手'], ['gem', '侦察机'], ['two', '加飞一架', '每次多放 1 架纸飞机']],
  slipper:  [['huge', '43 码', '拖鞋变大，更容易打中'], ['hover', '悬停', '飞到最远处原地转 1 秒，持续打周围的怪'], ['ret', '回程加速', '飞回来的那一下伤害翻倍'], ['knockback', '击退'], ['kb', '一鞋抽飞'], ['stun', '打懵'], ['crit', '鞋底纹'], ['cd', '顺手'], ['leech', '解气'], ['two', '再来一只', '每次多扔 1 只拖鞋']],
  stapler:  [['pierce', '长钉', '钉子多穿 2 只怪'], ['bounce', '跳弹', '钉子打中后弹向下一只怪，最多 2 次'], ['heavy', '大号钉', '每第 8 发是一颗大钉，伤害 4 倍'], ['crit', '瞄准'], ['exec', '补订'], ['elite', '装订重点'], ['mark', '钉住'], ['boom', '爆钉']],
  shotgun:  [['back', '前后开花', '同时向背后也喷一扇'], ['pierce', '硬橡皮', '橡皮多穿 1 只怪'], ['near', '贴脸', '离你 3 米内的怪受到的伤害 +70%'], ['knockback', '击退'], ['kb', '崩飞'], ['stun', '砸晕'], ['cd', '快速装填'], ['twice', '双响'], ['first', '开门红'], ['two', '多装一块', '每次多喷 1 块橡皮']],
  bolt:     [['fork', '分叉', '每一跳有 35% 概率多电旁边一只'], ['back', '回路', '最后一跳电回第一只怪，伤害 150%'], ['far', '远距放电', '起手距离和跳跃距离 +60%'], ['stun', '麻痹'], ['mark', '感电'], ['crit', '高压'], ['cd', '快充'], ['elite', '避雷针'], ['two', '多跳一次', '荧光闪电的连锁跳跃次数 +1']],
  coffee:   [['two', '续杯', '每次多扔一杯咖啡'], ['long', '慢慢喝', '旋风多留 2.5 秒'], ['pull', '搅拌', '旋风把怪往中心吸得更狠'], ['big', '大杯'], ['cd', '速溶'], ['exec', '提神'], ['mark', '咖啡渍'], ['boom', '烫嘴']],
  sock:     [['pulse', '抖一抖', '每 3 秒臭气猛地爆开一次，范围翻倍，伤害 4 倍，并击退敌人'], ['close', '贴身', '离你越近的怪掉血越快，最多 2.5 倍'], ['linger', '余味', '被熏到的怪减速延长到 2 秒'], ['big', '陈年袜子'], ['mark', '熏透'], ['stun', '熏晕'], ['leech', '神清气爽'], ['gem', '臭名远扬']],
  rollcall: [['two', '多点一个', '每次多点一个'], ['again', '留堂', '被点名没倒下的怪，随后再砸一次，伤害 90%'], ['fear', '杀鸡儆猴', '书落地时把周围的怪吓晕 1 秒'], ['next', '下一个', '点名打倒怪后马上再点一个，最多连点 3 次'], ['cd', '点得勤'], ['crit', '红笔圈出'], ['elite', '重点关照'], ['boom', '厚书']],
  minion:   [['two', '多贴一张', '每次多召一个'], ['long', '强力胶', '小人存在时间 +50%'], ['burst', '自爆便利贴', '小人消失时会爆炸，伤到并击退附近的怪'], ['fast', '打鸡血', '小人跑得更快，出手快 25%'], ['crit', '尖角'], ['stun', '糊脸'], ['mark', '贴标签'], ['leech', '加油打气']],
  lamp:     [['two', '多一盏', '每次多放一盏'], ['long', '充满电', '台灯存在时间 +50%'], ['far', '远光灯', '射程 +50%'], ['flash', '闪光', '台灯放下时闪一下，把周围的怪晃晕 1.5 秒'], ['crit', '聚光'], ['exec', '照妖镜'], ['elite', '追光'], ['mark', '曝光']],
  duck:     [['two', '多一只', '每次多放一只'], ['big', '大黄鸭', '爆炸范围 +30%'], ['echo', '回声', '爆炸后 0.5 秒原地再炸一次，伤害 50%'], ['lure', '嘎嘎嘎', '吸引怪的范围扩大到 14 米'], ['long', '耐泡', '橡皮鸭多待 50% 时间'], ['stun', '震晕'], ['mark', '沾水'], ['gem', '捞到宝']],
};
for (const w in SP) for (const x of SP[w]) if (!x[2]) x[2] = G[x[0]];

const ET = {
  sleepy:    { hp: 16,  r: 0.5,  size: 1,    dps: 9,  xp: 1 },
  cross:     { hp: 11,  r: 0.42, size: 0.95, dps: 8,  xp: 1 },
  bat:       { hp: 8,   r: 0.36, size: 0.9,  dps: 6,  xp: 1, fly: 1 },
  clock:     { hp: 26,  r: 0.55, size: 1,    dps: 12, xp: 3 },
  ink:       { hp: 30,  r: 0.6,  size: 1,    dps: 10, xp: 3 },
  inkmini:   { hp: 8,   r: 0.34, size: 0.55, dps: 6,  xp: 1 },
  ghost:     { hp: 22,  r: 0.5,  size: 1,    dps: 6,  xp: 3, fly: 1 },
  phone:     { hp: 70,  r: 0.7,  size: 1.1,  dps: 14, xp: 5 },
  snail:     { hp: 140, r: 0.85, size: 1.2, dps: 16, xp: 10 },
  bomber:    { hp: 110, r: 1.0,  size: 1.9,  dps: 8,  xp: 12 },
  chalk:     { hp: 20,  r: 0.45, size: 1,    dps: 5,  xp: 3 },
  mole:      { hp: 46,  r: 0.55, size: 1,    dps: 10, xp: 4 },
  hourglass: { hp: 380, r: 1.1,  size: 1,    dps: 22, xp: 25 },
  boss:      { hp: 4600, r: 3.5, size: 2.0,  dps: 44, xp: 60 },
  bossMissile: { hp: 90, spd: 8.5, r: 0.48, size: 1, dps: 0, xp: 0, fly: 1 },
};
const burning = (target) => target.burn > 0 || !!target.burnLayers?.length;

const DIFFS = {
  // 2026-11-25 学生反馈太难：血量、伤害、出怪量、Boss 血量整体下调约两成。
  easy:   { name: '简单', hp: 0.7,  dmg: 0.65, rate: 0.7,  boss: 24000, points: 1, cd: 4.2, enrage: false, storm: false, revive: 2, elite: 90 },
  normal: { name: '中等', hp: 0.82, dmg: 0.82, rate: 0.8,  boss: 38000, points: 1.5, cd: 3.6, enrage: true,  storm: false, revive: 1, elite: 75 },
  hard:   { name: '困难', hp: 1.0,  dmg: 1.0,  rate: 0.92, boss: 52000, points: 2, cd: 3.0, enrage: true,  storm: true, revive: 1, elite: 60 },
};
const MODES = {
  std:     { name: '标准' },
  endless: { name: '无尽' },
};
const BOSS_T = 600, EVT = 30;   // 一局 10 分钟，每 30 秒一个事件
const DIFFICULTIES = Object.keys(DIFFS);
const ENDLESS_REQUIREMENT = '通关标准模式的困难难度后解锁';

const CLS_IDS = Object.keys(CLASSES);
const MON_ORDER = ['sleepy', 'bat', 'bomber', 'chalk', 'cross', 'mole', 'clock', 'ink', 'ghost', 'phone', 'snail', 'hourglass', 'boss', 'dean', 'coach', 'kraken'];
const MON_MORE = { sleepy: ['瞌睡团子', '最常见，慢吞吞地围上来'], bat: ['问号蝙蝠', '成群飞过来，不怕桌椅挡路'], hourglass: ['DDL 沙漏人', '精英，血很厚，打倒会掉宝箱'], boss: ['期末大魔王', '考卷成精。盖章、打叉、冲撞、卷子雨，看清地上的红色预警再走位。'], dean: ['教导主任', '拿喇叭喊话是一个扇形，「没收」会把人吸过去，巡逻是一排一排的黄线。'], coach: ['体育老师', '扔躲避球，吹哨先炸里圈再炸外圈，折返跑会连冲三次。'], kraken: ['墨水巨怪', '墨水落地会留下一滩，踩上去减速掉血。触手往八个方向抽，还会跳起来压人。'] };
const MON_C = { sleepy: '#a98bd8', bat: '#7a5ad8', bomber: '#e2453a', chalk: '#e88aa0', cross: '#e0473c', mole: '#b8843a', clock: '#e0a800', ink: '#3a3f6a', ghost: '#9aa3b5', phone: '#3f97e8', snail: '#5fb04f', hourglass: '#c98a2e', boss: '#8a2a3a', dean: '#2c3a5e', coach: '#d93a3a', kraken: '#2b2f7a' };

export {
  PLAYER_SPEED, UPS, WBASE, LVUP, skillUpgradeAmount, DIFFICULTIES, RELICS, ARTS, DIFFS,
  ENDLESS_REQUIREMENT, CLS_IDS, TAGS, SKILL_GAIN_LABELS, skillUpgradeAmounts, SP, MON_ORDER,
  MON_INFO, MON_MORE, MON_C, burning, ET, MAXLV, BOSS_T, VAMP_HEAL_MAX_HP_RATE,
  VAMP_HEAL_RATE, EVT, MON_ARRIVAL_TAUNTS, MODES, MAXW, ELEMS, DUOS, SKILL_LV, rarOf, INF_LV,
  COMBOS, TIMELINE, EV_NAME, RAR3,
};
