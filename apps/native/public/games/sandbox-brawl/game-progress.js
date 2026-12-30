import { CLASSES } from './classmates.js';
import { DIFFICULTIES, RELICS, ARTS } from './game-rules.js';
import { clamp } from './game-math.js';
import { ALT, WEAPONS } from './combat-catalog.js';

// 局外进度：开局有 3 位同学、5 个技能、4 件遗物、6 件饰品
const PRICE = { heroes: 150 }, FREE_SKILLS = ['mop', 'plane'];
const DEF0 = { heroes: ['brawler', 'scholar', 'jock'], arts: ['vamp', 'mirror', 'plate', 'koi', 'retake', 'bell'], relics: ['dumbbell', 'wrist', 'mom', 'bucket', 'scope', 'lens', 'drink', 'band', 'milk', 'magnet', 'sticky', 'powder', 'starSticker'] };
const meta = { pts: 0, heroes: [...DEF0.heroes], arts: [...DEF0.arts], relics: [...DEF0.relics], seen: [], ach: [], skins: [], ults: [], weapons: [], top: [], unread: [], clearedDifficulties: [], skinOn: {}, growth: {}, fragments: {}, itemLevels: {}, practiceTransfer: '', study: { freeDay: '', runDay: '', runPoints: 0 }, stat: { runs: 0, kills: 0, wins: 0, hardWin: 0, pulls: 0, pity: 0 } };
const isOpen = (id) => meta.heroes.includes(id);
const skillOpen = (w) => FREE_SKILLS.includes(w) || meta.weapons.includes(w)
  || Object.keys(CLASSES).some((id) => CLASSES[id].start === w && isOpen(id));

const isUnread = (key) => meta.unread.includes(key);
const hasUnread = (kind) => meta.unread.some((key) => key.startsWith(`${kind}:`));
function markUnread(key) {
  if (!isUnread(key)) meta.unread.push(key);
}

function endlessOpen() {
  return meta.clearedDifficulties.includes('hard') || meta.stat.hardWin > 0 || meta.ach.includes('hard');
}
function difficultyLevel() {
  if (endlessOpen()) return DIFFICULTIES.length - 1;
  const firstUncleared = DIFFICULTIES.findIndex((id) => !meta.clearedDifficulties.includes(id));
  return firstUncleared < 0 ? DIFFICULTIES.length - 1 : firstUncleared;
}
const difficultyOpen = (id, level = difficultyLevel()) => {
  const index = DIFFICULTIES.indexOf(id);
  return index >= 0 && index <= level;
};

const GROWTH_STATS = {
  maxHp: 5,
  points: 20,
  regen: 0.05,
  dmg: 0.02,
  crit: 0.01,
  critDmg: 0.05,
  atkSpd: 0.02,
  speed: 0.015,
  luck: 0.01,
  xp: 0.03,
};
const GROWTH_CAP = 5;
const GROWTH_BASE_COST = 20, GROWTH_COST_STEP = 10;
const growthLevel = (id) => clamp(Math.floor(Number(meta.growth[id]) || 0), 0, GROWTH_CAP);
const growthBonus = (id, level = growthLevel(id)) => GROWTH_STATS[id] * level;
function growthBonusLabel(id, level) {
  const bonus = growthBonus(id, level);
  if (id === 'maxHp') return `+${bonus}`;
  if (id === 'points') return `+${bonus}%`;
  if (id === 'regen') return `+${bonus.toFixed(2)} 生命/秒`;
  const percent = Number((bonus * 100).toFixed(1));
  if (id === 'crit' || id === 'luck') return `+${percent} 个百分点`;
  return `+${percent}%`;
}
const growthTotal = () => Object.keys(GROWTH_STATS).reduce((total, id) => total + growthLevel(id), 0);
const growthCost = () => GROWTH_BASE_COST + GROWTH_COST_STEP * growthTotal();
function growthRefund() {
  const levels = growthTotal();
  return levels * GROWTH_BASE_COST + GROWTH_COST_STEP * levels * (levels - 1) / 2;
}

const achReward = (a) => a.get ? `${a.get[0] === 'heroes' ? '同学' : '饰品'}「${(a.get[0] === 'heroes' ? CLASSES : RELICS)[a.get[1]].name}」` : `${a.pts} 积分`;

/* ---------- 皮肤 + 抽卡才有的终极形态 ---------- */
// 第二种终极形态：只能抽卡拿到。抽到后技能升到 Lv 10 时，原来的终极形态和它二选一
const GACHA_ULT = Object.keys(ALT);
const altOwned = (w) => !!ALT[w] && meta.ults.includes(w);
const RC = ['#b9a898', '#4aa8ff', '#ffaa1e'], RN = ['普通', '稀有', '传说'];
const RARE_SK = {
  brawler: ['冬季校服', { top: 0x3a6ad8, pants: 0x1e2a44, band: 0xffd23f }], geo: ['毕业照', { top: 0x2a2a3a, pants: 0x2a2a3a, accent: 0xffc93c }], duty: ['樱花值日', { top: 0xffc2d6, pants: 0xd86a8a, scarf: 0xffffff }],
  scholar: ['夏日海风', { top: 0x9fe0ff, pants: 0x3a8ab8, accent: 0xffd23f }], paper: ['夜跑', { top: 0x2a2a3a, accent: 0xff5f5f, cap: 0xff5f5f }], dorm: ['小熊睡衣', { top: 0xc89a6a, pants: 0xc89a6a, hair: 0x6a4630 }],
  engineer: ['实验室事故', { top: 0xa8e05a, hair: 0xf4f4f4 }], artist: ['油画', { top: 0x3a6ad8, beret: 0xe2453a, hair: 0x2a1a22 }], poet: ['秋叶', { top: 0xe88a3a, beret: 0x8a3a1e, hair: 0xf2c27a }],
  owl: ['通宵紫', { top: 0x2a2a4a, hair: 0x8a5ad8 }], jock: ['客场队服', { top: 0xe2453a, pants: 0x2a2a2a }], monitor: ['值周生', { top: 0xffffff, pants: 0x2a3a6e, armband: 0x3fc98a }],
  captain: ['蓝队应援', { top: 0x4aa8ff, accent: 0xffffff, hair: 0xffd23f }], techie: ['极客黑', { top: 0x2a2a3a, phones: 0x3fe0ff, hair: 0x3fe0ff }], swimmer: ['救生员', { top: 0xff5f5f, swimcap: 0xffd23f }],
};
const LEG_SK = {
  brawler: ['金牌冠军', { top: 0xffc93c, pants: 0xfff3d0, band: 0xff5f5f }, 0xffc93c], scholar: ['星空学霸', { top: 0x2a2a5a, pants: 0x1a1a3a, accent: 0xffe07a, hair: 0x8ab8ff }, 0x8ab8ff],
  poet: ['花神', { top: 0xffb0d0, hair: 0xffffff, beret: 0xff5f9e }, 0xff8fc8], captain: ['应援偶像', { top: 0xff5f9e, hair: 0xb69cff, accent: 0x7fd3ff }, 0xff5f9e], owl: ['月夜', { top: 0x1e1a3a, hair: 0xe8e8ff, accent: 0xffe07a }, 0x9fb8ff],
};
// 限定皮肤：连续学习够天数才解锁，抽卡抽不到
const STUDY_SK = {
  scholar_s: { h: 'scholar', n: '晨读之星', r: 1, study: 7, over: { top: 0xfff3d0, pants: 0x3a6ad8, accent: 0xff8a3a, hair: 0x3a2a22 } },
  brawler_s: { h: 'brawler', n: '全勤传说', r: 2, study: 14, over: { top: 0xfff7e0, pants: 0xe2453a, band: 0xffc93c, hair: 0xffc93c }, aura: 0xff8a3a },
};
const SKINS = {};
for (const h in RARE_SK) SKINS[h + '_r'] = { h, n: RARE_SK[h][0], r: 1, over: RARE_SK[h][1] };
for (const h in LEG_SK) SKINS[h + '_l'] = { h, n: LEG_SK[h][0], r: 2, over: LEG_SK[h][1], aura: LEG_SK[h][2] };
Object.assign(SKINS, STUDY_SK);
const skinHow = (k) => SKINS[k].study ? `连续学习 ${SKINS[k].study} 天` : '抽卡';
const skinOf = (h) => { const k = meta.skinOn[h]; return k && SKINS[k] && meta.skins.includes(k) ? k : ''; };

/* ---------- 大鹅抽卡与碎片成长 ---------- */
const GACHA = { one: 30, ten: 270, pity: 80, legendary: 0.05, rareFragment: 0.30, duplicateBack: { 1: 10, 2: 25 } };
const GACHA_POOLS = { skills: '技能升级', heroes: '人物', skins: '皮肤' };
const G_ULT = GACHA_ULT.map((id) => `ult_${id}`);
const G_SKINS = Object.keys(SKINS).filter((id) => !SKINS[id].study);
const FRAGMENT_POOLS = { skills: WEAPONS, relics: RELICS, arts: ARTS };
const FRAGMENT_LABEL = { skills: '武器', relics: '饰品', arts: '遗物' };
const FRAGMENT_UNLOCK = 10, SKILL_FRAGMENT_UNLOCK = 5, ITEM_MAX_LEVEL = 20, FRAGMENT_REFUND = 2;
const RELIC_LEVEL_DAMAGE = 0.005, ART_LEVEL_HP = 1;
const fragmentKey = (kind, id) => `${kind}:${id}`;
const fragmentCount = (kind, id) => meta.fragments[fragmentKey(kind, id)] || 0;
const fragmentName = (kind, id) => FRAGMENT_POOLS[kind][id].name;
// 连续学习才解锁的东西，没解锁前不掉碎片
const fragmentDrops = (kind, id) => !FRAGMENT_POOLS[kind][id].study || fragmentOwned(kind, id);
const fragmentOwned = (kind, id) => kind === 'skills' ? skillOpen(id) : meta[kind].includes(id);
const itemLevel = (kind, id) => fragmentOwned(kind, id)
  ? clamp(Math.floor(Number(meta.itemLevels[fragmentKey(kind, id)])) || 1, 1, ITEM_MAX_LEVEL)
  : 0;
const FRAGMENT_COSTS = [FRAGMENT_UNLOCK];
for (let level = 1; level < ITEM_MAX_LEVEL; level++) {
  FRAGMENT_COSTS.push(Math.ceil(FRAGMENT_COSTS[level - 1] * 1.2));
}
const fragmentCost = (kind, level) => kind === 'skills' ? SKILL_FRAGMENT_UNLOCK : FRAGMENT_COSTS[level];
const fragmentComplete = (kind, level) => level >= (kind === 'skills' ? 1 : ITEM_MAX_LEVEL);
const itemExtraLevels = (kind, id) => Math.max(0, itemLevel(kind, id) - 1);
const relicLevelDamage = (id) => RELICS[id].pointsRate || RELICS[id].pointsFlat ? 0 : itemExtraLevels('relics', id) * RELIC_LEVEL_DAMAGE;
const artLevelHp = (id) => ARTS[id].pointsRate || ARTS[id].pointsWin ? 0 : itemExtraLevels('arts', id) * ART_LEVEL_HP;

function grantFragments(kind, id, amount) {
  const key = fragmentKey(kind, id);
  const from = itemLevel(kind, id);
  const count = fragmentCount(kind, id);
  let level = from;
  let remaining = count + amount;
  while (!fragmentComplete(kind, level) && remaining >= fragmentCost(kind, level)) {
    remaining -= fragmentCost(kind, level);
    if (level === 0) meta[kind === 'skills' ? 'weapons' : kind].push(id);
    level++;
  }
  if (kind !== 'skills' && level > from) meta.itemLevels[key] = level;
  const complete = fragmentComplete(kind, level);
  const back = complete ? remaining * FRAGMENT_REFUND : 0;
  meta.fragments[key] = complete ? 0 : remaining;
  return { kind, id, amount, from, level, remaining: meta.fragments[key], back, newItem: from === 0 && (count === 0 || level > 0) };
}

// 解锁武器从 10 枚碎片降到 5 枚，已经攒够的直接解锁
function unlockSavedWeapons() {
  for (const id of Object.keys(WEAPONS))
    if (!skillOpen(id) && fragmentCount('skills', id) >= SKILL_FRAGMENT_UNLOCK) meta.pts += grantFragments('skills', id, 0).back;
}

const gachaHero = (reward) => !reward.kind && reward.id.startsWith('hero_') ? reward.id.slice(5) : null;
const gachaNoticeKey = (id, kind) => kind ? fragmentKey(kind, id)
  : id.startsWith('hero_') ? `heroes:${id.slice(5)}`
  : id.startsWith('ult_') ? `ults:${id.slice(4)}` : `skins:${id}`;
const newDrawItem = (reward) => reward.kind ? reward.newItem : !reward.dup;
const FREE_DRAW_POOL = 'skills';
const usesFreeDraw = (pool, n) => pool === FREE_DRAW_POOL && n === 1 && freeDrawReady();
function gachaCost(pool, n) {
  if (usesFreeDraw(pool, n)) return 0;
  if (pool === 'heroes') return PRICE.heroes;
  return n === 10 ? GACHA.ten : GACHA.one;
}
function gItem(q) {
  if (q.kind) return { name: `${fragmentName(q.kind, q.id)}碎片 ×${q.amount}`, sub: FRAGMENT_LABEL[q.kind], ic: q.id };
  const hero = gachaHero(q);
  if (hero) return { name: CLASSES[hero].name, sub: '新同学', ic: hero };
  if (q.id.startsWith('ult_')) { const w = WEAPONS[q.id.slice(4)]; return { name: ALT[q.id.slice(4)].name, sub: `${w.name}的第二种终极形态`, ic: q.id.slice(4) }; }
  const S = SKINS[q.id]; return { name: S.n, sub: `${CLASSES[S.h].name}的皮肤`, ic: CLASSES[S.h].start };
}

/* ---------- 学习奖励：连续学习解锁限定皮肤 / 饰品，每天第一道做对的题送一次免费单抽 ---------- */
// 天数和够不够格由服务器按做题记录算（lib/server/brawl-study.ts），这里只管发和显示。
const STUDY_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const STUDY_REWARDS = [
  ...Object.keys(RELICS).filter((id) => RELICS[id].study).map((id) => ({ kind: 'relics', id, days: RELICS[id].study, name: RELICS[id].name, label: '限定饰品' })),
  ...Object.keys(STUDY_SK).map((id) => ({ kind: 'skins', id, days: STUDY_SK[id].study, name: `${CLASSES[STUDY_SK[id].h].name} · ${STUDY_SK[id].n}`, label: STUDY_SK[id].r === 2 ? '限定传说皮肤' : '限定皮肤' })),
].sort((a, b) => a.days - b.days);
let study = null;
const freeDrawReady = () => !!study?.passedToday && meta.study.freeDay < study.day;
const nextStudyReward = () => study && STUDY_REWARDS.find((reward) => !meta[reward.kind].includes(reward.id));

// 做对一道中等题 10 积分（lib/server/brawl-practice-points.ts），换算题数时按这个算。
const PRACTICE_POINTS_PER_PROBLEM = 10;

// 游戏积分要比做题慢：击倒只占小头，难度按倍率给，每天有上限。做题积分不受上限影响。
const DAILY_RUN_POINTS = 200;
const today = () => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const runPointsLeft = (daily = meta.study) => Math.max(0, DAILY_RUN_POINTS - (daily.runDay === today() ? daily.runPoints || 0 : 0));
function calculateRunPoints(player, elapsed, difficulty, win, daily = meta.study) {
  let base = (Math.floor(player.kills / 100) + Math.floor(elapsed / 30) + (win ? 30 : 0)) * difficulty.points;
  let rate = 100 + growthBonus('points');
  for (const [id, count] of Object.entries(player.relics)) {
    const item = RELICS[id];
    if (item.pointsFlat) base += (item.pointsFlat + itemExtraLevels('relics', id)) * count;
    if (item.pointsRate) rate += (item.pointsRate + itemExtraLevels('relics', id)) * count;
  }
  for (const id of Object.keys(player.arts)) {
    const item = ARTS[id];
    if (win && item.pointsWin) base += item.pointsWin + itemExtraLevels('arts', id);
    if (item.pointsRate) rate += item.pointsRate + itemExtraLevels('arts', id);
  }
  return Math.min(runPointsLeft(daily), Math.floor(base * rate / 100));
}
const runPointsNote = (points) => points < runPointsLeft() ? '' : `每天打游戏最多拿 ${DAILY_RUN_POINTS} 积分，做题不受这个限制。`;

function createProgressActions({ saveMeta, liveKills, checkAch }) {
  /* ---------- 成就 ---------- */
  // get = 达成后送的同学或饰品；pts = 送积分
  const ACH = [
    { id: 'first', n: '第一节课', d: '完成任意一局', ic: 'flag', pts: 15 },
    { id: 'pass', n: '期末及格', d: '通关一次标准模式', ic: 'crown', pts: 55 },
    { id: 'k500', n: '清扫走廊', d: '一局击倒 500 个怪', ic: 's_dmg', get: ['relics', 'redpen'] },
    { id: 'task3', n: '热心肠', d: '一局完成 3 个地图任务', ic: 'chest', get: ['relics', 'dual'] },
    { id: 'ddl3', n: 'DDL 克星', d: '一局打倒 3 个 DDL 沙漏人', ic: 'watch', get: ['relics', 'poster'] },
    { id: 'clean', n: '毫发无伤', d: '开局 2 分钟内一点伤都没受', ic: 's_armor', get: ['relics', 'sharpener'] },
    { id: 'stack5', n: '囤囤鼠', d: '一局里同一件饰品叠到 5 件', ic: 'charm', get: ['relics', 'scratch'] },
    { id: 'elem2', n: '双元素', d: '一个技能注入两种元素', ic: 'fire', pts: 35 },
    { id: 'lv10', n: '满级', d: '把一个技能升到 Lv 10', ic: 'star', pts: 40 },
    { id: 'k5000', n: '千人斩', d: '累计击倒 5000 个怪', ic: 'target', pts: 90, goal: () => [meta.stat.kills + liveKills(), 5000] },
    { id: 'hard', n: '学神', d: '通关标准模式的困难难度', ic: 'crown', get: ['heroes', 'monitor'], note: '同时解锁无尽模式' },
    { id: 'win3', n: '老油条', d: '累计通关 3 次', ic: 'flag', get: ['relics', 'ink'], goal: () => [meta.stat.wins, 3] },
    { id: 'e15', n: '熬夜冠军', d: '无尽模式坚持 15 分钟', ic: 'watch', get: ['heroes', 'swimmer'] },
    { id: 'e20', n: '不眠不休', d: '无尽模式坚持 20 分钟', ic: 'bubble', pts: 120 },
    { id: 'pull10', n: '大鹅饲养员', d: '抽卡累计 10 次', ic: 'sparkle', pts: 30, goal: () => [meta.stat.pulls, 10] },
    { id: 'class10', n: '全班到齐', d: '拥有 10 位同学', ic: 'grid', pts: 90, goal: () => [meta.heroes.length, 10] },
  ];
  const ACH_LOCK = {}; for (const a of ACH) if (a.get) ACH_LOCK[a.get[0] + ':' + a.get[1]] = a;
  const achFor = (kind, id) => ACH_LOCK[kind + ':' + id];
  const drawableHeroes = Object.keys(CLASSES).filter((id) => !DEF0.heroes.includes(id) && !achFor('heroes', id));

  const hasUnreadDraw = (pool) => pool === 'heroes' ? drawableHeroes.some((id) => isUnread(`heroes:${id}`))
    : pool === 'skins' ? hasUnread('skins')
    : pool === 'skills' ? ['ults', 'skills', 'arts', 'relics'].some(hasUnread)
    : Object.keys(GACHA_POOLS).some(hasUnreadDraw);
  function readNotice(key) {
    const index = meta.unread.indexOf(key);
    if (index < 0) return false;
    meta.unread.splice(index, 1);
    saveMeta();
    return true;
  }

  function migrateGrowth() {
    if (meta.growth.armor != null) {
      meta.growth.points ??= meta.growth.armor;
      delete meta.growth.armor;
      saveMeta();
    }
  }
  function resetGrowth() {
    const refund = growthRefund();
    if (!refund) return 0;
    meta.pts += refund;
    meta.growth = {};
    saveMeta();
    return refund;
  }
  function buyGrowth(id) {
    if (!Object.hasOwn(GROWTH_STATS, id)) return false;
    const level = growthLevel(id), cost = growthCost();
    if (level >= GROWTH_CAP || meta.pts < cost) return false;
    meta.pts -= cost;
    meta.growth[id] = level + 1;
    saveMeta();
    return true;
  }

  const remainingGachaHeroes = () => drawableHeroes.filter((id) => !isOpen(id));
  const randomGachaItem = (items) => items[Math.floor(Math.random() * items.length)];

  function gachaRoll(pool, atLeastRare) {
    if (pool === 'heroes') {
      const id = randomGachaItem(remainingGachaHeroes());
      meta.heroes.push(id);
      return { tier: 1, id: `hero_${id}`, dup: false, back: 0 };
    }
    const st = meta.stat;
    st.pity = clamp(Math.floor(Number(st.pity)) || 0, 0, GACHA.pity - 1) + 1;
    const roll = Math.random();
    const legendary = st.pity === GACHA.pity || roll < GACHA.legendary;
    if (pool === 'skills' && !legendary) {
      const rare = atLeastRare || roll < GACHA.legendary + GACHA.rareFragment;
      const kind = randomGachaItem(Object.keys(FRAGMENT_POOLS));
      const id = randomGachaItem(Object.keys(FRAGMENT_POOLS[kind]).filter((id) => fragmentDrops(kind, id)));
      return { tier: rare ? 1 : 0, ...grantFragments(kind, id, rare ? 8 : 4) };
    }
    if (legendary) st.pity = 0;
    const tier = legendary ? 2 : 1;
    const ult = pool === 'skills';
    const id = randomGachaItem(ult ? G_ULT : G_SKINS.filter((skin) => SKINS[skin].r === tier));
    const collection = ult ? meta.ults : meta.skins;
    const rewardId = ult ? id.slice(4) : id;
    const own = collection.includes(rewardId);
    if (!own) collection.push(rewardId);
    return { tier, id, dup: own, back: own ? GACHA.duplicateBack[tier] : 0 };
  }
  function canGachaDraw(pool, n) {
    if (!Object.hasOwn(GACHA_POOLS, pool) || (n !== 1 && n !== 10)) return false;
    if (pool === 'heroes' && (n !== 1 || remainingGachaHeroes().length === 0)) return false;
    return meta.pts >= gachaCost(pool, n);
  }
  function drawRewards(n, pool) {
    if (!canGachaDraw(pool, n)) return null;
    const free = usesFreeDraw(pool, n);
    meta.pts -= gachaCost(pool, n);
    if (free) meta.study.freeDay = study.day;
    const res = [];
    for (let i = 0; i < n; i++) {
      res.push(gachaRoll(pool, n === 10 && i === n - 1 && !res.some((q) => q.tier >= 1)));
    }
    for (const q of res) {
      meta.pts += q.back;
      if (newDrawItem(q)) markUnread(gachaNoticeKey(q.id, q.kind));
    }
    meta.stat.pulls += n; saveMeta(); checkAch(false); return res;
  }
  function buy(kind, id) {
    if (!PRICE[kind] || meta[kind].includes(id) || achFor(kind, id) || meta.pts < PRICE[kind]) return false;
    meta.pts -= PRICE[kind];
    meta[kind].push(id);
    if (kind === 'heroes') markUnread(`heroes:${id}`);
    saveMeta(); checkAch(false); return true;
  }

  // 返回这次新解锁的奖励（没有就是 null）
  function applyStudy(next) {
    if (!next || typeof next.day !== 'string') return null;
    study = next;
    if (!meta.study || typeof meta.study.freeDay !== 'string') meta.study = { freeDay: '', runDay: '', runPoints: 0 };
    const unlocked = STUDY_REWARDS.filter((reward) => next.best >= reward.days && !meta[reward.kind].includes(reward.id));
    if (!unlocked.length) return null;
    for (const reward of unlocked) {
      meta[reward.kind].push(reward.id);
      markUnread(`${reward.kind}:${reward.id}`);
    }
    saveMeta();
    return unlocked;
  }

  return {
    ACH, achFor, hasUnreadDraw, readNotice, migrateGrowth, resetGrowth, buyGrowth, buy, applyStudy,
    drawableHeroes, remainingGachaHeroes, canGachaDraw, drawRewards,
  };
}

export {
  PRACTICE_POINTS_PER_PROBLEM, today, calculateRunPoints, runPointsNote,
  FRAGMENT_POOLS, study, nextStudyReward, hasUnread, meta, freeDrawReady, GROWTH_COST_STEP,
  growthCost, growthTotal, GROWTH_STATS, growthLevel, GROWTH_CAP, growthBonusLabel,
  growthRefund, endlessOpen, isUnread, achReward, SKINS, DEF0, PRICE, itemExtraLevels,
  relicLevelDamage, artLevelHp, itemLevel, fragmentCount, fragmentComplete, ITEM_MAX_LEVEL,
  FRAGMENT_REFUND, fragmentCost, G_ULT, G_SKINS, gItem, RC, RN, isOpen, fragmentDrops,
  fragmentKey, fragmentName, fragmentOwned, FRAGMENT_LABEL, skinHow, skillOpen, altOwned,
  FRAGMENT_UNLOCK, gachaNoticeKey, GACHA_POOLS, FREE_DRAW_POOL, GACHA, usesFreeDraw,
  gachaCost, gachaHero, newDrawItem, skinOf, createProgressActions, growthBonus, markUnread,
  unlockSavedWeapons, difficultyLevel, difficultyOpen, STUDY_TZ, STUDY_REWARDS,
};
