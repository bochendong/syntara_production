import { BOSS_T, DIFFS } from './game-rules.js';
import { player } from './player-stats.js';

// One match runs per game document. Array replacements from the host must be visible to every system.

const match = {
  phase: 'title',
  elapsed: 0,
  realTime: 0,
  difficulty: 'easy',
  mode: 'std',
  titleStep: 'home',
  heroId: 'brawler',
  selectedIndex: 0,
  network: null,
  run: { tasks: 0, hg: 0, hit: -1, dmg: 0, taken: 0, downs: 0, rev: 0, top: 0 },
  nextBoss: BOSS_T,
  pendingLevels: 0,
  deathTaunt: null,
  defeatSource: null,
};

const world = {
  enemies: [],
  boss: null,
  enemyShots: [],
  gems: [],
  chests: [],
  altars: [],
  wet: [],
  task: null,
  nextTask: 50,
  taskHudTime: 0,
  sequence: 0,
  portalTime: 0,
};

const HX = 40, HZ = 34, TX = -20.3, TZ = -19.8;
const DF = () => DIFFS[match.difficulty];
const tDmg = () => 1 + match.elapsed / 30 * 0.06 + Math.max(0, match.elapsed - BOSS_T) / 60 * 0.05;
const ACID_DURATION = 4, STRONG_ACID_BONUSES = [0, 0.25, 0.35, 0.45];
const BLAST_R = 3.8, FUSE = 1.5;
const isProjectileEnemy = (type) => type === 'chalk' || type === 'ghost';
const CHOICE_SECONDS = 30;

const queuedEnemySpawns = [], BATCH_SPAWN_INTERVAL = 0.25;
const BOSS_METEOR = { radius: 2.5, warning: 1.25, damage: 46, color: 0xff4137 };
const BOSS_MISSILE_BLAST = { radius: 1.7, warning: 0.22, damage: 36, color: 0xff9e39 };
const BOSS_PULL_RADIUS = 11, BOSS_PULL_WARNING = 0.55, BOSS_PULL_DURATION = 2.35;
const bossHazards = new Map();
const BOSS_KINDS = ['boss', 'dean', 'coach', 'kraken'];
const SPAWN_TABLE = [['sleepy', 0, 5], ['bomber', 30, 0.3], ['chalk', 60, 0.7], ['cross', 120, 4], ['mole', 180, 0.25], ['clock', 240, 2], ['ink', 330, 2], ['ghost', 390, 0.75], ['phone', 450, 1.1], ['snail', 510, 0.9]];

const netGuest = () => !!(match.network && match.network.on && !match.network.host);
function netTarget(enemy) {
  let best = player.ghost || player.hp <= 0 ? null : player;
  if (!match.network?.on || (!enemy && best)) return best;
  let distance = best ? (best.x - enemy.x) ** 2 + (best.z - enemy.z) ** 2 : Infinity;
  for (const id in match.network.peers) {
    const peer = match.network.peers[id];
    if (peer.dead || peer.hp <= 0 || peer.x == null) continue;
    if (!enemy) return peer;
    const candidate = (peer.x - enemy.x) ** 2 + (peer.z - enemy.z) ** 2;
    if (candidate < distance) { distance = candidate; best = peer; }
  }
  return best;
}
function trackableBossTarget(target) {
  return target && target.hp > 0 && (target === player ? !target.ghost
    : !target.dead && match.network?.peers[target.id] === target);
}

export {
  match, HX, HZ, TX, TZ, world, netGuest, SPAWN_TABLE, isProjectileEnemy, queuedEnemySpawns,
  BOSS_METEOR, BOSS_MISSILE_BLAST, bossHazards, DF, tDmg, trackableBossTarget,
  BOSS_PULL_WARNING, netTarget, BOSS_PULL_DURATION, BOSS_PULL_RADIUS, STRONG_ACID_BONUSES,
  BOSS_KINDS, FUSE, ACID_DURATION, CHOICE_SECONDS, BLAST_R, BATCH_SPAWN_INTERVAL,
};
