import { PLAYER_SPEED, UPS, WBASE, LVUP, skillUpgradeAmount } from './game-rules.js';

const BASE_ST = { dmg: 0, crit: 0.05, critDmg: 1.5, atkSpd: 0, luck: 0, dodge: 0, armor: 0, regen: 0, speed: 0, xp: 0, maxHp: 0 };
function classBaseStats(hero) {
  return {
    ...BASE_ST,
    crit: hero.baseCrit ?? BASE_ST.crit,
  };
}
const player = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, hp: 100, maxHp: 100, speed: PLAYER_SPEED, magnet: 2.4, lvl: 1, xp: 0, need: 6, kills: 0, weapons: {}, wup: {}, st: { ...BASE_ST }, relics: {}, evo: {}, alt: {}, duos: {}, elem: {}, sp: {}, arts: {}, revives: 1, koi: 0, shield: false, ph: 0, hit: 0, seed: 0.2, moving: 0, spinT: 0, slowT: 0, stepAcc: 0, stepSide: 1, iframe: 0 };
const R = (id) => player.relics[id] || 0;
const A = (id) => !!player.arts[id];
const W = (id) => player.weapons[id] || 0;

const SPX = (w, k) => !!(player.sp[w] && player.sp[w][k]);
const knockbackRank = (upgrades) => upgrades?.kb ? 2 : upgrades?.knockback ? 1 : 0;
const quantityRank = (w) => Number(player.sp[w]?.two || 0);
function specialUpgradeAvailable(w, id) {
  if (id === 'two') return quantityRank(w) < UPS.n.max;
  if (id === 'knockback') return knockbackRank(player.sp[w]) === 0;
  return !SPX(w, id) && (id !== 'kb' || SPX(w, 'knockback'));
}
function ws(id) {
  const b = WBASE[id], upgrade = player.wup[id], stat = LVUP[id], X = player.sp[id] || {};
  const bonus = (upgrade?.bonus ?? (upgrade?.lv || 0) * skillUpgradeAmount(id)) / 100;
  const dm = stat === 'dmg' ? 1 + bonus : 1, rt = (stat === 'rate' ? 1 + bonus : 1) * (X.cd ? 1.33 : 1), ar = X.big ? 1.3 : 1;
  return { ...b, dmg: b.dmg * dm, cd: b.cd / rt, atk: b.atk ? b.atk / rt : 0, range: (b.range || 0) * ar, rad: (b.rad || 0) * ar, n: (b.n || 0) + quantityRank(id),
    pierce: b.pierce || 0, dur: (b.dur || 0) * (X.long ? 1.5 : 1) * (1 + 0.1 * R('bath')) };
}
const wLevel = (id) => 1 + (player.wup[id]?.lv || 0);

// 通用属性
const signedPercent = (value) => {
  const percent = Math.round(value * 100);
  return `${percent >= 0 ? '+' : ''}${percent}%`;
};
const STATS = {
  dmg:     { name: '基础伤害', fl: '熬夜刷题', c: '#e0473c', ch: '力', step: 0.04, show: signedPercent },
  crit:    { name: '暴击率',   fl: '灵光一闪', c: '#ffb020', ch: '暴', step: 0.01, max: 1, show: (v) => `${Math.round(v * 100)}%` },
  critDmg: { name: '暴击伤害', fl: '满分卷子', c: '#ff7a3a', ch: '伤', step: 0.08, show: (v) => `×${v.toFixed(2)}` },
  atkSpd:  { name: '攻速',     fl: '手速',     c: '#3f97e8', ch: '速', step: 0.04, show: signedPercent },
  luck:    { name: '幸运',     fl: '锦鲤',     c: '#ff6fa8', ch: '运', step: 0.01, max: 0.2, show: (v) => `${Math.round(v * 100)}%` },
  dodge:   { name: '闪避',     fl: '溜得快',   c: '#38b2c9', ch: '闪', step: 0.02, max: 0.8, show: (v) => `${Math.round(v * 100)}%` },
  armor:   { name: '护甲',     fl: '厚外套',   c: '#7a8394', ch: '甲', step: 1, show: (v) => String(Math.round(v)) },
  regen:   { name: '回复速度', fl: '保温杯',   c: '#3faa6a', ch: '回', step: 0.1, show: (v) => `${v.toFixed(2)}/秒` },
  speed:   { name: '移动速度', fl: '新球鞋',   c: '#5fb04f', ch: '跑', step: 0.03, show: (v) => `+${Math.round(v * 100)}%` },
  xp:      { name: '经验效率', fl: '课堂笔记', c: '#3fc98a', ch: '学', step: 0.04, show: (v) => `+${Math.round(v * 100)}%` },
  maxHp:   { name: '生命上限', fl: '早餐吃饱', c: '#ff8a6b', ch: '命', step: 8, show: () => `${Math.round(player.maxHp)}` },
};
// 普通 / 稀有 / 史诗 / 传奇：数值是 1 / 2 / 3 / 4 倍
const TIER = [{ k: 1, n: '普通' }, { k: 2, n: '稀有' }, { k: 3, n: '史诗' }, { k: 4, n: '传奇' }];
function rollTier() { const L = player.st.luck || 0, r = Math.random(); return r < 0.015 + L * 0.25 ? 3 : r < 0.07 + L * 0.6 ? 2 : r < 0.27 + L * 1.2 ? 1 : 0; }
const statVal = (id, tier) => { const v = STATS[id].step * TIER[tier].k; return id === 'armor' || id === 'maxHp' ? Math.round(v) : v; };

export {
  STATS, player, wLevel, R, A, knockbackRank, SPX, W, ws, quantityRank, classBaseStats,
  rollTier, statVal, TIER, specialUpgradeAvailable,
};
