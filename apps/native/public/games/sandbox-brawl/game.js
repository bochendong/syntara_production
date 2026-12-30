import {
  RELICS, ARTS, MAXLV, BOSS_T, VAMP_HEAL_MAX_HP_RATE, VAMP_HEAL_RATE, burning, EVT, ET,
  WBASE, CLS_IDS, MON_ORDER, DIFFICULTIES, DIFFS, TAGS, MODES, ENDLESS_REQUIREMENT,
  PLAYER_SPEED, ELEMS, SP, DUOS, MAXW, SKILL_LV, rarOf, UPS, SKILL_GAIN_LABELS, LVUP,
  skillUpgradeAmount, INF_LV, COMBOS, MON_INFO, MON_MORE, TIMELINE, EV_NAME, RAR3,
} from './game-rules.js';
import {
  meta, growthBonus, calculateRunPoints, runPointsNote, today, markUnread, achReward, difficultyLevel, difficultyOpen,
  endlessOpen, isOpen, SKINS, skinOf, isUnread, PRICE, RC, skinHow, GROWTH_STATS, itemLevel,
  skillOpen, altOwned, relicLevelDamage, artLevelHp,
} from './game-progress.js';
import * as THREE from './vendor/three.module.js';
import {
  world, HX, HZ, match, DF, STRONG_ACID_BONUSES, ACID_DURATION, netGuest, BLAST_R, tDmg,
  BOSS_MISSILE_BLAST, bossHazards, queuedEnemySpawns, netTarget, TX, TZ, BOSS_KINDS,
  CHOICE_SECONDS, SPAWN_TABLE, BATCH_SPAWN_INTERVAL, isProjectileEnemy, BOSS_PULL_DURATION,
  BOSS_PULL_RADIUS, FUSE,
} from './match-state.js';
import {
  rosterMatchMode, rosterSpec, rosterSession, gameAudio, sfx, isolatedDemo, gachaPreview,
  localPreview, saveParams, staticMatchPreview, skillDemoMode, rosterHero, rosterNotify,
  pickupPreview, rosterTargetMode,
} from './game-mode.js';
import { rosterArenaSide, rosterSkillElements, rosterStartGap, rosterSkillForm } from './roster-match-config.js?v=workbench';
import {
  campusElevation, campusStudentDrawScale, floorPoint, campusStudentRadius,
  campusStudentScale,
} from './campus.js?v=calm-paint';
import { clamp, rnd, TAU, PI, HP_ } from './game-math.js';
import {
  pushOutWalls, hitStar, burst, spark, ringFx, crackle, zap, blot, tele, inWall, ringMark,
  slashFx, dust, renderer, effects, camera, clearMarks, composer, titleCamera, finalPass,
  PART, GLOW, slashes, rings, hitFx, RIPS, scene, lineBlocked, footprint, regionOf, flowDir,
  FD, monsterArt, itemArt, campus, titleRoom, beginSceneFrame, beginRigFrame, shadow,
  drawCampusStudent, heroRig, RIGS, podium, fuseDiscs, statusFx, streak, GEM_CELLS,
  heroOutline, drawHeroOutline, drawFx, finishShadows, emit, roomTint, ROOM_TINT,
  stepEffects, updateMarks, torch, SCREEN_RIPS, uTime, WALLS,
} from './game-scene.js';
import { createGameSave } from './game-save.js';
import {
  player, wLevel, R, A, knockbackRank, SPX, W, ws, quantityRank, classBaseStats, STATS,
  rollTier, statVal, TIER, specialUpgradeAvailable,
} from './player-stats.js';
import {
  illustration, bump, $, ov, hide, titleEl, unreadDot, ico, fmt, wipe, illustratedBadge, hud,
  show, SKILL_FORM_ICONS, panel, REDUCED, confetti,
} from './game-ui.js';
import { CLASSES } from './classmates.js';
import {
  EC, feedback, spray, impactLines, hitStop, dmgNum, restoreHealth, ripple, kickCam, ecRand,
  ELT, ELC, elOf, pools, NUMS, sripStart, impacts, camKick, flushHealFeedback, POOL_MAX, elT,
  drawWet, drawImpacts, poolMeshes, WHITE_C, heroScreen, v3,
} from './hit-feedback.js';
import { banner, monsterArrival, stepBanner } from './game-banners.js';
import { BOSSES, WEAPONS, ALT } from './combat-catalog.js';
import {
  cleanDirt, shuffle, spawnPortalWave, startTask, spawnAltar, endTask, updateTask, sockRing,
  outerSockMaterial, sockAuraMeshes, drawTask, drawAltarMark, drawPortals, PORTALS,
  plateGrid,
} from './map-tasks.js';
import { createGameMenu } from './game-menu.js';
import { createMultiplayer } from './multiplayer.js';
import { roomViews, campusMatchHalfHeight, mapHalfDepth, campusMatchCameraDistance } from './campus-map-plan.js?v=match-camera';
import { DEATH_TAUNTS } from './death-taunts.js';
import { loadRosterMatchArt } from './roster-match-art.js';
import { createBossAttacks } from './boss-attacks.js';
import { advanceScholar } from './scholar.js?v=front-mirror';
import { WHITE, HITC, REDC, ORANGE, ICEC, ACIDC, SHOCKC, RIG_OF } from './actor-rigs.js';
import { monsterPose } from './monster-motion.js';
import { worldM } from './render-transform.js';
import { ITEM } from './campus-items.js?v=active-batches';
import { BrawlSaveConflict } from './brawl-cloud.js';

// 按稀有度抽一件解锁过的饰品。w = [普通, 稀有, 传奇] 的权重，curse = 抽到代价饰品的概率
function rollRelic(w, curse = 0, skip = []) {
  const open = Object.keys(RELICS).filter((id) => meta.relics.includes(id) && !skip.includes(id));
  const cur = open.filter((id) => RELICS[id].curse); if (cur.length && Math.random() < curse) return cur[(Math.random() * cur.length) | 0];
  for (let t = 0; t < 4; t++) { let r = Math.random() * (w[0] + w[1] + w[2]), k = 0; while ((r -= w[k]) > 0 && k < 2) k++; const p = open.filter((id) => !RELICS[id].curse && RELICS[id].r === k); if (p.length) return p[(Math.random() * p.length) | 0]; }
  const p = open.filter((id) => !RELICS[id].curse); return p.length ? p[(Math.random() * p.length) | 0] : null;
}

const tC2 = new THREE.Color();

let cups = [];

/* ================= 空间网格 ================= */
const CELL = 1.6; let grid = new Map();
const key = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
function buildGrid() { grid = new Map(); for (const e of world.enemies) { const k = key(Math.floor(e.x / CELL), Math.floor(e.z / CELL)); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(e); } }
function query(x, z, R, cb) {
  const c0 = Math.floor((x - R - 2.3) / CELL), c1 = Math.floor((x + R + 2.3) / CELL), r0 = Math.floor((z - R - 2.3) / CELL), r1 = Math.floor((z + R + 2.3) / CELL);
  for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) { const a = grid.get(key(cx, cz)); if (!a) continue; for (const e of a) { if (e.dead || e.inv || e.spawn > 0.3) continue; const dx = e.x - x, dz = e.z - z, rr = R + e.r; if (dx * dx + dz * dz < rr * rr) cb(e, dx, dz); } }
}
function nearest(x, z, maxD = 14, skip) { let best = null, bd = maxD * maxD; for (const e of world.enemies) { if (e.dead || e.inv || e.spawn > 0.3 || (skip && skip.has(e))) continue; const dx = e.x - x, dz = e.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = e; } } return best; }
function clampFieldPosition(o, margin = 0) {
  const halfSide = rosterMatchMode ? rosterArenaSide(rosterSpec, rosterSession.form) / 2 : 0;
  const x = rosterMatchMode ? halfSide - margin - 0.45 : HX;
  const z = rosterMatchMode ? halfSide / Math.sin(campusElevation) - margin - 0.55 : HZ;
  o.x = clamp(o.x, -x, x);
  o.z = clamp(o.z, -z, z);
}
function pushOutProps(o, r) { pushOutWalls(o, r); clampFieldPosition(o, r); }

/* ================= 游戏状态 ================= */

const saves = createGameSave({ liveKills, checkAch, showTitle, renderHome: () => renderHome() });
const { saveMeta, progress, practiceLink, cloudGame, showSaveError, startCloudGame, recordEndlessTime } = saves;
const { ACH, achFor, readNotice, buy } = progress;

let settled = false;
const runPoints = (win) => calculateRunPoints(player, match.elapsed, DF(), win);
function settle(win) {
  if (settled) return 0; settled = true; const p = runPoints(win); meta.pts += p;
  const day = today(); meta.study.runPoints = (meta.study.runDay === day ? meta.study.runPoints || 0 : 0) + p; meta.study.runDay = day;
  const st = meta.stat; st.runs++; st.kills += player.kills; if (win) { st.wins++; if (match.difficulty === 'hard') st.hardWin++; }
  if (win && match.mode === 'std' && !meta.clearedDifficulties.includes(match.difficulty)) meta.clearedDifficulties.push(match.difficulty);
  if (match.mode === 'endless' && match.elapsed > 30) { meta.top.push({ t: Math.floor(match.elapsed), h: match.heroId, d: match.difficulty }); meta.top.sort((a, b) => b.t - a.t); meta.top.length = Math.min(5, meta.top.length); }
  saveMeta(); checkAch(true, win ? 'win' : 'lose'); return p;
}
/* ---------- 成就 ---------- */

function liveKills() { return (match.phase === 'play' || match.phase === 'paused' || match.phase === 'dead') && !settled ? player.kills : 0; }
let achClock = 0;
function checkAch(inRun, final) {
  const P = inRun ? player : null, c = {
    first: !!final, pass: final === 'win', hard: final === 'win' && match.difficulty === 'hard',
    k500: P && P.kills >= 500, task3: P && match.run.tasks >= 3, ddl3: P && match.run.hg >= 3, clean: P && match.elapsed >= 120 && match.run.hit < 0,
    stack5: P && Object.values(P.relics).some((v) => v >= 5), elem2: P && Object.values(P.elem).some((a) => a.length >= 2), lv10: P && Object.keys(P.weapons).some((w) => wLevel(w) >= MAXLV),
    e15: P && match.mode === 'endless' && match.elapsed >= 900, e20: P && match.mode === 'endless' && match.elapsed >= 1200,
    k5000: meta.stat.kills + liveKills() >= 5000, win3: meta.stat.wins >= 3, pull10: meta.stat.pulls >= 10, class10: meta.heroes.length >= 10,
  };
  for (const a of ACH) {
    if (!c[a.id] || meta.ach.includes(a.id)) continue;
    meta.ach.push(a.id);
    markUnread(`ach:${a.id}`);
    if (a.pts) meta.pts += a.pts;
    if (a.get && !meta[a.get[0]].includes(a.get[1])) {
      const [kind, id] = a.get;
      meta[kind].push(id);
      if (kind === 'heroes') markUnread(`heroes:${id}`);
    }
    saveMeta();
    achToast(a);
  }
}
const achEl = document.createElement('div'); achEl.id = 'achT'; document.body.appendChild(achEl); const achQ = []; let achBusy = false;
function achToast(a) { gameAudio.play('achievement'); achQ.push(a); if (!achBusy) nextToast(); }
function nextToast() { const a = achQ.shift(); if (!a) { achBusy = false; return; } achBusy = true; achEl.innerHTML = `${illustration('ach', a.id)}<div><b>成就达成：${a.n}</b><small>获得${achReward(a)}${a.note ? '，' + a.note : ''}</small></div>`; achEl.classList.add('on'); setTimeout(() => { achEl.classList.remove('on'); setTimeout(nextToast, 450); }, 2800); }

let timeScale = 1, nextElite = 75, nextBats = 25, nextBomb = 90, bossCount = 0, ev = {};
let pendingUlt = [], gifts = [], corpses = [], drops = [], pendingInfuse = [], CW = null, watchT = 12, shieldT = 10;
let eid = 0, shots = [], planes = [], minions = [], lamps = [], ducks = [], slippers = [], books = [], blasts = [];

let nextEnemySpawnAt = 0, nextBatchSpawnAt = 0;

let bossOrder = ['boss'], forceBoss = null;
const nextBossKind = () => forceBoss || bossOrder[bossCount % bossOrder.length] || 'boss';
let cls = CLASSES.brawler;
const cds = {};

// 单人中等难度每分钟刷怪血量，单位是万。第 8 格对应波内 7:00–8:00。
const WAVE_HP_BUDGETS = [
  [0.3, 0.6, 1.0, 1.7, 2.7, 4.1, 5.9, 8.2, 11, 14.5],
  [9, 12, 15, 18, 21, 24, 27, 30, 34, 38],
  [30, 33, 36, 39, 42, 45, 48, 52, 56, 60],
];
const WAVE_ENEMY_HP = [1, 7.4, 10, 13];
let endlessWaveStartedAt = null, waveSpawnBudget = null;
const waveElapsed = () => match.elapsed - (endlessWaveStartedAt ?? 0);
const waveIndex = () => match.mode === 'endless' ? bossCount : 0;
function enemySpawnBudget() {
  const elapsed = waveElapsed(), minute = Math.floor(elapsed / 60), wave = waveIndex();
  if (waveSpawnBudget?.wave === wave && waveSpawnBudget.minute === minute) return waveSpawnBudget;
  const curve = WAVE_HP_BUDGETS[Math.min(wave, WAVE_HP_BUDGETS.length - 1)];
  const extraWaves = Math.max(0, wave - (WAVE_HP_BUDGETS.length - 1));
  const budget = curve[Math.min(minute, curve.length - 1)] + extraWaves * (curve[7] - curve[0]);
  const teamRate = match.network?.on && match.network.host ? 1 + 0.4 * (match.network.n - 1) : 1;
  const limit = budget * 10000 * DF().hp * netHp() * DF().rate * teamRate;
  waveSpawnBudget = { wave, minute, limit, used: 0, pending: null };
  return waveSpawnBudget;
}
function enemyHpScale() {
  const wave = waveIndex();
  const base = WAVE_ENEMY_HP[wave] ?? WAVE_ENEMY_HP.at(-1) + (wave - WAVE_ENEMY_HP.length + 1) * 3;
  const end = WAVE_ENEMY_HP[wave + 1] ?? base + 3;
  return (base + (end - base) * clamp(waveElapsed() / BOSS_T, 0, 1)) * DF().hp * netHp();
}

const MAX_CONTACT_ENEMIES = 3;
// 10 分钟时约 4.1（原 5.5），始终明显慢于玩家 5.7。
const ENEMY_START_SPEED = 1.3, ENDLESS_WAVE_START_SPEED = 1.55, ENEMY_SPEED_PER_MINUTE = 0.28;
// 场上所有怪都按同一波的起步速度和已用时间移动。
function enemyMoveSpeed() {
  const startSpeed = endlessWaveStartedAt === null ? ENEMY_START_SPEED : ENDLESS_WAVE_START_SPEED;
  return startSpeed + (waveElapsed() / 60) * ENEMY_SPEED_PER_MINUTE;
}
function dmgMul(tag) {
  let m = (1 + player.st.dmg) * (tag === cls.tag ? 1.2 : 1);
  if (tag === 'melee') m *= 1 + 0.08 * R('wrist');
  if (tag === 'ranged') m *= 1 + 0.08 * R('sticky'); if (tag === 'gun') m *= 1 + 0.08 * R('powder'); if (tag === 'magic') m *= 1 + 0.08 * R('starSticker');
  if (A('errbook')) m *= 1 + 0.01 * (player.errN || 0); if (A('merit') && player.hp > player.maxHp * 0.8) m *= 1.25; if (A('badge')) m *= 1 + 0.03 * Object.keys(player.relics).length;
  if (tag === 'summon') m *= 1 + RELICS.snack.summonDamage * R('snack');
  m *= (1 + 0.15 * R('allnight')) * Math.pow(0.96, R('slack'));
  if (A('plate')) m *= 1 + Math.max(0, player.st.armor) * 0.01; if (A('last') && player.hp < player.maxHp * 0.35) m *= 1.6;
  return m;
}
function cdMul(tag) {
  let m = 1 / (1 + player.st.atkSpd);
  if (tag === 'gun') m *= Math.pow(0.93, R('mag'));
  if (tag === 'magic') m *= Math.pow(0.93, R('caffeine'));
  if (tag === 'summon') m /= 1 + RELICS.banner.summonSpeed * R('banner');
  return m;
}
const area = (tag) => (tag === 'melee' ? (1 + 0.08 * R('dumbbell') + 0.05 * R('bucket')) : 1) * (tag === 'magic' ? 1 + 0.1 * R('ink') : 1);
const KNOCK = () => (1 + RELICS.mom.knockback * R('mom'));
function hitEnemy(e, dmg, kx = 0, kz = 0, tag = '', opts = {}) {
  if (e.dead || e.inv) return;
  const els = !opts.noElem && CW ? player.elem[CW] : null, xs = (!opts.raw && CW && player.sp[CW]) || null;
  const critRate = (xs && xs.crit ? 0.2 : 0) + player.st.crit + (tag === 'gun' ? RELICS.reddot.gunCrit * R('reddot') : 0) + (e.brittle > 0 ? 0.3 : 0);
  const crit = !opts.noCrit && Math.random() < critRate;
  const critX = player.st.critDmg + 0.5 * R('glass') + (xs?.crit ? 1 : 0);
  if (!opts.noCrit && !(e.fxT > match.realTime)) { e.fxT = match.realTime + 0.1; const hc = CW ? EC(CW) ?? WPC[CW]?.[0] ?? 0xffffff : 0xffffff, hy = Math.min(2.4, e.r * 1.6 + 0.5);
    hitStar(e.x, e.z, hc, (crit ? 1.9 : 1.15) * Math.min(2, 0.8 + e.r * 0.5), hy); burst(e.x, hy, e.z, 0xffffff, crit ? 6 : 2, 5.5, 0.2, 0.28, 8); spark(e.x, hy, e.z, hc, crit ? 7 : 3, 5, 0.34, 0.3, 3);
    if (crit) { hitStar(e.x, e.z, 0xffe07a, 2.6 * Math.min(2, 0.8 + e.r * 0.5), hy); ringFx(e.x, e.z, e.r + 1.1, 0xffe07a, 0.2, 0.95); feedback.shake = Math.max(feedback.shake, 0.07); } }
  const elite = e.type === 'boss' || e.type === 'hourglass';
  let xm = 1;
  if (xs) { if (xs.exec && e.hp < e.maxHp * 0.3) xm *= 1.8; if (xs.first && e.hp >= e.maxHp) xm *= 1.6; if (xs.elite && elite) xm *= 1.8; if (xs.near && Math.hypot(e.x - player.x, e.z - player.z) < 3) xm *= 1.7; }
  const baseHit = xm * (opts.raw ? dmg : dmg * dmgMul(tag) * (crit ? critX : 1) * (elite ? 1 + 0.1 * R('redpen') : 1));
  const strongAcidFinisher = els?.[0] === 'acid' && els[1] === 'acid' &&
    e.strongAcid > 0 && e.acidStacks === STRONG_ACID_BONUSES.length - 1;
  const v = baseHit * (e.stink > 0 ? 1.25 : 1) * (1 + acidBonus(e)) * (strongAcidFinisher ? 1.35 : 1);
  { const dealt = Math.max(0, Math.min(v, e.hp)); match.run.dmg += dealt; if (dealt > match.run.top) match.run.top = dealt; }
  e.hp -= v; e.hit = 1;
  { // 每次挨打：往后弹一下、短暂停住；暴击再真的推开一点，并喷火花、画冲击线
    let hx = kx, hz = kz; if (!hx && !hz) { hx = e.x - player.x; hz = e.z - player.z; } const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    const heavy = e.type === 'boss' ? 0.15 : e.giant || elite ? 0.45 : 1;
    e.rdx = hx; e.rdz = hz; e.rcl = Math.min(1.4, (e.rcl || 0) + (crit ? 0.9 : 0.5)) * heavy; e.stun = Math.max(e.stun || 0, (crit ? 0.09 : 0.045) * heavy);
    if (!opts.noCrit && e.fxT === match.realTime + 0.1) { const hy = Math.min(2.4, e.r * 1.6 + 0.5), hc = CW ? EC(CW) ?? WPC[CW]?.[0] ?? 0xffffff : 0xffffff; spray(e.x, hy, e.z, hx, hz, crit ? 0xffe07a : hc, crit ? 7 : 3, crit ? 9 : 6); if (crit) { impactLines(e.x, hy, e.z, Math.atan2(hx, hz), 0xfff3c0, 1.4 + e.r); feedback.camPunch = Math.max(feedback.camPunch, 0.5); hitStop(elite || e.giant ? 0.06 : 0.03, 0.35); } }
    if (crit && heavy === 1) { e.kx += hx * 3; e.kz += hz * 3; }
  }
  const rank = knockbackRank(xs);
  if ((kx || kz) && (rank || opts.knockback || opts.pull)) {
    const resistance = (e.giant ? 0.25 : 1) * (e.type === 'boss' ? 0.05 : e.type === 'hourglass' || e.type === 'bomber' ? 0.25 : 1);
    const force = resistance * KNOCK() * Math.max(1, rank);
    e.kx += kx * force;
    e.kz += kz * force;
  }
  if (match.phase === 'play' && v > 0) gameAudio.play(crit ? 'crit' : 'hit');
  dmgNum(e.x, e.z, v, crit ? 'crit' : '', e.r * 2 + 0.6, e);
  if (crit && A('vamp')) restoreHealth(player, Math.min(player.maxHp * VAMP_HEAL_MAX_HP_RATE, v * VAMP_HEAL_RATE));
  if (xs) { if (xs.stun && e.type !== 'boss' && Math.random() < 0.15) { e.frz = Math.max(e.frz || 0, 0.8); spark(e.x, e.r * 2 + 0.5, e.z, 0xffe07a, 5, 2, 0.3, 0.5, 0); } if (xs.mark) e.stink = Math.max(e.stink || 0, 3); }
  if (els && els.length && !e.dead) applyElems(e, v, els, baseHit);
  if (!elite && !e.dead && e.hp > 0 && A('judge') && e.hp < e.maxHp * 0.15) { e.hp = 0; dmgNum(e.x, e.z, '✗', 'crit', e.r * 2 + 1); }
  if (e.hp <= 0 && !e.dead) { killEnemy(e, tag);
    if (e.type === 'bossMissile') return;
    if (xs) { if (xs.boom && !opts.noChain) boom(e.x, e.z, 1.9, dmg * 0.6, tag, 0xffb04a, true); if (xs.leech && Math.random() < 0.08) restoreHealth(player, 2);
      if (xs.gem && Math.random() < 0.2) world.gems.push({ x: e.x + rnd(-0.4, 0.4), z: e.z + rnd(-0.4, 0.4), v: 1 + Math.floor(match.elapsed / 90), sz: 0, pull: false, s: 0, ph: Math.random() * 6 }); } }
}
const BURN_DURATION = 3, BURN_INTERVAL = 0.5;

const burnBonus = () => (1 + RELICS.grimoire.burnDamage * R('grimoire')) * (1 + 0.1 * R('laundry'));
function acidBonus(target) {
  if (target.strongAcid > 0) return STRONG_ACID_BONUSES[target.acidStacks];
  return target.acid > 0 ? 0.25 : 0;
}
function markAcid(target, strongHits = 0) {
  target.acid = ACID_DURATION;
  if (strongHits > 0) {
    const stacks = target.strongAcid > 0 ? target.acidStacks : 0;
    target.acidStacks = Math.min(STRONG_ACID_BONUSES.length - 1, stacks + strongHits);
    target.strongAcid = ACID_DURATION;
  }
  if (netGuest() && target.nid != null) {
    const queued = match.network.acidHits.get(target.nid) || 0;
    match.network.acidHits.set(target.nid, Math.min(STRONG_ACID_BONUSES.length - 1, queued + strongHits));
  }
}
function markIce(target, freeze = 0) {
  target.slow = Math.max(target.slow, 1.5);
  target.chill = 1.5;
  if (freeze > 0 && target.type !== 'boss') target.frz = Math.max(target.frz, freeze);
  if (netGuest() && target.nid != null) {
    match.network.iceHits.set(target.nid, Math.max(match.network.iceHits.get(target.nid) || 0, freeze));
  }
}
function setBurn(target, dps, duration = BURN_DURATION) {
  if (!(target.burn > 0)) target.burnDps = 0;
  target.burn = Math.max(target.burn || 0, duration);
  target.burnDps = Math.max(target.burnDps, dps);
}

function applyBurn(target, hitDamage) {
  setBurn(target, hitDamage * burnBonus() / (3 * BURN_DURATION));
}

function addBurn(target, damage, blast = 0, spread = 0) {
  const bonus = burnBonus();
  const layers = target.burnLayers ??= [];
  layers.push({ remaining: BURN_DURATION, dps: damage * bonus / BURN_DURATION, blast: blast * bonus, spread: spread * bonus });
}

function tickBurn(target, dt) {
  const elapsed = Math.min(dt, Math.max(0, target.burn));
  target.burn -= elapsed;
  target.burnDamage += elapsed * target.burnDps;
  const layers = target.burnLayers;
  for (let i = (layers?.length ?? 0) - 1; i >= 0; i--) {
    const layer = layers[i], step = Math.min(dt, layer.remaining);
    target.burnDamage += step * layer.dps;
    layer.remaining -= step;
    if (layer.remaining <= 0) layers.splice(i, 1);
  }
  target.burnTick += dt;
  if (target.burnTick < BURN_INTERVAL && burning(target)) return 0;
  const damage = target.burnDamage;
  target.burnTick = 0;
  target.burnDamage = 0;
  return damage;
}

// 元素效果：单个元素各管各的，两个元素再叠一层组合效果
// 传递持续状态。每次命中排入的灼烧伤害由各组合单独结算。
function carry(a, b) {
  if (a.burn > 0) setBurn(b, a.burnDps, a.burn);
  if (a.acid > 0) b.acid = Math.max(b.acid || 0, a.acid);
  if (a.chill > 0) { b.chill = Math.max(b.chill || 0, a.chill); b.slow = Math.max(b.slow, a.slow); }
  if (a.fb > 0) { b.fb = Math.max(b.fb || 0, a.fb); b.fbDps = Math.max(b.fbDps || 0, a.fbDps || 0); }
  if (a.brittle > (b.brittle || 0)) { b.brittle = a.brittle; b.brittleHit = a.brittleHit; }
  if (a.stink > 0) b.stink = Math.max(b.stink || 0, a.stink);
}
function applyElems(e, v, els, baseHit) {
  if (!(e.elT > match.realTime)) { e.elT = match.realTime + 0.14; const hy = e.r + 0.5;
    for (let q = 0; q < els.length; q++) { const el = els[q]; if (q && el === els[0]) break;
      if (el === 'fire') { spark(e.x, hy, e.z, 0xff6a2a, 6, 2.8, 0.55, 0.5, -6); spark(e.x, hy, e.z, 0xffd23f, 4, 1.8, 0.38, 0.4, -7); }
      else if (el === 'ice') { burst(e.x, hy, e.z, 0xe4f6ff, 6, 5.5, 0.2, 0.45, 11); spark(e.x, hy, e.z, 0x9fdcff, 3, 3, 0.4, 0.35, 2); ringFx(e.x, e.z, e.r + 0.7, 0xbfe9ff, 0.24, 0.8); }
      else if (el === 'acid') { burst(e.x, hy, e.z, 0x8fd83a, 6, 4, 0.26, 0.55, 13); spark(e.x, hy, e.z, 0xc8f04a, 3, 2.5, 0.36, 0.4, 6); }
      else { crackle(e.x, hy, e.z, e.r + 0.7); spark(e.x, hy, e.z, 0x7fc4ff, 6, 5, 0.32, 0.25, 0); ringFx(e.x, e.z, e.r + 0.6, 0x4aa8ff, 0.18, 0.8); e.shock = Math.max(e.shock || 0, 0.8); } } }
  const F = els.includes('fire'), I = els.includes('ice'), AC = els.includes('acid'), E = els.includes('elec'), dbl = els.length === 2 && els[0] === els[1], RAW = { noElem: true, noCrit: true, raw: true };
  if (F) {
    const elite = e.type === 'boss' || e.type === 'hourglass';
    if (dbl) addBurn(e, v * (elite ? 1 : 0.8), baseHit * 0.1);
    else if (AC) addBurn(e, v * (elite ? 0.6 : 0.5), 0, baseHit * 0.25);
    else if (E) addBurn(e, v * 0.4);
    else if (I) addBurn(e, v * 0.3);
    else applyBurn(e, v);
  }
  if (I) {
    const freeze = dbl && e.type !== 'boss' && Math.random() < 0.15 ? 1.2 : 0;
    markIce(e, freeze);
    if (dbl) {
      e.fbDps = Math.max(e.fb > 0 ? e.fbDps : 0, v * 0.3);
      e.fb = 1;
    }
  }
  if (AC) markAcid(e, dbl ? 1 : 0);
  if (I && AC) { e.brittle = 3; e.brittleHit = baseHit; }
  if (F && I && Math.random() < 0.2) {
    ringFx(e.x, e.z, 1.9, 0xffffff, 0.3, 0.7);
    burst(e.x, 0.6, e.z, 0xffffff, 14, 4, 0.5, 0.6, -1);
    query(e.x, e.z, 1.9, (o) => { if (o !== e) hitEnemy(o, v * 0.375, 0, 0, '', RAW); });
  }
  if (E && Math.random() < (dbl ? 0.5 : 0.35)) {
    let cur = e; const seen = new Set([e]), path = [{ x: e.x, y: 0.7, z: e.z }], jumps = dbl ? 4 : F ? 3 : 2;
    const jumpDamage = AC ? baseHit * 0.85 : v * (I ? 0.6 : dbl || F ? 0.5 : 0.4);
    for (let j = 0; j < jumps; j++) {
      const n = nearest(cur.x, cur.z, 4.5, seen);
      if (!n) break;
      seen.add(n); path.push({ x: n.x, y: 0.7, z: n.z });
      if (F) addBurn(n, v * 0.1);
      if (I) markIce(n, n.type === 'boss' ? 0 : 0.6);
      if (AC) markAcid(n);
      carry(cur, n);
      n.shock = 0.9; spark(n.x, 0.9, n.z, 0xbfe4ff, 8, 5, 0.34, 0.3); ringFx(n.x, n.z, 0.9, 0x7fc4ff, 0.2, 0.8);
      hitEnemy(n, jumpDamage, 0, 0, '', RAW);
      cur = n;
    }
    if (path.length > 1) { const zc = F ? 0xffb04a : I ? 0x9fe0ff : AC ? 0xb8f04a : 0x4aa8ff; zap(path, zc, 0.4, 0.28, 6); zap(path, 0xffffff, 0.25, 0.12, 3); spark(e.x, 0.9, e.z, zc, 8, 5, 0.34, 0.3); }
  }
}
function boom(x, z, rad, dmg, tag, color, knockback = false, edgeDamage = 1) {
  ringFx(x, z, rad, color, 0.25); spark(x, 0.6, z, color, 16, rad * 3, 0.4, 0.35, 2);
  query(x, z, rad, (o, dx, dz) => { const distance = Math.hypot(dx, dz), L = distance || 1;
    const scale = 1 - (1 - edgeDamage) * clamp(distance / rad, 0, 1);
    hitEnemy(o, dmg * scale, dx / L * 5, dz / L * 5, tag, { noCrit: true, noChain: true, knockback }); });
}
// 受伤：先判闪避（最高 80%），再看护盾，再按护甲减伤

function hurtPlayer(v, source) {
  if (source === 'boss' && world.boss?.kind) source = world.boss.kind;
  if (player.ghost || (match.network && match.network.on && match.phase !== 'play')) return false;
  if (Math.random() < Math.min(0.8, player.st.dodge)) {
    dmgNum(player.x, player.z, '闪避', 'tag', 2.2);
    if (A('mirror')) restoreHealth(player, Math.min(v, player.maxHp * 0.15));
    return false;
  }
  if (player.shield) { player.shield = false; shieldT = 10; dmgNum(player.x, player.z, '挡住', 'tag', 2.2); ringFx(player.x, player.z, 1.6, 0x9fe0ff, 0.3); return false; }
  v = Math.max(0, v - Math.max(0, player.st.armor));
  if (v === 0) {
    dmgNum(player.x, player.z, '挡住', 'tag', 2.2);
    return false;
  }
  if (match.run.hit < 0) match.run.hit = match.elapsed;
  const big = Math.min(1, v / (player.maxHp * 0.08));
  const wasStanding = player.hp > 0;
  match.run.taken += Math.min(v, Math.max(0, player.hp));
  player.hp -= v;
  if (A('errbook')) player.errN = Math.min(40, (player.errN || 0) + 1);
  if (wasStanding && player.hp <= 0 && A('retake') && !player.retakeUsed) {
    player.retakeUsed = true; player.hp = player.maxHp * 0.4; player.iframe = 1.5;
    banner('补考机会', '站起来了，只有这一次', illustration('arts', 'retake')); ripple(player.x, player.z, 1.6); ringFx(player.x, player.z, 7, 0x9fe0ff, 0.5);
    const cw = CW; CW = null; query(player.x, player.z, 7, (o, dx, dz) => { const L = Math.hypot(dx, dz) || 1; hitEnemy(o, 20, dx / L * 16, dz / L * 16, '', { noCrit: true, knockback: true }); }); CW = cw;
  }
  if (wasStanding && player.hp <= 0) match.defeatSource = source || null;
  player.hit = 1; player.warn = 1; player.hurtAt = match.realTime; if (big > 0.5) hitStop(0.04 + big * 0.07, 0.25); kickCam(rnd(-1, 1), rnd(-1, 1), 0.15 + big * 0.25); if (match.phase === 'play') gameAudio.play('hurt'); bump($('pcard'), 'hurt'); $('hurtFx').style.setProperty('--k', (0.5 + big * 0.5).toFixed(2)); bump($('hurtFx'), 'hit'); feedback.hurt = Math.min(1, feedback.hurt + 0.55 + big * 0.4); feedback.chroma = Math.max(feedback.chroma, 0.35 + big * 0.4); feedback.shake = Math.max(feedback.shake, 0.14 + big * 0.22);
  dmgNum(player.x, player.z, v, 'hurt', 3.4, player); spark(player.x, 1, player.z, 0xff4a58, 10 + Math.round(big * 14), 6, 0.35, 0.4); ringFx(player.x, player.z, 1.3 + big, 0xff4a58, 0.25);
  if (A('thorn')) { const cw = CW; CW = null; ringFx(player.x, player.z, 3, 0x6fd04a, 0.3); query(player.x, player.z, 3, (o, dx, dz) => { const L = Math.hypot(dx, dz) || 1; hitEnemy(o, v * 3, dx / L * 8, dz / L * 8, '', { noCrit: true, knockback: true }); }); CW = cw; }
  return true;
}
// 自爆闹钟：个头大、单个出现。靠近后鼓起来闪红 1.5 秒再炸，会炸到周围的怪，别的自爆闹钟被波及会连锁

function explodeAt(x, z) {
  if (Math.hypot(x - player.x, z - player.z) < 18) sfx('boom');
  ringFx(x, z, BLAST_R, 0xff6a2a, 0.4); ringFx(x, z, BLAST_R * 0.55, 0xfff1a8, 0.28);
  spark(x, 0.8, z, 0xff8a3a, 70, 11, 0.5, 0.7); spark(x, 0.8, z, 0xfff1a8, 26, 7, 0.4, 0.45); burst(x, 0.5, z, 0x5a4a44, 26, 7, 0.45, 0.8, 6);
  ripple(x, z, 1.5); feedback.shake = Math.max(feedback.shake, 0.45); feedback.chroma = Math.max(feedback.chroma, 0.5); blot(x, z, 1.8, 'rgba(60,40,30,.28)', 5, 1.2);
  if (Math.hypot(player.x - x, player.z - z) < BLAST_R) hurtPlayer(34 * tDmg() * DF().dmg, 'bomber');
  query(x, z, BLAST_R, (o, dx, dz) => {
    if (o.dead) return;
    if (o.type === 'bomber') { if (!(o.fuse > 0) || o.fuse > 0.35) { o.fuse = 0.35; o.fuseMax = 0.35; } return; }
    const L = Math.hypot(dx, dz) || 1, el = o.type === 'boss' || o.type === 'hourglass';
    hitEnemy(o, el ? 150 * tDmg() : Math.max(60, o.maxHp * 0.7), dx / L * 12, dz / L * 12, '', { noCrit: true, noElem: true, raw: true, knockback: true });
  });
}
const RIMC = { sleepy: 0xc9b8ff, cross: 0xff4d5e, bat: 0x6a4cff, clock: 0xffc83d, ink: 0x5b6cf0, inkmini: 0x5b6cf0, ghost: 0xf7f4ea, phone: 0x5fd3ff, snail: 0x9fd38a, hourglass: 0xf2c46d, bomber: 0xff6a2a, boss: 0x8b1e3f, dean: 0x5a78c8, coach: 0xff6a4a, kraken: 0x5b6cf0, chalk: 0xfafafa, mole: 0x9a8272 };
let bouncing = false, bellT = 30, warmT = 0;
function bounceBall(from) {
  bouncing = true;
  const path = [{ x: from.x, y: 0.7, z: from.z }], hit = new Set([from]); let cur = from;
  const dmg = (12 + player.lvl * 3) * dmgMul('');
  for (let n = 0; n < 4; n++) {
    let best = null, bd = 100;
    for (const o of world.enemies) { if (o.dead || o.inv || hit.has(o)) continue; const q = (o.x - cur.x) ** 2 + (o.z - cur.z) ** 2; if (q < bd) { bd = q; best = o; } }
    if (!best) break;
    hit.add(best); path.push({ x: best.x, y: 0.7, z: best.z }); cur = best;
    spark(best.x, 0.7, best.z, 0x3fe08a, 8, 5, 0.3, 0.4); hitEnemy(best, dmg, 0, 0, '', { noCrit: true });
  }
  if (path.length > 1) zap(path, 0x3fe08a, 0.3, 0.05, 4);
  bouncing = false;
}
function killEnemy(e, tag) {
  e.dead = true; if (match.network && match.network.on && match.network.host) match.network.K.push(e.id);
  if (e.type === 'bossMissile') {
    bossBlastFx(e.x, e.z, 1.2, BOSS_MISSILE_BLAST.color);
    return;
  }
  player.kills++;
  if (R('flower') && Math.random() < 0.03 * R('flower') && !player.ghost) restoreHealth(player, 1);
  if (A('lunch') && (player.lunchN = (player.lunchN || 0) + 1) % 60 === 0 && player.lunchN <= 1800) { player.maxHp += 2; player.hp += 2; dmgNum(player.x, player.z, '加餐 +2', 'tag', 2.4); }
  if (A('bouncy') && !bouncing && !player.ghost && Math.random() < 0.2) bounceBall(e);
  if (e.type !== 'boss' && corpses.length < 90) {
    // 被打飞：沿受击方向抛出去、翻滚、落地弹一下，最后“噗”地散成烟
    let dx = e.rdx ?? e.x - player.x, dz = e.rdz ?? e.z - player.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const heavy = e.giant || e.type === 'hourglass' || e.type === 'snail' ? 0.45 : 1, sp = rnd(6, 9) * heavy;
    corpses.push({ type: e.type, x: e.x, z: e.z, y: e.fly ? 1 : 0, vx: dx * sp, vz: dz * sp, vy: rnd(5, 7) * heavy, yaw: Math.atan2(player.x - e.x, player.z - e.z), spin: rnd(9, 14) * (Math.random() < 0.5 ? -1 : 1) * heavy, roll: rnd(-3, 3), size: e.size, seed: e.seed, t: 0, c: RIMC[e.type] ?? 0xffffff, fly: !!e.fly });
  }
  if (match.phase === 'play') gameAudio.play(e.type === 'boss' ? 'bossDown' : e.giant || e.type === 'hourglass' ? 'bigKill' : 'kill');
  if (e.giant || e.type === 'hourglass' || e.type === 'snail' || e.type === 'phone') { hitStop(0.08, 0.3); feedback.camPunch = Math.max(feedback.camPunch, 1); kickCam(e.x - player.x, e.z - player.z, 0.25); }
  const big = e.type === 'boss' ? 260 : e.type === 'hourglass' ? 70 : 14;
  burst(e.x, 0.6, e.z, RIMC[e.type], big, e.r * 6 + 3, e.r * 0.4 + 0.25, 0.8);
  spark(e.x, 0.6, e.z, 0xffd9a0, 5, 4, 0.3, 0.3);
  const gid = match.network && match.network.on ? 'k' + (e.nid ?? e.id) : undefined;
  if (gid && match.network.gotG.has(gid)) {}
  else if (world.gems.length < 580) world.gems.push({ x: e.x, z: e.z, v: e.xp * (match.network && match.network.on && match.network.n > 1 ? 0.75 : 1), sz: gemSize(e.xp), pull: false, s: 0, ph: Math.random() * 6, gid }); else { const g = world.gems[(Math.random() * world.gems.length) | 0]; g.v += e.xp; g.sz = Math.max(g.sz, gemSize(g.v)); }
  if (e.type === 'ink') { blot(e.x, e.z, 0.9, 'rgba(70,84,220,.5)', 5, 0.9); for (const s of [-1, 1]) { const m = spawn('inkmini', e.x + s * 0.4, e.z); if (m) { m.spawn = 0; m.kx = s * 6; m.kz = rnd(-3, 3); } } }
  else if (e.type === 'snail') blot(e.x, e.z, 1.2, 'rgba(90,140,80,.6)', 4, 1);
  else if (e.type === 'bomber') blasts.push({ x: e.x, z: e.z, t: e.fuse === -1 ? 0 : 0.2 });
  else blot(e.x, e.z, e.r * 0.8, 'rgba(120,80,50,.1)', 2, 0.4);
  // 元素的死亡效果
  hitStar(e.x, e.z, 0xffffff, 1.5 * Math.min(2.2, 0.8 + e.r * 0.6), e.r + 0.4);
  if (e.frz > 0 || e.chill > 0 || e.fb > 0) { burst(e.x, e.r + 0.3, e.z, 0xe4f6ff, 12, 7, 0.26, 0.6, 12); ringFx(e.x, e.z, e.r + 1.2, 0xbfe9ff, 0.3, 0.8); }
  if (burning(e)) { spark(e.x, e.r + 0.3, e.z, 0xff6a2a, 10, 3, 0.6, 0.6, -6); burst(e.x, e.r + 0.6, e.z, 0x4a4040, 5, 1.5, 0.5, 0.7, -3); }
  if (e.acid > 0) { burst(e.x, e.r + 0.3, e.z, 0x8fd83a, 10, 5, 0.3, 0.6, 13); blot(e.x, e.z, e.r + 0.3, 'rgba(120,190,40,.4)', 4, 0.8); }
  if (e.shock > 0) crackle(e.x, e.r + 0.3, e.z, e.r + 0.8);
  const RAWK = { noElem: true, noCrit: true, raw: true };
  let blastDamage = 0, spreadDamage = 0;
  for (const layer of e.burnLayers ?? []) {
    blastDamage = Math.max(blastDamage, layer.blast);
    spreadDamage = Math.max(spreadDamage, layer.spread);
  }
  if (blastDamage > 0) {
    ringFx(e.x, e.z, 1.9, 0xffb04a, 0.3);
    spark(e.x, 0.6, e.z, 0xffb04a, 16, 5, 0.35, 0.4, 0);
    query(e.x, e.z, 1.9, (o) => hitEnemy(o, blastDamage, 0, 0, '', RAWK));
  }
  if (spreadDamage > 0) {
    ringFx(e.x, e.z, 2.5, 0xb8f04a, 0.3);
    query(e.x, e.z, 2.5, (o) => setBurn(o, spreadDamage / BURN_DURATION));
  }
  if (e.strongAcid > 0) {
    ringFx(e.x, e.z, 2.5, 0x8ac83d, 0.3);
    burst(e.x, 0.6, e.z, 0x8ac83d, 18, 5, 0.35, 0.5, -1);
    query(e.x, e.z, 2.5, (o) => markAcid(o, o.strongAcid > 0 ? 0 : 1));
  }
  if (e.brittle > 0 && e.brittleHit > 0) {
    const damage = Math.min(e.maxHp * 0.3, e.brittleHit * 0.2);
    ringFx(e.x, e.z, 1.7, 0x9fe0ff, 0.25);
    spark(e.x, 0.6, e.z, 0x9fe0ff, 12, 7, 0.35, 0.35, 0);
    query(e.x, e.z, 1.7, (o) => hitEnemy(o, damage, 0, 0, '', RAWK));
  }
  // 知识吸取：把全场经验吸过来
  if ((Math.random() < 0.012 || e.type === 'hourglass') && drops.length < 3) drops.push({ x: e.x, z: e.z });
  if (e.type !== 'boss' && e.type !== 'hourglass' && !(match.network && match.network.on) && Math.random() < (e.giant ? 0.06 : 0.005) && gifts.length < 3) { const id = rollRelic([78, 20, 2]); if (id) gifts.push({ x: e.x, z: e.z, id, t: 0 }); }
  if (tag === 'summon' && player.evo.minion && minions.length < 30) addMinion(3, e.x, e.z);
  if (world.task && world.task.type === 'kill' && Math.hypot(e.x - world.task.x, e.z - world.task.z) < world.task.rad) { world.task.prog++; spark(e.x, 0.8, e.z, 0xff5a5a, 6, 3, 0.3, 0.4); }
  if (e.type === 'snail' || e.type === 'phone' || e.type === 'hourglass') { ripple(e.x, e.z, 0.6); feedback.shake = Math.max(feedback.shake, 0.12); }
  if (e.type === 'hourglass') match.run.hg++;
  // 联机：宝箱只由房主生成（大家共用），多人时掉率低一些
  if (e.type === 'hourglass' && !netGuest() && Math.random() < (match.network && match.network.on && match.network.n > 1 ? 0.22 : 0.4)) world.chests.push({ x: e.x, z: e.z });
  if (e.type === 'boss') {
    world.boss = null; bossHazards.clear(); tele.visible = false;
    queuedEnemySpawns.length = 0;
    if (!netGuest()) for (const missile of world.enemies) if (missile.type === 'bossMissile') missile.dead = true;
    $('bossBar').hidden = true; $('hud').classList.remove('boss'); ripple(e.x, e.z, 1.6); feedback.shake = 0.8; feedback.chroma = 1; bossCount++;
    if (rosterMatchMode) return;
    if (match.mode === 'std') { timeScale = 0.25; setTimeout(() => { timeScale = 1; showWin(); }, 1400); }
    else {
      banner(`${BOSSES[e.kind || 'boss'].name}倒下了`, '下一个 Boss 会更强');
      if (!netGuest()) {
        endlessWaveStartedAt = match.elapsed;
        match.nextBoss = match.elapsed + BOSS_T;
        nextBats = match.elapsed + 25;
        nextElite = match.elapsed + DF().elite * 1.8;
        world.portalTime = 0;
        ev['m' + Math.floor(match.elapsed / EVT)] = true;
        world.chests.push({ x: e.x, z: e.z });
      }
    }
  }
}
// 经验球分三档：小怪掉小的，中等怪掉中的，大怪和精英掉大的
const gemSize = (v) => (v >= 10 ? 2 : v >= 3 ? 1 : 0);

const SPECIAL_ENEMY_LIMITS = { chalk: 3, ghost: 3, mole: 2 };
const specialEnemyLimitReached = (type) => SPECIAL_ENEMY_LIMITS[type] &&
  world.enemies.filter((e) => e.type === type && !e.dead).length >= SPECIAL_ENEMY_LIMITS[type];
const GIANT_OK = ['sleepy', 'cross', 'ink', 'snail', 'clock'], GIANT_T = 420;
function spawn(type, x, z, forceGiant = false) {
  const bossUnit = type === 'boss' || type === 'bossMissile';
  if (world.enemies.length >= (bossUnit ? 472 : 460)) return null;
  if (match.network && match.network.on && !match.network.host && !match.network.mirroring) return null;
  const active = match.phase === 'play' || match.phase === 'paused';
  if (active && !match.network?.mirroring && specialEnemyLimitReached(type)) return null;
  const budget = active && !bossUnit && !match.network?.mirroring ? enemySpawnBudget() : null;
  const t = ET[type];
  const baseHp = t.hp * (active ? enemyHpScale() : DF().hp * netHp());
  // 巨型怪用实际血量记账。随机巨型刷不下时，仍可刷出普通形态。
  let giant = !!budget && GIANT_OK.includes(type) && (forceGiant ||
    (match.elapsed >= GIANT_T && Math.random() < 0.08 && world.enemies.filter((q) => q.giant && !q.dead).length < 7));
  const remaining = budget ? budget.limit - budget.used : Infinity;
  if (giant && !forceGiant && baseHp * 9 > remaining) giant = false;
  const hp = baseHp * (giant ? 9 : 1);
  if (hp > remaining) return null;
  if (budget) budget.used += hp;
  if (match.phase === 'play' && type !== 'bossMissile' && !meta.seen.includes(type)) meta.seen.push(type);
  const e = { id: eid++, type, x, z, r: t.r, size: t.size, hp, maxHp: hp, dps: t.dps * DF().dmg * tDmg(), xp: t.xp, fly: t.fly, hit: 0, seed: Math.random(), slow: 0, kx: 0, kz: 0, cdA: rnd(1, 3), ringing: 0, dash: 0, dx: 0, dz: 0, ph: Math.random() * 6, moving: 1, spawn: 1, dead: false, sleep: 0, burn: 0, burnDps: 0, burnTick: 0, burnDamage: 0, stink: 0, fuse: 0, acid: 0, frz: 0, fb: 0, brittle: 0, warn: 0 };
  if (type === 'mole') { e.ms = 'walk'; e.mcd = rnd(0.8, 2); }
  if (giant) { e.giant = 1; e.size *= 2.4; e.r *= 2.4; e.dps *= 1.6; e.xp *= 6; }
  if (type === 'boss') { sfx('bossArrive'); e.hp = e.maxHp = DF().boss * (1 + bossCount * 0.7) * netHp(); e.kind = nextBossKind(); e.atk = 0; e.enraged = false; world.boss = e; if (match.phase === 'play' && !meta.seen.includes(e.kind)) meta.seen.push(e.kind); }
  if (type === 'bossMissile') { e.hp = e.maxHp = t.hp * DF().hp; e.spawn = 0; e.life = 6; }
  world.enemies.push(e); return e;
}
function spawnNear(type, minR = 10, maxR = 17, forceGiant = false) {
  const origin = netTarget();
  if (!origin) return null;
  for (let k = 0; k < 8; k++) {
    const a = Math.random() * TAU, Rr = rnd(minR, maxR), x = origin.x + Math.cos(a) * Rr, z = origin.z + Math.sin(a) * Rr;
    if (Math.abs(x) > HX - 0.5 || Math.abs(z) > HZ - 0.5 || inWall(x, z, 1)) continue;
    const e = spawn(type, x, z, forceGiant); if (e && !e.fly) blot(x, z, e.r * 0.9, 'rgba(120,80,50,.12)'); return e;
  }
  return null;
}

/* ================= 武器 ================= */
function spinAngularSpeed(s, evo) {
  return s.spin * (evo ? 1.3 : 1) * (SPX('spin', 'fast') ? 1.4 : 1);
}
function spinPos(i, n, s, rr, evo) {
  const X = player.sp.spin || {}, a = match.realTime * spinAngularSpeed(s, evo) + i / n * TAU, ph = match.realTime % 4;
  const r = rr * (X.outer && i % 2 ? 1.6 : 1) * (X.fling && ph < 0.7 ? 1 + 0.9 * Math.sin(ph / 0.7 * PI) : 1);
  return [player.x + Math.cos(a) * r, player.z + Math.sin(a) * r, a];
}
const hand = () => {
  const scale = campusStudentDrawScale(player.x, player.z);
  const offset = 0.35 * scale;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  return { x: player.x + (sin + cos) * offset, y: 0.85 * scale, z: player.z + (cos - sin) * offset };
};
function shoot(rig, x, y, z, yaw, sp, life, dmg, tag, o = {}) {
  const ec_ = ecRand(CW); if (ec_ != null) o = { el: ec_, tint: new THREE.Color(ec_), elc: ELT[ec_] || (ELT[ec_] = new THREE.Color(ec_)), ...o };
  const xs = player.sp[CW]; if (xs) { o = { ...o }; if (xs.pierce) o.pierce = (o.pierce || 0) + (CW === 'shotgun' ? 1 : 2); if (xs.split) o.split = true; if (xs.bounce) o.bounce = Math.max(o.bounce || 0, 2); }
  shots.push(Object.assign({ rig, x, y, z, vx: Math.sin(yaw) * sp, vz: Math.cos(yaw) * sp, life, dmg, tag, pierce: 0, hit: new Set(), r: 0.25, spin: 0, split: false, bounce: 0, boom: false, w: CW }, o));
}
const sweepFx = { t: 0, r: 2 };

let sweepAgain = 0, mopTrail = 0, stapleN = 0, sockPulse = 3;
const WPC = { sweep: [0xffe07a, 0xfff3b8], spin: [0xffd84d, 0xffb04a], mop: [0xbfe6ff, 0xffffff], pencil: [0xffc83d, 0x8fc4ff], plane: [0xbfe0ff, 0xffffff], slipper: [0xff9a7a, 0xffd0b8], stapler: [0xdfe6ef, 0xffe9a0], shotgun: [0xff8fb1, 0x8fd3ff],
  bolt: [0x4aa8ff, 0xbfe4ff], coffee: [0xf2e0c0, 0xb07a3a], sock: [0x9ad04a, 0xd0ec7a], rollcall: [0xffd84d, 0xff8a6b], minion: [0xffe14d, 0xff9ac1], lamp: [0xfff1a8, 0xffd23f], duck: [0xffd23f, 0xff6fa8] };
const pc = (id) => ecRand(id) ?? (WPC[id] ? WPC[id][(Math.random() * 2) | 0] : 0xffffff);
// 技能粒子：平时是技能自己的颜色，带元素后是元素的颜色（火往上飘，酸往下滴）
function puff(id, x, y, z, n = 1, spd = 0.6, size = 0.34, life = 0.4) { for (let k = 0; k < n; k++) { const c = pc(id); spark(x, y, z, c, 1, spd, size, life, c === ELC.fire ? -3 : c === ELC.acid ? 4 : 0); } }

// 范围技能的元素装饰：火是一圈火苗和焦痕，冰是冰环和冰屑，酸是地上的酸液，电是往外劈的电弧
function elemBurst(id, x, z, r) {
  for (const el of new Set(elOf(id))) {
    if (el === 'fire') { ringFx(x, z, r, 0xff6a2a, 0.4); for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; spark(x + Math.cos(a) * r * 0.9, 0.3, z + Math.sin(a) * r * 0.9, k % 2 ? 0xff7a2a : 0xffd23f, 2, 2, 0.55, 0.55, -5); } ringMark(x, z, r * 0.92, 'rgba(70,30,15,.4)', 5); }
    if (el === 'ice') { ringFx(x, z, r * 1.05, 0xbfeaff, 0.5); ringFx(x, z, r * 0.6, 0xffffff, 0.35, 0.6); for (let k = 0; k < 14; k++) { const a = k / 14 * TAU + 0.2; spark(x + Math.cos(a) * r * 0.85, 0.5, z + Math.sin(a) * r * 0.85, 0xe8f8ff, 2, 3, 0.45, 0.6, 3); } ringMark(x, z, r * 0.9, 'rgba(210,240,255,.6)', 7); }
    if (el === 'acid') { ringFx(x, z, r, 0x9be03a, 0.4); for (let k = 0; k < 8; k++) { const a = rnd(0, TAU), q = rnd(0.4, 1) * r; blot(x + Math.cos(a) * q, z + Math.sin(a) * q, rnd(0.25, 0.5), 'rgba(120,190,40,.5)'); spark(x + Math.cos(a) * q, 0.3, z + Math.sin(a) * q, 0x9be03a, 2, 2, 0.45, 0.5, 6); } }
    if (el === 'elec') for (let k = 0; k < 5; k++) { const a = rnd(0, TAU); zap([{ x, y: 0.8, z }, { x: x + Math.cos(a) * r * 0.55, y: 0.9, z: z + Math.sin(a) * r * 0.55 }, { x: x + Math.cos(a + 0.3) * r, y: 0.4, z: z + Math.sin(a + 0.3) * r }], 0x6ab8ff, 0.24, 0.3, 3); }
  }
}
const SW_ARC = 2.7;
function slash(range, dmg, full, yaw = player.yaw) {
  const pull = full && !knockbackRank(player.sp.sweep), arc = full ? TAU : SW_ARC, st = full ? Math.random() : (yaw - HP_ - arc / 2) / TAU + 0.5, af = arc / TAU;
  player.spinT = full ? 1 : 0; if (!full) player.yaw = yaw; sweepFx.t = 1; sweepFx.r = range; sweepFx.yaw = yaw; sweepFx.arc = arc;
  slashFx(player.x, player.z, range, EC('sweep') ?? 0xffe0a0, 0.26, st, af); slashFx(player.x, player.z, range * 0.72, 0xffffff, 0.2, st, af); if (elOf('sweep').length > 1) slashFx(player.x, player.z, range * 1.12, EC('sweep', 1), 0.32, st, af);
  if (full) elemBurst('sweep', player.x, player.z, range); else elemBurst('sweep', player.x + Math.sin(yaw) * range * 0.5, player.z + Math.cos(yaw) * range * 0.5, range * 0.6);
  query(player.x, player.z, range, (o, dx, dz) => { const L = Math.hypot(dx, dz) || 1, k = full ? (pull ? -4 : 4) : 12;
    if (!full) { let da = Math.atan2(dx, dz) - yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) > arc / 2 && L > 1) return; }
    hitEnemy(o, dmg, dx / L * k, dz / L * k, 'melee', { pull }); spark(o.x, 0.7, o.z, ecRand('sweep') ?? 0xffd27a, 3, 3, 0.25, 0.2); });
  for (let k = 0; k < (full ? 26 : 14); k++) { const a = yaw - arc / 2 + arc * (k + Math.random()) / (full ? 26 : 14), rr = range * rnd(0.75, 1); puff('sweep', player.x + Math.sin(a) * rr, rnd(0.5, 0.9), player.z + Math.cos(a) * rr, 1, 2.2, 0.36, 0.45); }
  if (SPX('sweep', 'wave')) shoot('ruler', player.x + Math.sin(yaw) * 0.8, 0.8, player.z + Math.cos(yaw) * 0.8, yaw, 16, 0.6, dmg * 0.6, 'melee', { pierce: 99, r: 1.1, sc: 1.5 });
  if (SPX('sweep', 'block')) for (const b of world.enemyShots) if (Math.hypot(b.x - player.x, b.z - player.z) < range) { b.life = 0; spark(b.x, 0.8, b.z, 0xffffff, 6, 4, 0.3, 0.3); }
  if (player.duos.parry) for (let k = 0; k < 8; k++) shoot('eraser', player.x, 0.8, player.z, k / 8 * TAU + rnd(-0.1, 0.1), 15, 0.45, 8 + 3 * W('shotgun'), 'gun', { tint: new THREE.Color([0xff8fb1, 0x8fd3ff, 0xffffff][k % 3]), spin: 9 });
  feedback.shake = Math.max(feedback.shake, 0.1); ripple(player.x, player.z, 0.35);
}
// 拖把的水渍：留在地上，踩进去的怪减速并持续掉血
const WET_TICK_INTERVAL = 0.4, MOP_EVO_DMG = 2.5;
let nextWetTickAt = 0;
function addWet(x, z, s, evo) {
  const X = player.sp.mop || {}, life = 4 + R('bucket') + (X.deep ? 3 : 0);
  if (world.wet.length >= 64) world.wet.shift();
  world.wet.push({ x, z, life, max: life, dmg: s.dmg * 0.12 * (evo ? MOP_EVO_DMG : 1), r: (evo ? 1.7 : 1.2) * (X.deep ? 1.35 : 1), rot: rnd(0, TAU) });
}
// 拖把：朝最近的怪拖一下 110°，留下水渍；身边没有怪时朝前拖
function mopSwipe(s, evo) {
  const range = s.range * area('melee') * (evo ? 1.3 : 1), dmg = s.dmg * (evo ? MOP_EVO_DMG : 1);
  const target = nearest(player.x, player.z, range + 1);
  const yaw = target ? Math.atan2(target.x - player.x, target.z - player.z) : player.yaw;
  query(player.x, player.z, range, (o, dx, dz) => {
    const L = Math.hypot(dx, dz) || 1; let da = Math.atan2(dx, dz) - yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > 0.96) return; hitEnemy(o, dmg, Math.sin(yaw) * 9, Math.cos(yaw) * 9, 'melee'); o.slow = 1.5;
  });
  for (let k = -2; k <= 2; k++) {
    const a = yaw + k * 0.4, r = range * 0.65, x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
    addWet(x, z, s, evo);
    spark(x, 0.4, z, ecRand('mop') ?? 0xbfe6ff, 5, 4, 0.3, 0.35, 6);
  }
  slashFx(player.x, player.z, range, EC('mop') ?? 0x9fdcff, 0.3, (yaw - HP_ - 0.96) / TAU + 0.5, 1.92 / TAU);
  elemBurst('mop', player.x + Math.sin(yaw) * range * 0.6, player.z + Math.cos(yaw) * range * 0.6, range * 0.7);
  if (world.task && world.task.type === 'mop') for (const d of world.task.dirt) if (d.on && Math.hypot(d.x - player.x, d.z - player.z) < range) cleanDirt(d);
  player.spinT = 0.35; feedback.shake = Math.max(feedback.shake, 0.06);
}

// 连着捡经验时音调一路往上爬，停一下就从头开始
const GEM_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
let gemStreak = 0, gemAt = -9;
function gemSound(value) {
  gemStreak = match.realTime - gemAt > 0.7 ? 0 : gemStreak + 0.34; gemAt = match.realTime;
  sfx('gem', 2 ** ((GEM_SCALE[Math.min(GEM_SCALE.length - 1, Math.floor(gemStreak))] - (value > 5 ? 5 : 0)) / 12));
}
function fire(dt) {
  const h = hand(), extraRanged = R('scratch'), rangedPierce = R('sharpener');
  for (const id in player.weapons) {
    CW = id; const s = ws(id), tag = WEAPONS[id].tag, evo = player.evo[id];
    if (id === 'spin') { if (nearest(player.x, player.z, s.rad + 1.2)) sfx('spin'); continue; }
    if (id === 'sock') { sockTick(dt, s, evo); continue; }
    if (id === 'mop' && SPX('mop', 'trail') && player.moving > 0.3) { mopTrail -= dt; if (mopTrail <= 0) { mopTrail = 0.3; addWet(player.x, player.z, s, evo); } }
    cds[id] = (cds[id] ?? 0.3) - dt; if (cds[id] > 0) continue;
    cds[id] = (evo && id === 'sweep' ? 0.3 : evo && id === 'coffee' ? s.cd * 0.5 : s.cd) * cdMul(tag); if (A('copier') && Math.random() < 0.2) cds[id] = Math.min(cds[id], 0.12); if (SPX(id, 'twice') && Math.random() < 0.45) cds[id] = Math.min(cds[id], 0.15); if (id === 'pencil' && player.alt.pencil) cds[id] *= 0.5;
    { const c = EC(id) ?? WPC[id]?.[0] ?? 0xffffff; hitStar(player.x + Math.sin(player.yaw) * 0.6, player.z + Math.cos(player.yaw) * 0.6, c, 0.9, 1.1); spark(player.x, 1.1, player.z, c, 4, 3, 0.3, 0.3, 0);
      // 出手动作：蓄力 → 挥出 → 收招，并转向目标；连发时不打断正在进行的一招
      if (match.realTime - (player.atkAt ?? -99) > 0.3) { const tg = nearest(player.x, player.z, 16); if (tg) { player.atkAt = match.realTime; player.atkFaceLeft = tg.x < player.x; } } }
    if (id === 'sweep') {
      const range = s.range * area('melee') * (evo ? 1.5 : 1);
      const tg = nearest(player.x, player.z, range + 1.5); if (!tg) { cds[id] = 0.1; sweepAgain = 0; continue; }
      sfx('sweep'); const second = sweepAgain === 1; sweepAgain = SPX('sweep', 'again') && !second ? 1 : 0;
      slash(range, s.dmg * (evo ? 0.8 : 1), !!evo, Math.atan2(tg.x - player.x, tg.z - player.z)); if (player.alt.sweep && !second) quake(Math.atan2(tg.x - player.x, tg.z - player.z), s.dmg); if (sweepAgain) cds[id] = Math.min(cds[id], 0.24);
    } else if (id === 'mop') {
      if (!nearest(player.x, player.z, s.range + 1) && !(world.task && world.task.type === 'mop')) { cds[id] = 0.1; continue; }
      sfx('mop'); mopSwipe(s, evo);
    } else if (id === 'pencil') {
      const used = new Set(), n = s.n + extraRanged;
      for (let k = 0; k < n; k++) { const e = nearest(h.x, h.z, 14, used) || nearest(h.x, h.z, 14); if (!e) { cds[id] = 0.15; break; } used.add(e); shoot('pencilP', h.x, h.y, h.z, Math.atan2(e.x - h.x, e.z - h.z), 18, 1.1, s.dmg, 'ranged', { pierce: s.pierce + rangedPierce + (player.alt.pencil ? 3 : 0) }); }
      if (used.size) sfx('pencil');
      if (used.size && match.heroId === 'scholar') {
        const target = used.values().next().value;
        player.scholarShotAt = match.realTime;
        player.scholarIdle = 0;
        player.scholarAim = Math.atan2(target.x - player.x, target.z - player.z);
      }
      if (SPX('pencil', 'back')) { const e0 = nearest(h.x, h.z, 14); if (e0) { const yb = Math.atan2(e0.x - h.x, e0.z - h.z) + PI; for (let k = 0; k < n; k++) shoot('pencilP', h.x, h.y, h.z, yb + (k - (n - 1) / 2) * 0.14, 18, 1.1, s.dmg, 'ranged', { pierce: s.pierce + rangedPierce }); } }
      if (evo) for (let k = 0; k < 10; k++) shoot('pencilP', player.x, 0.85, player.z, k / 10 * TAU + match.realTime, 16, 0.9, s.dmg * 0.7, 'ranged', { pierce: 1 + rangedPierce });
    } else if (id === 'slipper') {
      const e = nearest(h.x, h.z, 12); if (!e) { cds[id] = 0.15; continue; }
      sfx('slipper'); const n = s.n + extraRanged, yaw0 = Math.atan2(e.x - h.x, e.z - h.z);
      for (let k = 0; k < n; k++) { const yaw = yaw0 + (k - (n - 1) / 2) * 0.35; slippers.push({ x: h.x, z: h.z, vx: Math.sin(yaw) * 17, vz: Math.cos(yaw) * 17, t: 0, out: true, dmg: s.dmg, hit: new Set(), spinA: 0, evo, small: false }); }
    } else if (id === 'stapler') {
      if (player.alt.stapler) { const e = nearest(h.x, h.z, 18); if (!e) { cds[id] = 0.1; continue; } sfx('staplerHeavy'); const yaw = Math.atan2(e.x - h.x, e.z - h.z); shoot('staple', h.x, h.y, h.z, yaw, 32, 1.0, s.dmg * 2.6 * (s.n + R('dual')), 'gun', { sc: 3.2, r: 0.7, pierce: 99 }); cds[id] *= 2.4; feedback.shake = Math.max(feedback.shake, 0.18); spark(h.x + Math.sin(yaw) * 0.5, h.y, h.z + Math.cos(yaw) * 0.5, 0xffe9a0, 14, 4, 0.3, 0.2, 0); continue; }
      const e = nearest(h.x, h.z, 13);
      const n = s.n + R('dual'); if (e || evo) sfx('stapler');
      if (e) { const yaw = Math.atan2(e.x - h.x, e.z - h.z); for (let k = 0; k < n; k++) { const big = SPX('stapler', 'heavy') && ++stapleN % 8 === 0; shoot('staple', h.x, h.y, h.z, yaw + (k - (n - 1) / 2) * 0.12 + rnd(-0.06, 0.06), 24, 0.7, s.dmg * (big ? 4 : 1), 'gun', big ? { sc: 2.4, r: 0.5 } : {}); } spark(h.x + Math.sin(yaw) * 0.4, h.y, h.z + Math.cos(yaw) * 0.4, 0xffe9a0, 5, 3, 0.3, 0.14, 0); hitStar(h.x + Math.sin(yaw) * 0.7, h.z + Math.cos(yaw) * 0.7, EC('stapler') ?? 0xffe9a0, 1.2, h.y); }
      if (evo) for (let k = 0; k < 4; k++) shoot('staple', player.x, 0.85, player.z, match.realTime * 3 + k * HP_, 22, 0.8, s.dmg, 'gun');
      if (!e && !evo) cds[id] = 0.1;
    } else if (id === 'shotgun') {
      const e = nearest(h.x, h.z, 9); if (!e) { cds[id] = 0.15; continue; }
      sfx('shotgun'); const yaw = Math.atan2(e.x - h.x, e.z - h.z);
      if (player.alt.shotgun) { const m = s.n * 3; for (let k = 0; k < m; k++) shoot('eraser', h.x, h.y, h.z, yaw + k / m * TAU, rnd(13, 16), 0.5, s.dmg, 'gun', { tint: new THREE.Color([0xff8fb1, 0x8fd3ff, 0xffffff][k % 3]), spin: rnd(5, 12) }); ringFx(player.x, player.z, 3, 0xff8fb1, 0.3); continue; }
      for (let k = 0; k < s.n; k++) shoot('eraser', h.x, h.y, h.z, yaw + (k / (s.n - 1) - 0.5) * 0.9 + rnd(-0.05, 0.05), rnd(14, 18), 0.42, s.dmg, 'gun', { tint: new THREE.Color([0xff8fb1, 0x8fd3ff, 0xffffff][k % 3]), spin: rnd(5, 12), boom: !!evo });
      if (SPX('shotgun', 'back')) for (let k = 0; k < s.n; k++) shoot('eraser', h.x, h.y, h.z, yaw + PI + (k / (s.n - 1) - 0.5) * 0.9 + rnd(-0.05, 0.05), rnd(14, 18), 0.42, s.dmg, 'gun', { tint: new THREE.Color([0xff8fb1, 0x8fd3ff, 0xffffff][k % 3]), spin: rnd(5, 12), boom: !!evo });
      feedback.shake = Math.max(feedback.shake, 0.1); spark(h.x, h.y, h.z, 0xffffff, 8, 4, 0.3, 0.15, 0); { const mx = h.x + Math.sin(yaw) * 0.9, mz = h.z + Math.cos(yaw) * 0.9, c = EC('shotgun') ?? 0xffd0e0; hitStar(mx, mz, c, 2.4, h.y); hitStar(mx, mz, 0xffffff, 1.3, h.y + 0.02); ringFx(mx, mz, 1.5, c, 0.18, 0.8); for (let k = -1; k <= 1; k++) spark(h.x + Math.sin(yaw + k * 0.35) * 1.4, h.y, h.z + Math.cos(yaw + k * 0.35) * 1.4, c, 4, 4, 0.36, 0.22, 0); }
    } else if (id === 'plane') {
      sfx('plane'); const n = s.n + extraRanged + (evo ? 3 : 0);
      for (let k = 0; k < n; k++) planes.push({ x: h.x, y: 1.2, z: h.z, yaw: player.yaw + (k - (n - 1) / 2) * 0.5, sp: 9, life: (evo ? 5 : 3) * (SPX('plane', 'life') ? 1.7 : 1), dmg: s.dmg, target: null, pierce: (evo ? 4 : 0) + (SPX('plane', 'loop') ? 2 : 0), hit: new Set() });
    } else if (id === 'bolt') {
      let cur = nearest(h.x, h.z, SPX('bolt', 'far') ? 16 : 10); if (!cur) { cds[id] = 0.2; continue; }
      sfx('bolt'); if (player.alt.bolt) thunder(s); else chain({ x: h.x, y: 1.1, z: h.z }, cur, evo ? 14 + quantityRank('bolt') : s.n + R('ink'), s.dmg, evo);
    } else if (id === 'coffee') {
      const tg = nearest(player.x, player.z, 9); if (!tg) { cds[id] = 0.3; continue; }
      sfx('coffee'); cups.push({ x0: h.x, z0: h.z, x: tg.x, z: tg.z, t: 0, rad: s.rad * area('magic') * (evo ? 1.35 : 1), dmg: s.dmg, evo });
      if (player.alt.coffee) { const used = new Set([tg]); for (let k = 0; k < 2; k++) { const t2 = nearest(player.x, player.z, 11, used); if (!t2) break; used.add(t2); cups.push({ x0: h.x, z0: h.z, x: t2.x, z: t2.z, t: -0.15 * (k + 1), rad: s.rad * area('magic'), dmg: s.dmg, evo }); } }
      if (s.n > 0) {
        const used = new Set([tg]);
        for (let k = 0; k < s.n; k++) {
          const target = nearest(player.x, player.z, 11, used), angle = rnd(0, TAU);
          if (target) used.add(target);
          cups.push({ x0: h.x, z0: h.z, x: target?.x ?? tg.x + Math.cos(angle) * 3, z: target?.z ?? tg.z + Math.sin(angle) * 3, t: -0.25, rad: s.rad * area('magic') * (evo ? 1.35 : 1), dmg: s.dmg, evo });
        }
      }
    } else if (id === 'rollcall') {
      const n = evo ? 5 + quantityRank(id) : s.n; if (rollCall(n, s.dmg, evo)) sfx('rollcall'); else cds[id] = 0.3;
    } else if (id === 'minion') {
      const n = Math.min(30 - minions.length, (s.n + R('poster')) * (evo ? 2 : 1));
      for (let k = 0; k < n; k++) addMinion(s.dur);
      if (n > 0) { sfx('minion'); ripple(player.x, player.z, 0.5); }
    } else if (id === 'lamp') {
      const n = Math.min(8 - lamps.length, s.n + R('poster')); if (n > 0) sfx('lamp');
      for (let k = 0; k < n; k++) { const a = rnd(0, TAU); const L = { x: clamp(player.x + Math.cos(a) * 2, -HX + 0.6, HX - 0.6), z: clamp(player.z + Math.sin(a) * 2, -HZ + 0.6, HZ - 0.6), life: s.dur, cd: 0.5, aim: 0, seed: Math.random(), drop: 1, planeCd: 1 }; lamps.push(L); ringFx(L.x, L.z, 1.4, EC('lamp') ?? 0xfff6c8, 0.3); hitStar(L.x, L.z, EC('lamp') ?? 0xfff6c8, 2, 0.8); dust(L.x, L.z, 14); ripple(L.x, L.z, 0.4); if (SPX('lamp', 'flash')) { ringFx(L.x, L.z, 3.6, 0xffffff, 0.35); spark(L.x, 1.2, L.z, 0xfff6c8, 30, 8, 0.4, 0.4); query(L.x, L.z, 3.6, (o) => { if (o.type !== 'boss') o.frz = Math.max(o.frz || 0, 1.5); }); } }
    } else if (id === 'duck') {
      const n = Math.min(12 - ducks.length, (s.n + R('poster')) * (evo ? 3 : 1));
      for (let k = 0; k < n; k++) { const a = rnd(0, TAU), r = rnd(2, 4); ducks.push({ x: clamp(player.x + Math.cos(a) * r, -HX + 0.6, HX - 0.6), z: clamp(player.z + Math.sin(a) * r, -HZ + 0.6, HZ - 0.6), life: s.dur, max: s.dur, dmg: s.dmg, evo, ph: rnd(0, 6), seed: Math.random(), moving: 1, hit: 0, drop: 1 }); }
      if (n > 0) { sfx('duck'); dmgNum(player.x, player.z, '嘎！', 'tag', 2.4); }
    }
  }
}
function quake(yaw, dmg) {
  const hit = new Set(), sx = Math.sin(yaw), sz = Math.cos(yaw), c = pc('sweep');
  const demoRound = skillDemoRound;
  for (let k = 1; k <= 5; k++) { const x = player.x + sx * k * 1.8, z = player.z + sz * k * 1.8; if (inWall(x, z)) break;
    const drawFx = () => {
      if (isolatedDemo && demoRound !== skillDemoRound) return;
      ringFx(x, z, 1.7, 0xd89a4a, 0.3);
      spark(x, 0.3, z, c, 8, 3, 0.35, 0.4, 2);
      dust(x, z, 4);
    };
    if (rosterMatchMode) rosterSession.delayedFx.push({ at: match.realTime + k * 0.04, draw: drawFx });
    else setTimeout(drawFx, k * 40);
    query(x, z, 1.6, (o) => { if (hit.has(o)) return; hit.add(o); hitEnemy(o, dmg * 0.8, sx * 4, sz * 4, 'melee', { noChain: true }); }); }
}
function thunder(s) {
  const cand = shuffle(world.enemies.filter((e) => !e.dead && !e.inv && e.spawn <= 0 && Math.hypot(e.x - player.x, e.z - player.z) < 12)).slice(0, 6);
  for (const e of cand) { chain({ x: e.x + rnd(-1, 1), y: 9, z: e.z + rnd(-1, 1) }, e, 1 + quantityRank('bolt'), s.dmg * 1.6, false); ringFx(e.x, e.z, 2.2, EC('bolt') ?? 0x4aa8ff, 0.3); spark(e.x, 0.4, e.z, pc('bolt'), 10, 4, 0.35, 0.35, 0);
    query(e.x, e.z, 2.2, (o) => { if (o !== e) hitEnemy(o, s.dmg * 0.7, 0, 0, 'magic', { noChain: true }); }); }
  if (!cand.length) cds.bolt = 0.2;
}
function rollCall(n, dmg, evo) {
  const cand = world.enemies.filter((e) => !e.dead && !e.inv && e.spawn <= 0 && Math.hypot(e.x - player.x, e.z - player.z) < 15).sort((a, b) => b.hp - a.hp).slice(0, n);
  for (const e of cand) { books.push({ x: e.x, z: e.z, target: e, t: 0.45, dmg, evo, done: false, after: 0 }); dmgNum(e.x, e.z, '点名！', 'tag', e.r * 2 + 1.2); }
  return cand.length > 0;
}
const SOCK_ALT_RADIUS = 1.35;
const SOCK_ALT_SPEED = 0.25;
const SOCK_ALT_HEAL = 4;
const SOCK_AURA_TIMEOUT = 600;
const inSockAura = (target, aura) => (target.x - aura.x) ** 2 + (target.z - aura.z) ** 2 <= aura.radius ** 2;
function sockSupport(target, auras, dt) {
  if (target.hp < target.maxHp && auras.some((aura) => inSockAura(target, aura)))
    restoreHealth(target, SOCK_ALT_HEAL * dt);
}
const sockAuraRadius = () => ws('sock').rad * area('magic') * SOCK_ALT_RADIUS;
function remoteSockAuras() {
  if (!match.network?.on || match.phase === 'title') return [];
  const now = performance.now();
  return Object.values(match.network.peers).filter((peer) => !peer.dead && peer.radius > 0 && now - peer.sockSeen <= SOCK_AURA_TIMEOUT);
}
let sockR = 0;
function sockTick(dt, s, evo) {
  const rad = s.rad * area('magic') * (evo ? 1.6 : 1); sockR = rad;
  const doubleStink = player.alt.sock;
  if (Math.random() < dt * 16) { const a = rnd(0, TAU), r = rnd(0.3, rad); spark(player.x + Math.cos(a) * r, rnd(0.2, 0.9), player.z + Math.sin(a) * r, ecRand('sock') ?? (Math.random() < 0.5 ? 0x9ad04a : 0xd0ec7a), 1, 0.4, 0.4, 1.0, -0.6); }
  if (doubleStink) {
    query(player.x, player.z, rad * SOCK_ALT_RADIUS, (enemy) => {
      enemy.sockSlow = 1;
    });
  }
  cds.sock = (cds.sock ?? 0) - dt; if (cds.sock > 0) return; cds.sock = s.cd * cdMul('magic'); if (nearest(player.x, player.z, rad)) sfx('sock');
  const X = player.sp.sock || {};
  query(player.x, player.z, rad, (e, dx, dz) => { e.slow = X.linger ? 2 : 0.6; if (evo) e.stink = 1.0; hitEnemy(e, s.dmg * (1 + 0.1 * R('laundry')) * (X.close ? 1 + 1.5 * Math.max(0, 1 - Math.hypot(dx, dz) / rad) : 1), 0, 0, 'magic', { noCrit: true }); });
  if (X.pulse) { sockPulse -= cds.sock; if (sockPulse <= 0) { sockPulse = 3; ringFx(player.x, player.z, rad * 2, EC('sock') ?? 0xa8e04a, 0.45); burst(player.x, 0.5, player.z, EC('sock') ?? 0x9ad04a, 40, rad * 4, 0.5, 0.6, -1); query(player.x, player.z, rad * 2, (e, dx, dz) => { const L = Math.hypot(dx, dz) || 1; hitEnemy(e, s.dmg * 4, dx / L * 5, dz / L * 5, 'magic', { knockback: true }); }); } }
}
function chain(from, cur, jumps, dmg, splash) {
  const seen = new Set(), path = [from], X = player.sp.bolt || {}, first = cur; let prevC = null;
  for (let j = 0; j < jumps && cur; j++) {
    seen.add(cur); cur.shock = 0.8; if (prevC) carry(prevC, cur); prevC = cur; path.push({ x: cur.x, y: 0.7, z: cur.z }); hitEnemy(cur, dmg * (1 - j * 0.04), 0, 0, 'magic');
    if (splash) query(cur.x, cur.z, 2, (o) => { if (o !== cur) hitEnemy(o, dmg * 0.4, 0, 0, 'magic', { noCrit: true }); });
    if (X.fork && Math.random() < 0.35) { const f = nearest(cur.x, cur.z, 3.5, seen); if (f) { zap([{ x: cur.x, y: 0.7, z: cur.z }, { x: f.x, y: 0.7, z: f.z }], EC('bolt') ?? 0x4aa8ff, 0.25, 0.3, 3); hitEnemy(f, dmg * 0.6, 0, 0, 'magic'); } }
    spark(cur.x, 0.7, cur.z, EC('bolt') ?? 0x4aa8ff, 8, 4.5, 0.34, 0.3); hitStar(cur.x, cur.z, EC('bolt') ?? 0x4aa8ff, 1.7, 0.8); ringFx(cur.x, cur.z, cur.r + 0.7, EC('bolt') ?? 0x4aa8ff, 0.2, 0.85); cur = nearest(cur.x, cur.z, X.far ? 8 : 5, seen);
  }
  if (X.back && path.length > 2 && !first.dead) { path.push({ x: first.x, y: 0.7, z: first.z }); hitEnemy(first, dmg * 1.5, 0, 0, 'magic'); spark(first.x, 0.8, first.z, 0xffffff, 10, 5, 0.35, 0.3); }
  zap(path, EC('bolt') ?? 0x4aa8ff, 0.3, 0.3, 5); zap(path, elOf('bolt').length > 1 ? EC('bolt', 1) : 0xffffff, 0.18, 0.1, 2);
}
function addMinion(life, x, z) {
  const TINTS = [0xffe14d, 0xff9ac1, 0x8ee39a, 0x8fd3ff, 0xffb86b, 0xc9a7ff];
  const a = Math.random() * TAU;
  const m = { x: x ?? player.x + Math.cos(a) * 1.5, z: z ?? player.z + Math.sin(a) * 1.5, yaw: 0, ph: 0, moving: 1, seed: Math.random(), atk: 0, shootCd: rnd(0, 1), swing: 0, tint: new THREE.Color(TINTS[minions.length % 6]), temp: life, max: life };
  minions.push(m); spark(m.x, 0.5, m.z, TINTS[minions.length % 6], 14, 4, 0.35, 0.5); ringFx(m.x, m.z, 1.1, TINTS[minions.length % 6], 0.3, 0.9); hitStar(m.x, m.z, TINTS[minions.length % 6], 1.6, 0.6);
}
const SUMMON_EVO_DMG = 2.5;
function updateSummons(dt) {
  const ms = player.weapons.minion ? ws('minion') : WBASE.minion;
  const minionDmg = ms.dmg * (player.evo.minion ? SUMMON_EVO_DMG : 1);
  CW = 'minion';
  for (const m of minions) {
    if (Math.random() < dt * (EC('minion') != null ? 9 : 5)) puff('minion', m.x, 0.7, m.z, 1, 0.5, 0.3, 0.4);
    m.temp -= dt;
    const tgt = nearest(m.x, m.z, 9);
    let tx = player.x + Math.cos(m.seed * 20 + match.realTime * 0.5) * 1.8, tz = player.z + Math.sin(m.seed * 20 + match.realTime * 0.5) * 1.8;
    if (tgt && Math.hypot(tgt.x - player.x, tgt.z - player.z) < 12) { tx = tgt.x; tz = tgt.z; }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz), reach = tgt ? tgt.r + 0.45 : 0.3;
    if (d > reach) { const sp = Math.min(SPX('minion', 'fast') ? 10 : 7, d * 4); m.x += dx / d * sp * dt; m.z += dz / d * sp * dt; m.yaw = Math.atan2(dx, dz); m.ph += sp * dt * 3; m.moving = 1; } else m.moving = 0;
    m.atk -= dt; m.swing = Math.max(0, m.swing - dt * 4);
    if (tgt && d <= reach + 0.2 && m.atk <= 0) {
      m.atk = ms.atk * cdMul('summon') * (SPX('minion', 'fast') ? 0.75 : 1); m.swing = 1;
      hitEnemy(tgt, minionDmg, 0, 0, 'summon');
      spark(tgt.x, 0.6, tgt.z, 0xffe14d, 4, 3, 0.25, 0.25);
    }
    if (player.duos.binder) { m.shootCd -= dt; const e = tgt && d < 7 ? tgt : null; if (e && m.shootCd <= 0) { m.shootCd = 1; shoot('staple', m.x, 0.6, m.z, Math.atan2(e.x - m.x, e.z - m.z), 20, 0.5, 4 + 2 * W('stapler'), 'gun'); } }
    pushOutProps(m, 0.3);
  }
  minions = minions.filter((m) => { if (m.temp <= 0) { spark(m.x, 0.5, m.z, 0xffe14d, 8, 3, 0.3, 0.3); if (SPX('minion', 'burst')) boom(m.x, m.z, 1.9, minionDmg * 2.5, 'summon', EC('minion') ?? 0xffe14d, true); return false; } return true; });
  const ls = player.weapons.lamp ? ws('lamp') : WBASE.lamp;
  CW = 'lamp';
  for (const L of lamps) {
    if (Math.random() < dt * (EC('lamp') != null ? 14 : 7)) puff('lamp', L.x + rnd(-0.3, 0.3), 1.4, L.z + rnd(-0.3, 0.3), 1, 0.5, 0.32, 0.45);
    L.life -= dt; L.drop = Math.max(0, L.drop - dt * 3); L.cd -= dt; L.planeCd -= dt;
    const e = nearest(L.x, L.z, SPX('lamp', 'far') ? 16.5 : 11); if (e) L.aim = Math.atan2(e.x - L.x, e.z - L.z);
    if (e && L.cd <= 0) {
      L.cd = ls.atk * cdMul('summon'); sfx('lampShot');
      const ox = L.x + Math.sin(L.aim) * 0.35, oz = L.z + Math.cos(L.aim) * 0.35;
      if (player.evo.lamp) {
        const len = 14, ex = ox + Math.sin(L.aim) * len, ez = oz + Math.cos(L.aim) * len;
        for (const o of world.enemies) { if (o.dead) continue; const t = clamp(((o.x - ox) * (ex - ox) + (o.z - oz) * (ez - oz)) / (len * len), 0, 1); const px = ox + (ex - ox) * t, pz = oz + (ez - oz) * t; if (Math.hypot(o.x - px, o.z - pz) < o.r + 0.3) hitEnemy(o, ls.dmg * SUMMON_EVO_DMG, 0, 0, 'summon'); }
        zap([{ x: ox, y: 0.9, z: oz }, { x: ex, y: 0.5, z: ez }], EC('lamp') ?? 0xfff1a8, 0.14, 0, EC('lamp') != null ? 4 : 1);
      } else { hitEnemy(e, ls.dmg, 0, 0, 'summon'); zap([{ x: ox, y: 0.9, z: oz }, { x: e.x, y: 0.6, z: e.z }], EC('lamp') ?? 0xfff1a8, 0.12, 0, EC('lamp') != null ? 4 : 1); }
      spark(e.x, 0.6, e.z, 0xfff1a8, 5, 3, 0.3, 0.25);
    }
    if (player.duos.harbor && L.planeCd <= 0) { L.planeCd = 1.5; planes.push({ x: L.x, y: 1.2, z: L.z, yaw: L.aim, sp: 9, life: 3, dmg: 16 + 6 * W('plane'), target: null, pierce: 0, hit: new Set() }); }
  }
  lamps = lamps.filter((L) => { if (L.life <= 0) { spark(L.x, 0.5, L.z, 0x3faa6a, 14, 4, 0.3, 0.4); return false; } return true; });
  CW = 'duck';
  for (const dk of ducks) {
    dk.life -= dt; dk.ph += dt * 7; dk.drop = Math.max(0, dk.drop - dt * 3);
    if (Math.random() < dt * 0.9) dmgNum(dk.x, dk.z, '嘎', 'tag', 1.3); if (Math.random() < dt * 8) puff('duck', dk.x + rnd(-0.4, 0.4), 0.9, dk.z + rnd(-0.4, 0.4), 1, 0.8, 0.3, 0.5);
    if (dk.life <= 0) {
      const rad = (dk.evo ? 5 : 2.6) * (SPX('duck', 'big') ? 1.3 : 1); sfx('duckPop'); ringFx(dk.x, dk.z, rad, EC('duck') ?? 0xffd23f, 0.35); elemBurst('duck', dk.x, dk.z, rad); ripple(dk.x, dk.z, 0.9);
      for (const c of [0xff6fa8, 0x8fd3ff, 0xffd23f, 0x8ee39a]) spark(dk.x, 0.8, dk.z, ecRand('duck') ?? c, 10, 7, 0.35, 0.7, 5);
      query(dk.x, dk.z, rad, (o) => hitEnemy(o, dk.dmg, 0, 0, 'summon'));
      if (player.duos.quack && player.weapons.rollcall) rollCall(1, ws('rollcall').dmg, false);
      if (SPX('duck', 'echo') && !dk.echoed) { dk.echoed = true; dk.life = 0.5; dk.dmg *= 0.5; }
    }
  }
  ducks = ducks.filter((d) => d.life > 0);
}

const portalWave = () => spawnPortalWave(spawn);

/* ================= 输入（斜 45° 视角下的方向） ================= */
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Tab' && match.phase === 'play' && ov.hidden && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    if (!e.repeat) showRunItems();
    return;
  }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (match.phase === 'play') pause(); else if (match.phase === 'paused') resume(); }
  if (match.phase === 'title' && match.titleStep === 'prep' && ov.hidden && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) pickHero(match.selectedIndex + (e.code === 'ArrowRight' ? 1 : CLS_IDS.length - 1));
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
// 切到别的窗口时收不到 keyup，先全部松开，免得回来后一直往一边跑
addEventListener('blur', () => { for (const code in keys) keys[code] = false; });
let joy = null; const joyEl = $('joy'), knob = joyEl.firstElementChild; const cv = renderer.domElement;
cv.addEventListener('pointerdown', (e) => { if (match.phase !== 'play') return; joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 }; joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px'; joyEl.hidden = false; knob.style.transform = ''; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => { if (!joy || e.pointerId !== joy.id) return; let dx = e.clientX - joy.x0, dy = e.clientY - joy.y0; const L = Math.hypot(dx, dy), M = 42; if (L > M) { dx = dx / L * M; dy = dy / L * M; } joy.dx = dx / M; joy.dy = dy / M; knob.style.transform = `translate(${dx}px, ${dy}px)`; });
const endJoy = () => { joy = null; joyEl.hidden = true; }; cv.addEventListener('pointerup', endJoy); cv.addEventListener('pointercancel', endJoy);
document.addEventListener('visibilitychange', () => { if (document.hidden && match.phase === 'play') pause(); });

/* ---------- 首页 → 准备页 → 开局 ---------- */
let selF = 0;
function clearField() {
  queuedEnemySpawns.length = 0;
  nextEnemySpawnAt = nextBatchSpawnAt = 0;
  nextWetTickAt = 0;
  bossHazards.clear(); gifts = []; world.enemies = []; shots = []; planes = []; world.gems = []; world.chests = []; world.enemyShots = []; minions = []; lamps = []; ducks = []; slippers = []; books = []; world.wet = []; blasts = []; effects.clearBolts(); corpses = []; drops = []; world.altars = []; pendingInfuse = []; pools.length = 0; cups = []; pendingUlt = []; tele.visible = false; world.task = null; world.taskHudTime = 0; world.boss = null;
}
function showTitle(step) {
  if (match.phase !== 'title') { clearField(); camPos.copy(camera.position); camTgt.copy(camLook); }
  if (typeof step === 'string') match.titleStep = step; else if (match.phase !== 'title') match.titleStep = 'prep';
  match.phase = 'title'; $('hud').hidden = true; hide(); $('stage').classList.remove('dead'); titleEl.hidden = false;
  backToTitle();
}
function backToTitle() { titleEl.hidden = false; if (match.titleStep === 'home') renderHome(); else if (match.titleStep === 'gacha') renderGacha(); else renderPrep(true); }
const {
  renderHome, showAch, skinPortrait, heroStats, itemLevelBonus, showCodex,
  gch, openGacha, renderGacha, gachaStart, gachaPull, updateGacha,
} = createGameMenu({
  progress, renderer, gameAudio, gachaPreview, practiceLink,
  getTime: () => match.realTime,
  isTitle: () => match.phase === 'title',
  setStep(step) { match.titleStep = step; },
  backToTitle, renderPrep, netLobby: () => netLobby(),
});

if (localPreview) meta.seen = [...MON_ORDER];

function difficultyOptions(level = difficultyLevel()) {
  if (!difficultyOpen(match.difficulty, level)) match.difficulty = DIFFICULTIES[level];
  return DIFFICULTIES.map((id, index) => {
    const locked = !difficultyOpen(id, level);
    const requirement = difficultyOpen(id) ? '等待队友解锁' : `通关${DIFFS[DIFFICULTIES[index - 1]]?.name ?? ''}解锁`;
    return `<button class="opt ${id === match.difficulty ? 'on' : ''} ${locked ? 'lk' : ''}" data-d="${id}" style="--c:${['#b8f0cf', '#ffe07a', '#ffb0a8'][index]}" ${locked ? 'disabled' : ''}>
      <b>${DIFFS[id].name}</b>${locked ? `<small>${requirement}</small>` : `<span class="pep">${DIFFICULTIES.map((_, dot) => `<i class="${dot <= index ? 'on' : ''}"></i>`).join('')}</span>`}
    </button>`;
  }).join('');
}

function renderPrep(fresh) {
  match.heroId = CLS_IDS[match.selectedIndex]; cls = CLASSES[match.heroId]; if (match.mode === 'endless' && !endlessOpen()) match.mode = 'std';
  const locked = !isOpen(match.heroId), t = TAGS[cls.tag], aL = locked && achFor('heroes', match.heroId), mySk = Object.keys(SKINS).filter((k) => SKINS[k].h === match.heroId), on = skinOf(match.heroId);
  const side = `
    <h3>选同学</h3>
    <div class="chips">${CLS_IDS.map((id, i) => { const c = CLASSES[id], lk = !isOpen(id); return `<button class="chip ${i === match.selectedIndex ? 'sel' : ''} ${lk ? 'locked' : ''}" data-i="${i}" aria-label="${c.name}"${unreadDot(isUnread(`heroes:${id}`))}>${lk ? ico(TAGS[c.tag].c, 'lock') : illustration('heroes', id)}${c.short || c.name}</button>`; }).join('')}</div>
    <div class="hinfo"><p>${aL ? `还没加入。达成成就「${aL.n}」（${aL.d}）后加入。` : locked ? `还没加入。用 ${PRICE.heroes} 积分兑换，现在有 ${meta.pts} 积分。每局结束都会拿到积分。` : cls.desc}</p>
      ${heroStats(cls)}</div>
    <h3>皮肤</h3>
    <div class="skins"><button class="sk ${on ? '' : 'on'}" data-sk="">${ico(t.c, cls.start)}默认</button>${mySk.map((k) => { const own = meta.skins.includes(k); return `<button class="sk ${on === k ? 'on' : ''} ${own ? '' : 'lk'}" data-sk="${k}"${own ? '' : ' disabled'}${unreadDot(isUnread(`skins:${k}`))}>${ico(own ? RC[SKINS[k].r] : '#a89a92', own ? cls.start : 'lock')}${SKINS[k].n}${own ? '' : ' · ' + skinHow(k)}</button>`; }).join('')}</div>
    <h3>模式</h3>
    <div class="opts2">${Object.keys(MODES).map((m) => { const lk = m === 'endless' && !endlessOpen(); return `<button class="opt ${m === match.mode ? 'on' : ''} ${lk ? 'lk' : ''}" data-m="${m}" ${lk ? 'disabled' : ''}><b>${MODES[m].name}</b><small>${lk ? ENDLESS_REQUIREMENT : m === 'std' ? '10:00 打倒 Boss' : saves.bestEndless ? `最好 ${fmt(saves.bestEndless)}` : '能撑多久算多久'}</small></button>`; }).join('')}</div>
    <h3>难度</h3>
    <div class="opts3">${difficultyOptions()}</div>`;
  const launch = `<button class="primary big prep-launch" id="go" ${locked && (aL || meta.pts < PRICE.heroes) ? 'disabled' : ''}>${aL ? '靠成就加入' : locked ? (meta.pts < PRICE.heroes ? `还差 ${PRICE.heroes - meta.pts} 积分` : `兑换 · ${PRICE.heroes} 积分`) : '出发！'}</button>`;
  if (fresh || titleEl.className !== 'prep') {
    titleEl.className = 'prep';
    titleEl.innerHTML = `<div class="stageUI"><button class="arrow l" id="pl" aria-label="上一位">‹</button><button class="arrow r" id="pr" aria-label="下一位">›</button><div class="actions prep-actions"><button id="pBack">返回</button><div id="launchBox">${launch}</div></div></div><div class="side frame" id="side">${side}</div>`;
    $('pl').onclick = () => pickHero(match.selectedIndex + CLS_IDS.length - 1); $('pr').onclick = () => pickHero(match.selectedIndex + 1);
    $('pBack').onclick = () => { match.titleStep = 'home'; renderHome(); };
  } else { $('launchBox').innerHTML = launch; const sc = $('side').scrollTop; $('side').innerHTML = side; $('side').scrollTop = sc; }
  titleEl.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { match.difficulty = b.dataset.d; renderPrep(); });
  titleEl.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { match.mode = b.dataset.m; renderPrep(); });
  titleEl.querySelectorAll('.chip').forEach((b) => b.onclick = () => pickHero(+b.dataset.i));
  titleEl.querySelectorAll('[data-sk]').forEach((b) => b.onclick = () => {
    meta.skinOn[match.heroId] = b.dataset.sk;
    if (!readNotice(`skins:${b.dataset.sk}`)) saveMeta();
    renderPrep();
    if (b.dataset.sk) spark(TX, 1.5, TZ - 1, 0xffd23f, 50, 6, 0.4, 0.7);
  });
  $('go').onclick = () => { if (!isOpen(match.heroId)) { if (buy('heroes', match.heroId)) { renderPrep(); spark(TX, 1.5, TZ - 1, 0xffd23f, 80, 7, 0.4, 0.8); } return; } wipe(startRun); };
}

const {
  ptags, netHp, netPost, netSend, netStats, renderCombatStats, dmgBoard, netTick, netXp, netPickups, netTaskTick,
  netChoiceDone, netMirrorStep, netDie, netGhostStep, graveFx, teamRings, drawGraves, teamEl, netTeamHud,
  drawPeers, drawPeerMarkers, netToLobby, netLeave, netLobby, renderLobby,
} = createMultiplayer({
  markAcid, markIce, killEnemy, spawn, hurtPlayer, sockAuraRadius, startRun, settle, showWin, showTitle,
  nextChoice, openChest, showArts, pickDeathTaunt, deathTauntCard, buildSummary, backToTitle, difficultyOptions, readNotice,
});

function pickHero(i) {
  match.selectedIndex = i % CLS_IDS.length;
  if (match.phase === 'title') {
    readNotice(`heroes:${CLS_IDS[match.selectedIndex]}`);
    match.titleStep = 'prep';
    renderPrep();
  }
}
function startRun() {
  if (!match.network?.on) {
    if (!difficultyOpen(match.difficulty)) match.difficulty = DIFFICULTIES[difficultyLevel()];
    if (match.mode === 'endless' && !endlessOpen()) match.mode = 'std';
  }
  match.heroId = CLS_IDS[match.selectedIndex]; cls = CLASSES[match.heroId]; if (!isOpen(match.heroId)) return;
  readNotice(`heroes:${match.heroId}`);
  clearField();
  match.defeatSource = match.deathTaunt = null;
  const st = classBaseStats(cls);
  const maxHp = cls.hp + growthBonus('maxHp');
  for (const id of Object.keys(GROWTH_STATS)) {
    if (id !== 'maxHp' && id !== 'points') st[id] += growthBonus(id);
  }
  Object.assign(player, { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, hp: maxHp, maxHp, speed: PLAYER_SPEED, magnet: 2.4, lvl: 1, xp: 0, need: 5, kills: 0, weapons: { [cls.start]: 1 }, wup: {}, elem: {}, sp: {}, arts: {}, koi: 0, shield: false, st, relics: {}, evo: {}, alt: {}, duos: {}, spinT: 0, slowT: 0, healPending: 0, lastHeal: null, iframe: 0, ghost: 0, dark: false });
  const previewRoom = saveParams.get('room');
  if (localPreview && !match.network?.on && Object.hasOwn(roomViews, previewRoom)) {
    const feet = previewRoom === 'art' ? [411, 502] : roomViews[previewRoom].feet;
    [player.x, player.z] = floorPoint(...feet);
  }
  Object.assign(player, { scholarFacingLeft: false, scholarGait: 0, scholarPhase: 0, scholarTurn: 0, scholarYaw: 0, scholarIdle: 0, scholarShotAt: -99, scholarAim: 0, atkAt: null, atkFaceLeft: null, hurtAt: null, downAt: null, riseAt: null });
  rerollCost = REROLL_BASE_COST; player.revives = DF().revive; watchT = 12; shieldT = 10; bellT = 30; warmT = 0; player.retakeUsed = false; player.errN = 0; player.lunchN = 0; player.puddleT = -9; $('rmark').hidden = true;
  clearMarks();
  endlessWaveStartedAt = waveSpawnBudget = null;
  match.elapsed = 0; settled = false; match.run = { tasks: 0, hg: 0, hit: -1, dmg: 0, taken: 0, downs: 0, rev: 0, top: 0 }; achClock = 0; nextElite = DF().elite * 1.8; nextBats = 25; nextBomb = 90; match.nextBoss = BOSS_T; bossCount = 0; bossOrder = shuffle([...BOSS_KINDS]); if (!meta.seen.includes('boss')) bossOrder = ['boss', ...bossOrder.filter((k) => k !== 'boss')]; world.boss = null; ev = {}; timeScale = 1; match.pendingLevels = 0; world.task = null; world.nextTask = 50;
  for (const k in cds) delete cds[k];
  $('bossBar').hidden = true; $('hud').classList.remove('boss'); $('hud').hidden = false; titleEl.hidden = true; titleEl.innerHTML = ''; hide(); $('stage').classList.remove('dead'); $('task').hidden = true;
  $('who').innerHTML = illustratedBadge('heroes', match.heroId, TAGS[cls.tag].c, 40); $('pname').textContent = cls.name; hud.lv = 1; hud.points = meta.pts; $('lv').textContent = 1; $('score').textContent = meta.pts;
  camLook.set(0, 0, 0);
  match.phase = 'play';
  if (!netGuest()) for (let k = 0; k < 6; k++) queuedEnemySpawns.push(() => spawnNear('sleepy', 8, 13));
  renderSlots(); renderItems(); banner('第一波', match.mode === 'std' ? '撑到 10:00，期末 Boss 会出现' : '无尽模式：撑得越久越好');
}
$('pauseBtn').onclick = () => { if (match.phase === 'play') pause(); };
function pause() {
  if (match.network && match.network.phase) return;
  if (match.network && match.network.on) { match.phase = 'paused'; show(`<h2>暂停</h2><p>联机时世界不会停。暂停期间怪打不到你，你的技能也会停下。升级、宝箱、遗物出现时会自动关掉暂停，大家一起选。</p>${statsHtml()}${buildSummary()}<div class="actions"><button class="primary" id="rs">继续</button><button id="qt">离开联机</button></div>`); $('rs').onclick = resume; $('qt').onclick = () => netLeave(); $('rs').focus(); return; } match.phase = 'paused'; show(`<h2>暂停</h2>${statsHtml()}${buildSummary()}<div class="actions"><button class="primary" id="rs">继续</button><button id="qt">换个同学</button></div>`); $('rs').onclick = resume; $('qt').onclick = () => { settle(false); wipe(() => showTitle('prep')); }; $('rs').focus(); }
function resume() { hide(); match.phase = staticMatchPreview ? 'preview' : 'play'; }
function statsHtml() {
  return `<div class="stats-grid">${Object.keys(STATS).map((id) => `<div>${illustratedBadge('stats', id, STATS[id].c)}<span>${STATS[id].name}</span><b>${STATS[id].show(player.st[id])}</b></div>`).join('')}</div>`;
}
function buildSummary() {
  const ex = [...Object.keys(player.arts).map((a) => `遗物：${ARTS[a].name}`), ...Object.keys(player.relics).map((r) => `${RELICS[r].name}×${R(r)}`), ...Object.keys(player.elem).map((w) => `${WEAPONS[w].name}：${player.elem[w].map((e) => ELEMS[e].name).join('+')}`), ...Object.keys(player.evo).map((w) => `终极：${WEAPONS[w].evo.name}`), ...Object.keys(player.alt).map((w) => `终极：${ALT[w].name}`), ...Object.keys(player.sp).flatMap((w) => Object.keys(player.sp[w]).map((k) => `${WEAPONS[w].name}·${SP[w].find((q) => q[0] === k)[1]}${k === 'two' ? ' ×' + quantityRank(w) : ''}`)), ...Object.keys(player.duos).map((d) => `联动：${DUOS[d].name}`)];
  return ex.length ? `<div class="summary" style="color:#9a5a12;font-weight:800">${ex.join(' · ')}</div>` : '';
}
let slotSig = {};
function renderSlots() {
  const ids = Object.keys(player.weapons), sig = {};
  const activeDuos = Object.keys(player.duos).filter((id) => player.duos[id]);
  const duoBar = $('activeDuos');
  duoBar.hidden = !activeDuos.length;
  duoBar.innerHTML = activeDuos.map((id) => {
    const duo = DUOS[id];
    const label = `${duo.name} · ${WEAPONS[duo.a].name} × ${WEAPONS[duo.b].name}`;
    return `<span class="duo-badge" role="img" aria-label="${label}" title="${label}">${illustratedBadge('duos', id, '#2a9a86', 32)}</span>`;
  }).join('');
  $('slots').innerHTML = Array.from({ length: MAXW }, (_, i) => {
    const id = ids[i]; if (!id) return `<div class="slot empty">${ico('#fff', 'lock')}<span class="wn">Lv ${SKILL_LV[i - 1] ?? ''}</span></div>`;
    const w = WEAPONS[id], l = wLevel(id), evo = player.evo[id], alt = player.alt[id], name = evo ? w.evo.name : alt ? ALT[id].name : w.name;
    const elements = player.elem[id] || [];
    const badges = elements.map((element) => illustratedBadge('elements', element, ELEMS[element].c)).join('');
    const label = elements.length ? `${name} · ${elements.map((element) => ELEMS[element].name).join(' + ')}` : name;
    sig[id] = `${l}:${evo ? 'base' : alt ? 'alt' : ''}:${elements.join('+')}`;
    const changed = slotSig[id] !== sig[id];
    const form = evo ? 'evo' : alt ? 'alt' : 'base';
    return `<div class="slot ${evo || alt ? 'evo' : ''}  ${changed ? 'bump' : ''}" title="${label}">${illustratedBadge(SKILL_FORM_ICONS[form], id, w.c)}<b class="lv">${evo || alt ? '★' : l}</b>${badges ? `<span class="els" role="img" aria-label="${label}">${badges}</span>` : ''}<span class="wn">${name}</span></div>`;
  }).join('');
  slotSig = sig;
}
function showRunItems(selected) {
  if ((match.phase !== 'play' && match.phase !== 'preview') || !ov.hidden) return;
  match.phase = 'paused';
  endJoy();
  const items = Object.keys(player.relics);
  show(`<div class="chead"><h2>本局饰品</h2><span class="pts">${items.length} 种</span></div>
    ${items.length ? `<ul class="inventory-list" aria-label="本局获得的饰品">${items.map((id) => {
      const item = RELICS[id];
      return `<li id="inventory-${id}" tabindex="-1">${illustration('relics', id)}
        <div><b>${item.name} Lv ${itemLevel('relics', id)}<span>×${R(id)}</span></b><small>${item.desc}${itemLevelBonus('relics', id) ? '。' + itemLevelBonus('relics', id) : ''}</small></div>
      </li>`;
    }).join('')}</ul>` : '<p>本局还没有获得饰品。</p>'}
    <div class="actions"><button class="primary" id="itemsClose">继续</button></div>`, 'frame inventory');
  const close = $('itemsClose');
  close.onclick = resume;
  // The room keeps running while the local player is paused.
  if (match.network?.on) close.insertAdjacentHTML('beforebegin', '<small>联机时房间仍在进行。打开这一页时怪打不到你，你的技能也会停下。</small>');
  ($('inventory-' + selected) || close).focus();
}
function renderItems() {
  const items = Object.keys(player.relics);
  $('items').hidden = !items.length;
  const strip = $('itemStrip');
  strip.innerHTML = items.map((id) => {
    const item = RELICS[id], count = R(id);
    const label = `${item.name} Lv ${itemLevel('relics', id)} ×${count}，${item.desc}`;
    return `<button type="button" class="item-chip" data-item="${id}" style="--item-color:${rarOf(id).c}" title="${label}" aria-label="${label}">
      ${illustration('relics', id)}<b class="item-stack" aria-hidden="true">×${count}</b>
    </button>`;
  }).join('');
  strip.querySelectorAll('[data-item]').forEach((button) => {
    button.onclick = () => showRunItems(button.dataset.item);
  });
}
function evoReady() { return []; }
function duoReady() { return Object.keys(DUOS).filter((d) => !player.duos[d] && W(DUOS[d].a) && W(DUOS[d].b)); }
// 从 5 级起，每次升级至少有一张已有技能的强化卡，练得越高的技能越容易出现。
const SKILL_CARD_LV = 5;
function takeWeighted(pool) {
  let r = Math.random() * pool.reduce((sum, card) => sum + card.w, 0), i = 0;
  while ((r -= pool[i].w) > 0 && i < pool.length - 1) i++;
  return pool.splice(i, 1)[0];
}
function upgradeOptions(level, n = A('fourth') ? 4 : 3) {
  const pool = [], nW = Object.keys(player.weapons).length;
  for (const w of evoReady()) pool.push({ kind: 'e', id: w, w: 8 });
  for (const d of duoReady()) pool.push({ kind: 'd', id: d, w: 5 });
  for (const id in player.weapons) for (const u of WEAPONS[id].ups) { const k = (player.wup[id] || {})[u] || 0; if (k < UPS[u].max) pool.push({ kind: 'u', id, u, tier: rollTier(), w: 1.3 }); }
  for (const id in STATS) { const S = STATS[id]; if (S.max != null && player.st[id] >= S.max - 1e-6) continue; pool.push({ kind: 's', id, tier: rollTier(), w: 0.75 }); }
  const out = [];
  const skills = level >= SKILL_CARD_LV ? pool.filter((card) => card.kind === 'u').map((card) => ({ card, w: wLevel(card.id) })) : [];
  if (skills.length) out.push(...pool.splice(pool.indexOf(takeWeighted(skills).card), 1));
  while (out.length < n && pool.length) out.push(takeWeighted(pool));
  return shuffle(out);
}
// 4 / 8 / 12 级固定拿一个新技能：从没有的武器里抽三把
function weaponOptions(n = 3) {
  const pool = []; for (const id in WEAPONS) if (!W(id) && skillOpen(id)) { const t = WEAPONS[id].tag; pool.push({ kind: 'w', id, w: (t === cls.tag ? 1.6 : 1) }); }
  const out = [];
  while (out.length < n && pool.length) out.push(takeWeighted(pool));
  return out;
}
const OPTION_ICON_CATEGORIES = { w: 'skills', u: 'skills', e: 'ultimates', d: 'duos', x: 'skills', r: 'relics', a: 'arts', s: 'stats' };
const CHOICE_CARD_LABELS = { task: '任务', unique: '独特', artifact: '遗物', accessory: '宝箱', ultimate: '终极形态', element: '元素注入' };
function choiceCardTier(option, rarity) {
  if (option.kind === 'r') return 'accessory';
  if (option.kind === 'a') return 'artifact';
  if (option.kind === 'x') return 'task';
  if (option.kind === 'ult') return 'ultimate';
  if (option.kind === 'el') return 'element';
  if (option.kind === 'u') return option.tier ?? 0;
  if (rarity === 'legend') return 3;
  if (rarity === 'duo') return 'unique';
  if (option.kind === 'w') return 1;
  return option.tier ?? 0;
}
function optionCard(o, i, theme) {
  let c, kind, rar = '', rn = '', stars = 0, name, sub = '', desc = '', pips = '', foot = '';
  let elementIcon;
  let category = OPTION_ICON_CATEGORIES[o.kind];
  if (o.kind === 'ult') {
    const w = WEAPONS[o.id], alternate = o.v === 'b', form = alternate ? ALT[o.id] : w.evo;
    category = SKILL_FORM_ICONS[alternate ? 'alt' : 'evo'];
    c = w.c; kind = w.name; name = form.name; desc = form.desc;
  }
  else if (o.kind === 'e') { const w = WEAPONS[o.id]; c = w.c; kind = '武器进化'; rar = 'legend'; rn = '传说'; name = w.evo.name; sub = `${w.name} + ${RELICS[w.evo.relic].name}`; desc = w.evo.desc; }
  else if (o.kind === 'd') { const d = DUOS[o.id]; c = '#2a9a86'; kind = '武器联动'; rar = 'duo'; rn = '联动'; name = d.name; sub = `${WEAPONS[d.a].name} × ${WEAPONS[d.b].name}`; desc = d.desc; }
  else if (o.kind === 'w') { const w = WEAPONS[o.id]; c = w.c; kind = `新技能 ${Object.keys(player.weapons).length + 1}/${MAXW}`; rar = w.funny ? 'funny' : 'rare'; rn = w.funny ? '搞笑' : ''; name = w.name; desc = w.desc; }
  else if (o.kind === 'u') {
    const w = WEAPONS[o.id], k = (player.wup[o.id] || {})[o.u] || 0, l = wLevel(o.id), mx = UPS[o.u].max;
    const next = l + 1, label = SKILL_GAIN_LABELS[LVUP[o.id]];
    const amount = skillUpgradeAmount(o.id, o.tier);
    c = w.c; kind = '技能强化';
    name = `${label} <span class="stat-gain">+ ${amount}%</span>`;
    sub = `${w.name} · Lv ${next}`;
    pips = `<span class="pips">${Array.from({ length: mx }, (_, q) => `<i class="${q < k ? 'on' : q === k ? 'new' : ''}"></i>`).join('')}</span>`;
    if (next >= MAXLV) {
      rar = 'legend'; rn = '终极形态';
      if (altOwned(o.id)) desc = `选择终极形态「${w.evo.name}」或「${ALT[o.id].name}」`;
      else {
        category = 'ultimates';
        desc = `终极形态「${w.evo.name}」：${w.evo.desc}`;
      }
    }
    else if (INF_LV.some((level) => l < level && level <= next)) foot = '<span class="build">升到这一级会注入一次元素</span>';
    else if (next + 1 === MAXLV) foot = `<span class="build">再升一级变成终极形态「${altOwned(o.id) ? w.evo.name + '」或「' + ALT[o.id].name : w.evo.name}」</span>`;
  } else if (o.kind === 'r') {
    const r = RELICS[o.id];
    const have = R(o.id), bonus = itemLevelBonus('relics', o.id);
    c = '#68e0a1'; kind = r.curse ? '代价饰品' : '饰品'; name = r.name;
    sub = have ? `已有 ${have} 件` : '可以叠加';
    desc = r.desc + (bonus ? '。' + bonus : '');
  } else if (o.kind === 'a') {
    const a = ARTS[o.id], bonus = itemLevelBonus('arts', o.id);
    c = a.c; kind = ''; name = a.name;
    desc = a.desc + (bonus ? '。' + bonus : '');
  }
  else if (o.kind === 'el') {
    const E = ELEMS[o.id], cur = player.elem[o.w] || [], cb = cur.length ? COMBOS[[cur[0], o.id].sort().join('+')] : null;
    c = E.c; kind = WEAPONS[o.w].name; name = cb ? cb[0] : E.name + '元素'; sub = cb ? `${ELEMS[cur[0]].name} + ${E.name}` : ''; desc = cb ? cb[1] : E.desc;
    elementIcon = cb
      ? `<span class="ico element-pair">${illustration('elements', cur[0])}${illustration('elements', o.id)}</span>`
      : illustratedBadge('elements', o.id, E.c);
    if (!cb) foot = '<span class="build">下次注入时，两种元素会组合</span>';
  } else if (o.kind === 'x') {
    const w = WEAPONS[o.w], x = SP[o.w].find((q) => q[0] === o.id); c = w.c; kind = w.name; rn = '任务'; name = x[1]; desc = x[2];
    if (o.id === 'two') sub = `数量强化 ${quantityRank(o.w) + 1}/${UPS.n.max}`;
    if (o.id === 'knockback' || o.id === 'kb') sub = o.id === 'knockback' ? '击退 Lv 1' : '击退 Lv 2';
  } else {
    const S = STATS[o.id], v = statVal(o.id, o.tier), after = Math.min(S.max ?? Infinity, player.st[o.id] + v);
    const gain = S.max == null ? v : Math.max(0, after - player.st[o.id]);
    const amount = o.id === 'maxHp' || o.id === 'armor' ? String(gain)
      : o.id === 'regen' ? `${Number(gain.toFixed(2))}/秒` : `${Number((gain * 100).toFixed(2))}%`;
    c = S.c; kind = '通用属性'; rar = 'q' + o.tier; rn = TIER[o.tier].n; stars = o.tier + 1; sub = S.fl;
    name = `${S.name} <span class="stat-gain">+ ${amount}</span>`;
  }
  const icon = elementIcon ?? illustratedBadge(category, o.kind === 'x' ? o.w : o.id, c);
  const tier = theme ? choiceCardTier(o, rar) : null;
  const themeAttr = theme ? ` data-card-tier="${tier}"${tier === 'element' ? ` data-card-element="${o.id}"` : ''}` : '';
  const upgradeType = theme === 'upgrade' ? (o.kind === 's' ? 'stat' : 'skill') : '';
  const typeAttr = upgradeType ? ` data-upgrade-type="${upgradeType}"` : '';
  const tierLabel = CHOICE_CARD_LABELS[tier] ?? TIER[tier]?.n;
  return `<button class="card ucard ${rar ? 'r-' + rar : ''}" data-i="${i}"${themeAttr}${typeAttr} style="--c:${c};--i:${i}">${kind ? `<span class="kind"><i>${kind}</i>${!theme && rn ? `<em>${rn}</em>` : ''}</span>` : ''}${icon}${stars ? `<span class="stars">${'<i></i>'.repeat(stars)}</span>` : ''}<span class="name">${name}</span>${sub ? `<span class="sub">${sub}</span>` : ''}${desc ? `<span class="desc">${desc}</span>` : ''}${pips}${foot}${tierLabel ? `<span class="card-tier-label">${tierLabel}</span>` : ''}<kbd>${i + 1}</kbd></button>`;
}
function applyUpgrade(o) {
  if (o.kind === 'w') player.weapons[o.id] = 1;
  else if (o.kind === 'u') {
    const u = (player.wup[o.id] = player.wup[o.id] || {});
    const previous = u.lv || 0;
    if (previous >= UPS.lv.max) return;
    u.bonus = (u.bonus ?? previous * skillUpgradeAmount(o.id)) + skillUpgradeAmount(o.id, o.tier);
    u.lv = previous + 1;
    const l = (player.weapons[o.id] = wLevel(o.id));
    if (INF_LV.includes(l) && (player.elem[o.id] || []).length + pendingInfuse.filter((w) => w === o.id).length < 2) pendingInfuse.push(o.id);
    if (l >= MAXLV && !player.evo[o.id] && !player.alt[o.id] && altOwned(o.id)) { if (!pendingUlt.includes(o.id)) pendingUlt.push(o.id); }
    if (l >= MAXLV && !player.evo[o.id] && !player.alt[o.id] && !altOwned(o.id)) { player.evo[o.id] = 1; banner(WEAPONS[o.id].evo.name, '终极形态', illustration('ultimates', o.id)); ripple(player.x, player.z, 1.5); spark(player.x, 1, player.z, 0xffc24a, 120, 9, 0.45, 0.9); feedback.shake = 0.4; } }
  else if (o.kind === 's') { const v = statVal(o.id, o.tier); if (o.id === 'maxHp') { player.maxHp += v; player.hp += v; } else player.st[o.id] = Math.min(STATS[o.id].max ?? Infinity, player.st[o.id] + v); }
  else if (o.kind === 'r') {
    const item = RELICS[o.id];
    player.relics[o.id] = R(o.id) + 1;
    player.st.dmg += relicLevelDamage(o.id);
    if (item.crit) player.st.crit = Math.min(STATS.crit.max, player.st.crit + item.crit);
    if (item.critDmg) player.st.critDmg += item.critDmg;
    if (item.st) for (const k in item.st) player.st[k] = Math.min(STATS[k]?.max ?? Infinity, player.st[k] + item.st[k]);
    if (item.hp) { player.maxHp += item.hp; player.hp += item.hp; }
    if (item.hpMul) { const add = player.maxHp * (item.hpMul - 1); player.maxHp += add; player.hp += add; }
    if (item.magnet) player.magnet *= item.magnet;
    if (o.id === 'drink') { player.maxHp += 10; player.hp += 10; player.st.regen += item.regen; }
    if (o.id === 'allnight') { player.maxHp *= 0.9; player.hp = Math.min(player.hp, player.maxHp); }
    if (o.id === 'glass') { player.maxHp *= 0.85; player.hp = Math.min(player.hp, player.maxHp); }
    if (o.id === 'slack') { player.st.speed += 0.1; player.magnet *= 1.2; }
    renderItems();
  }
  else if (o.kind === 'ult') {
    const form = o.v === 'b' ? 'alt' : 'evo';
    const name = form === 'alt' ? ALT[o.id].name : WEAPONS[o.id].evo.name;
    player[form][o.id] = 1;
    banner(name, '终极形态', illustration(SKILL_FORM_ICONS[form], o.id));
    ripple(player.x, player.z, 1.5);
    spark(player.x, 1, player.z, 0xffc24a, 120, 9, 0.45, 0.9);
    feedback.shake = 0.4;
  }
  else if (o.kind === 'e') { player.evo[o.id] = 1; banner(WEAPONS[o.id].evo.name, '武器进化', illustration('ultimates', o.id)); ripple(player.x, player.z, 1.5); spark(player.x, 1, player.z, 0xffc24a, 120, 9, 0.45, 0.9); feedback.shake = 0.4; }
  else if (o.kind === 'd') { player.duos[o.id] = 1; banner(DUOS[o.id].name, '联动', illustration('duos', o.id)); spark(player.x, 1, player.z, 0x4fe0c0, 80, 8, 0.4, 0.8); }
  else if (o.kind === 'a') { player.arts[o.id] = 1; const hpBonus = artLevelHp(o.id); player.maxHp += hpBonus; player.hp += hpBonus; if (o.id === 'plate') player.st.armor += 3; if (o.id === 'grant') player.magnet *= 1.5; banner(ARTS[o.id].name, '获得遗物', illustration('arts', o.id)); spark(player.x, 1, player.z, 0xffc93c, 90, 9, 0.45, 0.9); ripple(player.x, player.z, 1.2); }
  else if (o.kind === 'x') {
    const special = SP[o.w]?.find(([id]) => id === o.id);
    if (!special || !W(o.w) || !specialUpgradeAvailable(o.w, o.id)) return;
    const upgrades = (player.sp[o.w] ??= {});
    upgrades[o.id] = o.id === 'two' ? quantityRank(o.w) + 1 : 1;
    banner(special[1], WEAPONS[o.w].name + ' · 特殊升级'); spark(player.x, 1, player.z, 0xc9a7ff, 80, 8, 0.4, 0.8); ripple(player.x, player.z, 1);
  }
  else if (o.kind === 'el') { (player.elem[o.w] = player.elem[o.w] || []).push(o.id); spark(player.x, 1, player.z, +('0x' + ELEMS[o.id].c.slice(1)), 70, 8, 0.4, 0.8); }
  renderSlots();
}
// 三选一：点了以后被选中的卡放大，其余收走，再回到游戏
function cardPick(opts, done) {
  const wrap = panel.querySelector('.ucards');
  const first = wrap.querySelector('.ucard');
  let busy = false;
  gameAudio.play('cardDeal');
  panel.querySelectorAll('.ucard').forEach((b) => b.onpointerenter = () => { if (!busy) gameAudio.play('cardHover'); });
  panel.querySelectorAll('.ucard').forEach((b) => b.onclick = () => {
    if (busy) return; busy = true; gameAudio.play(['ult', 'e'].includes(opts[+b.dataset.i]?.kind) ? 'ultimate' : 'cardPick'); b.classList.add('picked'); wrap.classList.add('picking');
    const reroll = panel.querySelector('#rr');
    if (reroll) reroll.disabled = true;
    setTimeout(() => {
      if (wrap.isConnected && match.phase === 'levelup') done(opts[+b.dataset.i]);
    }, REDUCED ? 0 : 300);
  });
  first?.focus({ preventScroll: true });
  if (match.network?.on && match.network.phase && first) choiceCountdown(wrap, first);
}
// 联机选卡限时：到点替这个人选第一张，全队不用一直等。同一轮里后面的卡会很快跟着选完。

function choiceCountdown(wrap, first) {
  const phase = match.network.phase, deadline = performance.now() + (phase.away ? 1 : CHOICE_SECONDS) * 1000;
  const label = document.createElement('p');
  label.className = 'choice-timer';
  wrap.before(label);
  const tick = () => {
    if (!wrap.isConnected || wrap.classList.contains('picking')) { clearInterval(timer); return; }
    const left = Math.ceil((deadline - performance.now()) / 1000);
    label.textContent = `${Math.max(0, left)} 秒后自动选第一张`;
    if (left > 0) return;
    clearInterval(timer);
    phase.away = true;
    first.click();
  };
  const timer = setInterval(tick, 250);
  tick();
}
function illustratedChoiceCards(options, theme) {
  const cards = options.map((option, index) => optionCard(option, index, theme)).join('');
  return `<div class="ucards" data-card-theme="${theme}" style="--n:${options.length}">${cards}</div>`;
}
function nextChoice() { if (pendingUlt.length) showUltPick(); else if (pendingInfuse.length) showInfuse(); else if (match.pendingLevels > 0) showLevelUp(); else if (match.network && match.network.on && match.network.phase) netChoiceDone(); else { hide(); match.phase = 'play'; } }
const lvHead = (text, small, bg) => `<div class="lvhead"><div class="sunburst"></div><div class="ribbon"${bg ? ` style="background:${bg}"` : ''}>${text}${small ? `<small>${small}</small>` : ''}</div></div>`;
const REROLL_BASE_COST = 30;
let rerollCost = REROLL_BASE_COST;
const rerollFooter = (extra = '') => `<div class="lvfoot">
  <button id="rr" ${meta.pts < rerollCost || !Number.isSafeInteger(rerollCost) ? 'disabled' : ''}>刷新 · ${rerollCost} 积分</button>
  <span id="rrBalance" role="status">持有 ${meta.pts} 积分</span>${extra}
</div>`;
function bindReroll(options, roll, render) {
  const key = (cards) => cards.map(({ kind, id, w, u, tier }) =>
    [kind, id, kind === 'x' ? w : '', u, tier].join(':')).sort().join('|');
  const previous = key(options);
  $('rr').onclick = () => {
    if (match.phase !== 'levelup' || !Number.isSafeInteger(rerollCost) || meta.pts < rerollCost) return;
    for (let attempt = 0; attempt < 12; attempt++) {
      const next = roll();
      if (!next.length || key(next) === previous) continue;
      meta.pts -= rerollCost;
      rerollCost = Math.ceil(rerollCost * 1.5);
      saveMeta();
      render(next);
      return;
    }
    $('rrBalance').textContent = `没有刷出新选项，持有 ${meta.pts} 积分`;
  };
}
function showLevelUp(replacement) {
  if (!replacement) gameAudio.play('levelUp');
  match.phase = 'levelup'; const L = player.lvl - match.pendingLevels + 1, skill = SKILL_LV.includes(L) && Object.keys(player.weapons).length < MAXW;
  const roll = () => {
    const weapons = skill ? weaponOptions() : [];
    return weapons.length ? weapons : upgradeOptions(L);
  };
  const opts = replacement ?? roll();
  if (!skill && A('koi')) { const add = Math.min(opts.filter((o) => o.kind === 's' && o.tier === 0).length, 10 - player.koi); if (add > 0) { player.koi += add; player.st.luck = Math.min(STATS.luck.max, player.st.luck + add * 0.01); } }
  const learningSkill = opts.some((o) => o.kind === 'w');
  show(`${lvHead(learningSkill ? '选一个新技能' : '选择升级', `Lv ${L}`, learningSkill ? '#a53e31' : '')}
    ${illustratedChoiceCards(opts, 'upgrade')}
    ${rerollFooter(`<details class="statsBox"><summary>当前属性</summary>${statsHtml()}</details>`)}`, 'bare');
  cardPick(opts, (o) => { applyUpgrade(o); spark(player.x, 1, player.z, 0xffd23f, 30, 6, 0.35, 0.6); ripple(player.x, player.z, 0.8); match.pendingLevels--; nextChoice(); });
  bindReroll(opts, roll, showLevelUp);
}
function showUltPick() {
  match.phase = 'levelup'; const id = pendingUlt[0], w = WEAPONS[id];
  const opts = [{ kind: 'ult', id, v: 'a' }, { kind: 'ult', id, v: 'b' }];
  show(`${lvHead('选一个终极形态', w.name, 'var(--sun2)')}${illustratedChoiceCards(opts, 'ultimate')}`, 'bare');
  cardPick(opts, (o) => { pendingUlt.shift(); applyUpgrade(o); nextChoice(); });
}
function showInfuse(replacement) {
  match.phase = 'levelup';
  const weapon = pendingInfuse[0];
  const roll = () => shuffle(Object.keys(ELEMS)).slice(0, 2).map((id) => ({ kind: 'el', id, w: weapon }));
  const options = replacement ?? roll();
  show(`${lvHead('元素注入', WEAPONS[weapon].name, 'var(--lilac)')}
    ${illustratedChoiceCards(options, 'element')}${rerollFooter()}`, 'bare');
  cardPick(options, (option) => {
    const first = player.elem[weapon]?.[0];
    const combo = first ? COMBOS[[first, option.id].sort().join('+')] : null;
    pendingInfuse.shift();
    applyUpgrade(option);
    banner(combo ? combo[0] : ELEMS[option.id].name + '元素', WEAPONS[weapon].name);
    nextChoice();
  });
  bindReroll(options, roll, showInfuse);
}
function showArts() {
  gameAudio.play('chest');
  const pool = shuffle(Object.keys(ARTS).filter((a) => !A(a) && meta.arts.includes(a)));
  if (!pool.length) { if (!player.ghost) restoreHealth(player, player.maxHp); banner('遗物已经拿完了', '生命回满'); if (match.network && match.network.on && match.network.phase) nextChoice(); return; }
  const opts = pool.slice(0, Math.random() < player.st.luck * 2 ? 4 : 3).map((id) => ({ kind: 'a', id }));
  match.phase = 'levelup'; show(`${lvHead('发现遗物！', '', 'var(--sun2)')}${illustratedChoiceCards(opts, 'art')}`, 'bare');
  cardPick(opts, (o) => { applyUpgrade(o); nextChoice(); });
}
addEventListener('keydown', (e) => { if (match.phase === 'levelup' && /^[1-4]$/.test(e.key)) { const b = panel.querySelectorAll('.ucard')[+e.key - 1]; if (b) b.click(); } });
function specialOptions(n, taskChest) {
  // 尽量每个技能各出一张，不够再补
  const by = shuffle(Object.keys(player.weapons)).map((w) => shuffle(SP[w]
    .filter(([id]) => (taskChest || id !== 'two') && specialUpgradeAvailable(w, id))
    .map(([id]) => ({ kind: 'x', w, id }))));
  const out = [], rounds = Math.max(0, ...by.map((cards) => cards.length));
  for (let r = 0; r < rounds && out.length < n; r++) for (const q of by) if (q[r] && out.length < n) out.push(q[r]);
  return out;
}
function chestOptions(special, gift, firstRelic) {
  const options = special ? specialOptions(3, true) : [];
  const relicIds = firstRelic ? [firstRelic] : [];
  if (firstRelic) options.push({ kind: 'r', id: firstRelic });
  const weights = gift ? [78, 20, 2] : [50, 40, 10];
  while (options.length < 3) {
    const id = rollRelic(weights, gift || relicIds.length ? 0 : 0.12, relicIds);
    if (!id) break;
    relicIds.push(id);
    options.push({ kind: 'r', id });
  }
  if (!special && options.length < 3) options.push(...specialOptions(3 - options.length, false));
  const stats = shuffle(Object.keys(STATS).filter((id) => STATS[id].max == null || player.st[id] < STATS[id].max - 1e-6));
  for (const id of stats.slice(0, 3 - options.length)) options.push({ kind: 's', id, tier: 2 });
  return options;
}
function openChest(chest, replacement) {
  if (!replacement) gameAudio.play('chest');
  match.phase = 'levelup';
  const special = !!chest?.sp;
  const gift = chest?.relic;
  const roll = () => chestOptions(special, gift);
  const options = replacement ?? chestOptions(special, gift, gift);
  show(`${lvHead(gift ? '发现饰品！' : '宝箱开了！', special ? '任务奖励' : '三选一', special ? 'var(--lilac)' : 'var(--sun2)')}
    ${illustratedChoiceCards(options, special ? 'task' : 'chest')}${rerollFooter()}`, 'bare');
  cardPick(options, (o) => { applyUpgrade(o); nextChoice(); });
  bindReroll(options, roll, (next) => openChest(chest, next));
}
function pickDeathTaunt() {
  const type = match.defeatSource === 'inkmini' ? 'ink' : match.defeatSource;
  const speaker = (MON_INFO[type] || MON_MORE[type])?.[0];
  const lines = DEATH_TAUNTS[match.heroId];
  if (!speaker || !lines?.length) return null;
  return { type, speaker, line: lines[Math.floor(Math.random() * lines.length)] };
}
function deathTauntCard(taunt) {
  if (!taunt) return '';
  return `<figure class="death-taunt">
    ${illustration('mons', taunt.type)}
    <div><figcaption>${taunt.speaker}</figcaption><blockquote>「${taunt.line}」</blockquote></div>
  </figure>`;
}
// 倒下：先慢镜头看主角被打飞倒地，再弹出结算
let dyingAt = 0;
function startDying() {
  match.phase = 'dying'; dyingAt = match.realTime; feedback.hitStopT = 0; feedback.shake = Math.max(feedback.shake, 0.5); feedback.chroma = Math.max(feedback.chroma, 0.8); feedback.camPunch = 1.6;
  ringFx(player.x, player.z, 2.4, 0xff4a58, 0.35); spark(player.x, 1, player.z, 0xfff1c8, 30, 8, 0.4, 0.5);
  gameAudio.play('down');
}
function showDeath() {
  match.phase = 'dead'; $('stage').classList.add('dead');
  recordEndlessTime();
  show(`<div class="eyebrow">${MODES[match.mode].name} · ${DF().name}</div><h2>${cls.name}被淹没了</h2>
    ${deathTauntCard(pickDeathTaunt())}
    <div class="stats"><div style="--i:0"><b>${fmt(match.elapsed)}</b><small>撑了</small></div><div style="--i:1"><b>${player.kills}</b><small>击倒</small></div><div style="--i:2"><b>${player.lvl}</b><small>等级</small></div><div style="--i:3"><b>${Object.keys(player.arts).length}</b><small>遗物</small></div></div>
    ${match.mode === 'endless' ? `<p>无尽最好成绩 ${fmt(saves.bestEndless)}。</p>` : ''}${buildSummary()}
    <p>现在结束可以拿到 ${runPoints(false)} 积分。${runPointsNote(runPoints(false))}</p>
    <p>${player.revives > 0 ? `这局还能原地复活 ${player.revives} 次，起来时把身边的怪全震飞。` : '这局的复活已经用完了。'}</p>
    <div class="actions"><button class="primary" id="rv" ${player.revives < 1 ? 'disabled' : ''}>复活</button><button id="again">换个同学</button></div>`);
  $('rv').onclick = revive; $('again').onclick = () => { settle(false); wipe(() => showTitle('prep')); };
  (player.revives > 0 ? $('rv') : $('again')).focus();
}
function revive() {
  gameAudio.play('revive');
  match.defeatSource = null;
  player.revives--; player.hp = player.maxHp; player.healPending = 0; player.iframe = 1.5; $('stage').classList.remove('dead'); player.downAt = null; player.riseAt = match.realTime;
  buildGrid(); query(player.x, player.z, 7, (e, dx, dz) => { const L = Math.hypot(dx, dz) || 1; e.kx += dx / L * 20; e.kz += dz / L * 20; hitEnemy(e, 60); });
  world.enemyShots = []; ripple(player.x, player.z, 2); spark(player.x, 0.8, player.z, 0xffd23f, 160, 12, 0.45, 1); feedback.shake = 0.5; feedback.chroma = 0.6; hide(); match.phase = 'play';
}
function showWin() {
  gameAudio.play('win');
  if (match.network && match.network.on && match.network.host) netSend({ k: 'end', win: 1 });
  if (match.network && match.network.on) netSend({ k: 'st', st: netStats(), revives: match.network.revives });
  match.phase = 'win';
  const before = difficultyLevel();
  const hadEndless = endlessOpen();
  const gain = settle(true);
  const level = difficultyLevel();
  const unlocked = level > before ? DIFFICULTIES[level] : null;
  const unlockedEndless = !hadEndless && endlessOpen();
  if ((unlocked || unlockedEndless) && match.network?.on) netPost({ op: 'hello', code: match.network.code, key: match.network.key, difficultyLevel: level, endlessUnlocked: endlessOpen() }).catch(() => {});
  show(`${confetti()}<div class="eyebrow">${MODES[match.mode].name} · ${DF().name}</div><h1>通关！</h1>
    <div class="unlock">${ico('#ffab2e', 'charm')}<div><b>积分 +${gain}</b><small>现在有 ${meta.pts} 积分，可以去大鹅抽卡或升级成长。${runPointsNote(0)}</small></div></div>
    ${unlocked ? `<div class="unlock">${ico('#ffab2e', 'star')}<div><b>已解锁${DIFFS[unlocked].name}难度</b></div></div>` : ''}
    ${unlockedEndless ? `<div class="unlock">${ico('#ffab2e', 'star')}<div><b>已解锁无尽模式</b></div></div>` : ''}
    <div class="stats"><div style="--i:0"><b>${fmt(match.elapsed)}</b><small>用时</small></div><div style="--i:1"><b>${player.kills}</b><small>击倒</small></div><div style="--i:2"><b>${player.lvl}</b><small>等级</small></div><div style="--i:3"><b>${Object.keys(player.arts).length}</b><small>遗物</small></div></div>
    ${dmgBoard()}${buildSummary()}<div class="actions"><button class="primary" id="again">再来一局</button><button id="wbook">去图鉴</button></div>`);
  $('again').onclick = () => wipe(() => { if (unlocked) match.difficulty = unlocked; showTitle('prep'); }); $('again').focus(); $('wbook').onclick = () => wipe(() => { showTitle('home'); showCodex(); });
  if (match.network) { $('again').textContent = '回联机大厅'; $('again').onclick = () => netToLobby(); $('wbook').textContent = '离开房间'; $('wbook').onclick = () => netLeave(); }
}

/* ================= 主循环 ================= */
const camLook = new THREE.Vector3(), camPos = new THREE.Vector3(TX, 9, TZ + 26), camTgt = new THREE.Vector3(TX, 1, TZ - 1), tV = new THREE.Vector3(), tL = new THREE.Vector3();
let stillSince = null;   // 暂停、选卡从什么时候开始；null 表示要继续画
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h); titleCamera.aspect = w / h; titleCamera.updateProjectionMatrix();
  stillSince = null;
  finalPass.uniforms.uRes.value.set(w, h);
  // 粒子大小按设备像素算，降低渲染倍率时要跟着缩，屏幕上看起来才一样大。
  const particleScale = renderer.getPixelRatio() / Math.min(devicePixelRatio, 2);
  PART.mat.uniforms.uScale.value = GLOW.mat.uniforms.uScale.value = h * 0.9 * particleScale;
}
addEventListener('resize', resize); resize();

// Run the real combat and renderer in a repeatable encounter, isolated from
// the player's match and progression by the preview frame.
let demoSkill = null;
let demoForm = 'base';
let demoSockAlly = null;
let skillDemoRound = 0;
const DEMO_X = -23, DEMO_Z = 21;
const DEMO_TARGETS = {
  sweep: [[2.2, -.65], [2.4, .8]],
  spin: [[2.4, .2], [-2.4, -.4]],
  mop: [[2.7, .1], [3.1, -1.1]],
  pencil: [[3.2, -.3], [5.7, -.3], [8.1, -.3]],
  plane: [[4.9, -3.1], [7.2, .1]],
  shotgun: [[2.9, -.5], [3.7, .1], [4.7, 1]],
  bolt: [[3.1, -.8], [5.5, .8], [8, -.7]],
  rollcall: [[3.4, .65], [5.7, -.8], [7.7, 0, 'hourglass']],
  duck: [[5.5, -.7], [6.5, 0], [8.2, -1.1]],
};
const DEMO_DURATION = { coffee: 5, rollcall: 4.5, minion: 6, lamp: 6, duck: 6.3 };
const DEMO_ULT_TARGETS = {
  sweep: [[2.3, -.7], [3.3, .8], [-2.5, -.2], [.3, -3]],
  shotgun: [[2.4, 0], [0, 2.4], [-2.4, 0], [0, -2.4]],
  bolt: [[2.5, -2], [3.1, .2], [3, 2.2], [5.7, -2.4], [5.8, 0], [6.3, 2.1]],
  rollcall: [[2.2, -2], [3.1, .5], [4.2, 2], [5.2, -1.5], [6.6, 0, 'hourglass']],
};
const DEMO_ALT_TARGETS = {
  sweep: [[2.4, 0], [4.8, 0], [7.1, 0]],
  shotgun: DEMO_ULT_TARGETS.shotgun,
  bolt: DEMO_ULT_TARGETS.bolt,
  sock: [[2.9, -.6], [4.7, 1], [-4.6, -.8], [.1, -4.5]],
};

function resetDemoField() {
  skillDemoRound++;
  clearField();
  for (const id of Object.keys(cds)) delete cds[id];
  for (const effect of slashes) effect.t = 1.6;
  for (const effect of rings) effect.t = 1;
  for (const particles of [PART, GLOW]) particles.life.fill(0);
  for (const number of NUMS) { number.life = 0; number.el.style.opacity = 0; }
  hitFx.length = 0;
  sripStart.fill(-99);
  for (const rip of RIPS) rip.z = -100;
  clearMarks();

  feedback.shake = feedback.chroma = feedback.hurt = sweepFx.t = 0;
  match.elapsed = 0;
}

function resetSkillDemo() {
  resetDemoField();
  match.phase = 'demo';
  const level = demoForm === 'base' ? 1 : MAXLV;
  demoSockAlly = demoSkill === 'sock' && demoForm === 'alt'
    ? { x: DEMO_X - 2.3, z: DEMO_Z + 1.2, hp: 60, maxHp: 100 }
    : null;
  Object.assign(player, {
    x: DEMO_X, z: DEMO_Z, yaw: HP_, hp: cls.hp, maxHp: cls.hp,
    weapons: { [demoSkill]: level },
    wup: { [demoSkill]: { lv: level - 1 } },
    evo: demoForm === 'evo' ? { [demoSkill]: 1 } : {},
    alt: demoForm === 'alt' ? { [demoSkill]: 1 } : {},
    st: classBaseStats(cls),
    kills: 0, hit: 0, spinT: 0, moving: 0,
  });
  const formTargets = demoForm === 'evo' ? DEMO_ULT_TARGETS : demoForm === 'alt' ? DEMO_ALT_TARGETS : {};
  const targets = formTargets[demoSkill] || DEMO_TARGETS[demoSkill] || [[5.2, -.45], [7.3, -1.3], [8.6, .5]];
  for (const [x, z, type = 'sleepy'] of targets) {
    const enemy = spawn(type, DEMO_X + x, DEMO_Z + z);
    enemy.spawn = 0;
    enemy.dps = 0;
    enemy.cdA = 4;
    const previewSpeed = type === 'hourglass' ? 1.6 : 2;
    enemy.demoSpeed = previewSpeed * rnd(0.9, 1.1) * (demoSkill === 'duck' || (demoSkill === 'sock' && demoForm === 'alt') ? 0.9 : 0.45);
    if (type === 'sleepy') enemy.hp = enemy.maxHp *= demoForm === 'base' ? 4 : 12;
  }
}

if (skillDemoMode) {
  document.body.classList.add('skill-demo');
  addEventListener('message', (event) => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    if (event.data?.type !== 'sandbox-brawl:skill-demo') return;
    const { skill, form } = event.data;
    if (typeof skill !== 'string' || !Object.hasOwn(WEAPONS, skill)) return;
    if (form !== 'base' && form !== 'evo' && !(form === 'alt' && Object.hasOwn(ALT, skill))) return;
    if (skill === demoSkill && form === demoForm) return;
    demoSkill = skill;
    demoForm = form;
    match.heroId = CLS_IDS.find((id) => CLASSES[id].start === skill);
    cls = CLASSES[match.heroId];
    resetSkillDemo();
  });
}

function resetRosterMatch() {
  resetDemoField();
  rosterSession.delayedFx.length = impacts.length = 0;
  rosterSession.restartAt = Infinity;
  rosterSession.lastAttack = null;
  match.defeatSource = null;
  feedback.hitStopT = feedback.camPunch = camKick.x = camKick.z = 0;
  feedback.hitStopAt = -Infinity;
  $('hurtFx').classList.remove('hit', 'low');
  match.run = { tasks: 0, hg: 0, hit: -1, dmg: 0, taken: 0, downs: 0, rev: 0, top: 0 };
  bossCount = 0;
  waveSpawnBudget = null;
  forceBoss = rosterSpec.boss ? rosterSpec.monster : null;
  match.difficulty = rosterSpec.boss ? 'hard' : 'normal';
  match.heroId = rosterSpec.hero ? rosterHero : 'brawler';
  cls = CLASSES[match.heroId];
  const { skill, monster } = rosterSpec;
  const form = rosterSession.form;
  const elements = rosterSkillElements(form);
  const level = form === 'evo' || form === 'alt' ? MAXLV : INF_LV[elements.length - 1] ?? 1;
  const stats = classBaseStats(cls);
  if (form === 'guard') stats.dodge = STATS.dodge.max;
  const maxHp = rosterSpec.hero ? cls.hp : rosterSpec.boss ? 1500 : 180;
  const gap = rosterStartGap(rosterSpec);
  const playerX = rosterSpec.hero ? -gap / 2 : gap / 2;
  Object.assign(player, {
    x: playerX, z: 0.65, vx: 0, vz: 0, yaw: rosterSpec.hero ? HP_ : -HP_,
    hp: maxHp, maxHp, speed: PLAYER_SPEED, xp: 0, need: 6, lvl: level,
    weapons: skill ? { [skill]: level } : {}, wup: skill ? { [skill]: { lv: level - 1 } } : {},
    evo: form === 'evo' && skill ? { [skill]: 1 } : {},
    alt: form === 'alt' && skill ? { [skill]: 1 } : {},
    elem: elements.length && skill ? { [skill]: elements } : {},
    st: stats, relics: {}, arts: {}, sp: {}, duos: {},
    ghost: false, shield: form === 'guard', hit: 0, warn: 0, iframe: 0, slowT: 0,
    moving: 0, ph: 0, stepAcc: 0, stepSide: 1, spinT: 0, kills: 0,
    scholarFacingLeft: !rosterSpec.hero, scholarGait: 0, scholarPhase: 0, scholarIdle: 0,
    scholarShotAt: -99, healPending: 0, revives: rosterSpec.hero ? DF().revive : 0,
    atkAt: null, atkFaceLeft: null, hurtAt: null, downAt: null, riseAt: null,
  });
  match.phase = 'play';
  const enemy = spawn(rosterSpec.boss ? 'boss' : monster, -playerX, 0.65);
  rosterSession.opponent = enemy;
  if (rosterSpec.hero) {
    // Make the sparring partner survive opening attacks so both sides can hit.
    enemy.hp = enemy.maxHp = Math.max(enemy.maxHp, level === MAXLV ? 820 : 440);
  }
  if (rosterSpec.boss) enemy.atk = rosterSession.attack ?? rosterSession.nextAttack;
  $('title').hidden = $('hud').hidden = $('banner').hidden = true;
}

function rosterInput() {
  if (!rosterSpec.hero) return [0, 0];
  const enemy = rosterSession.opponent;
  const hold = enemy && !enemy.dead && Math.hypot(enemy.x - player.x, enemy.z - player.z) < 1.2;
  const targetX = -1.2 + 0.42 * Math.sin(match.elapsed * 0.9);
  const targetZ = 0.65 + 0.54 * Math.sin(match.elapsed * 1.13);
  return hold && match.elapsed < 1 ? [0, 0] : [
    clamp((targetX - player.x) * 0.8, -1, 1),
    clamp((targetZ - player.z) * 0.8, -1, 1),
  ];
}

async function openRosterMatch() {
  document.body.classList.toggle('roster-paused', !rosterSession.playing);
  addEventListener('resize', () => { rosterSession.redraw = true; });
  addEventListener('message', ({ source, origin, data }) => {
    if (source !== window.parent || origin !== location.origin || data?.type !== 'sandbox-brawl:roster-control') return;
    if (typeof data.playing === 'boolean') {
      rosterSession.playing = data.playing;
      document.body.classList.toggle('roster-paused', !data.playing);
    }
    if (typeof data.audible === 'boolean') rosterSession.audible = data.audible;
    if ([1, 0.5, 0.25].includes(data.rate)) {
      rosterSession.rate = data.rate;
      document.body.style.setProperty('--roster-time-multiplier', 1 / data.rate);
    }
    if (typeof data.detail === 'boolean') document.body.classList.toggle('roster-detail', data.detail);
    if (typeof data.closeUp === 'boolean' && rosterSession.closeUp !== data.closeUp) {
      rosterSession.closeUp = data.closeUp;
      rosterSession.redraw = true;
    }
    let change = false;
    if (typeof data.form === 'string') {
      const form = rosterSkillForm(rosterSpec.skill, data.form);
      if (form !== rosterSession.form) {
        rosterSession.form = form;
        change = !!rosterSpec.hero;
      }
    }
    if (rosterSpec.boss && Object.hasOwn(data, 'attack')) {
      const attack = data.attack;
      const valid = attack === null || (Number.isInteger(attack) && attack >= 0 && attack <= BOSSES[rosterSpec.monster].atk.length);
      if (valid && attack !== rosterSession.attack) {
        rosterSession.attack = attack;
        change = true;
      }
    }
    if (rosterSession.art && (change || data.replay)) {
      if (data.replay && rosterSpec.boss) {
        rosterSession.nextAttack = rosterSession.lastAttack ?? rosterSession.nextAttack;
      }
      resetRosterMatch();
      rosterSession.redraw = true;
    }
  });
  try {
    rosterSession.art = await loadRosterMatchArt(scene);
    resetRosterMatch();
    if (typeof rosterSpec.skill === 'undefined') rosterNotify('ready');
    else rosterNotify('ready', { skill: rosterSpec.skill });
    draw(0);
    composer.render();
  } catch (error) {
    console.error(error);
    rosterNotify('error');
  }
}

const LIVE_TYPE_LIMITS = { bomber: 3 };
function fillEnemyBudget(dt) {
  const budget = enemySpawnBudget(), hpScale = enemyHpScale();
  const seconds = waveElapsed() - budget.minute * 60;
  // 事件先刷，普通怪按分钟内的进度补量。留一点额度给最后几秒的事件。
  const progress = clamp((seconds + dt) / 60, 0, 1);
  const reserve = 0.06 * clamp((60 - seconds - dt) / 8, 0, 1);
  const due = budget.limit * Math.min(progress * (world.boss ? 0.5 : 1), 1 - reserve);
  const filler = match.elapsed >= 120 ? 'cross' : 'sleepy';
  const allowed = due - budget.used;
  if (allowed < ET[filler].hp * hpScale) return null;
  if (specialEnemyLimitReached(budget.pending)) budget.pending = null;
  if (!budget.pending) {
    const pool = SPAWN_TABLE.filter(([type, at]) => match.elapsed >= at && !specialEnemyLimitReached(type) &&
      (!LIVE_TYPE_LIMITS[type] || world.enemies.filter((e) => e.type === type && !e.dead).length < LIVE_TYPE_LIMITS[type]));
    let roll = Math.random() * pool.reduce((sum, [, , weight]) => sum + weight, 0);
    budget.pending = pool.find(([, , weight]) => (roll -= weight) < 0)?.[0] ?? filler;
  }
  const type = ET[budget.pending].hp * hpScale <= allowed ? budget.pending : seconds >= 59 ? filler : null;
  const enemy = type ? spawnNear(type) : null;
  if (enemy && type === budget.pending) budget.pending = null;
  return enemy;
}
function spawnScheduledEnemy(dt) {
  if (match.elapsed < nextEnemySpawnAt) return;
  let enemy;
  if (queuedEnemySpawns.length && match.elapsed >= nextBatchSpawnAt) {
    const spawnQueued = queuedEnemySpawns.shift();
    nextBatchSpawnAt = match.elapsed + BATCH_SPAWN_INTERVAL;
    enemy = spawnQueued();
  } else if (!rosterMatchMode && world.enemies.length < 460) {
    enemy = fillEnemyBudget(dt);
  }
  if (enemy) {
    // 血量额度负责长期速率，每次成功刷怪之间也要留出时间。
    const smallestHp = ET.cross.hp * enemyHpScale();
    nextEnemySpawnAt = match.elapsed + Math.min(0.12, smallestHp * 30 / enemySpawnBudget().limit);
  }
}
function timelineEventAt(m) {
  return TIMELINE[m] || (match.mode === 'endless' && m >= TIMELINE.length ? [['task'], ['relic'], ['rush']][m % 3] : null);
}
// 每 30 秒一个事件：新怪物登场、任务、地图遗物、期中考、考前冲刺
function minuteEvent(m) {
  const E = timelineEventAt(m);
  if (!E) return;
  if (netGuest() && (E[0] === 'task' || E[0] === 'relic')) return;
  sfx('event');
  const k = E[0], ringSpawn = (type, n, rad = 12) => {
    const origin = netGuest() ? null : netTarget();
    if (!origin) return;
    for (let q = 0; q < n; q++) {
      const a = q / n * TAU + rnd(0, 0.3);
      const x = clamp(origin.x + Math.cos(a) * rad, -HX + 0.6, HX - 0.6);
      const z = clamp(origin.z + Math.sin(a) * rad, -HZ + 0.6, HZ - 0.6);
      queuedEnemySpawns.push(() => spawn(type, x, z));
    }
  };
  if (k === 'mon') { const type = E[1]; monsterArrival(type); ringSpawn(type, isProjectileEnemy(type) ? 3 : type === 'bomber' ? 1 : type === 'mole' ? 2 : type === 'snail' || type === 'phone' ? 5 : 10, type === 'bomber' ? 9 : 12); }
  else if (k === 'task') { if (!world.task) startTask(); else spawnAltar(); }
  else if (k === 'relic') spawnAltar();
  else if (k === 'elite') { banner('期中考', '两只 DDL 沙漏人，打倒有机会掉宝箱', illustration('mons', 'hourglass')); if (!netGuest()) for (let i = 0; i < 2; i++) queuedEnemySpawns.push(() => spawnNear('hourglass', 12, 15)); }
  else if (k === 'rush') { banner('考前冲刺', '怪物接连赶来'); for (const t of SPAWN_TABLE) if (match.elapsed >= t[1] && t[0] !== 'bomber') ringSpawn(t[0], isProjectileEnemy(t[0]) || t[0] === 'mole' ? 2 : 5, rnd(11, 14)); ringSpawn('bomber', 2, 10); }
}
function nextEventText() {
  const m = Math.floor(match.elapsed / EVT) + 1, left = m * EVT - match.elapsed;
  if (match.nextBoss <= m * EVT) return `下一个：期末 Boss ${fmt(Math.max(0, match.nextBoss - match.elapsed))}`;
  const E = timelineEventAt(m);
  return E ? `下一个：${EV_NAME[E[0]]} ${fmt(left)}` : `${MODES[match.mode].name} · ${DF().name}`;
}
const bossAttacks = createBossAttacks({ spawn, hurtPlayer });
const {
  bossBlastFx, updateBossHazards, bossRush, castBossAttack, updateBossMissile, bossPullPhase, drawBossHazards,
} = bossAttacks;

function updateMatch(dt) {
  if (!rosterMatchMode && !pickupPreview) {
    achClock += dt; if (achClock > 0.5) { achClock = 0; checkAch(true); }
  }
  match.elapsed += dt;
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  if (joy) { mx = joy.dx; mz = joy.dy; }
  if (rosterMatchMode) [mx, mz] = rosterInput();
  if (match.phase !== 'play') mx = mz = 0;
  if (player.ghost && match.network && match.network.on) netGhostStep(dt);
  const L = Math.hypot(mx, mz); if (L > 1) { mx /= L; mz /= L; }
  const wx = mx, wz = mz; // The campus is north-up.
  player.slowT -= dt; player.iframe -= dt;
  if (!player.ghost && player.hp > 0 && player.hp < player.maxHp * 0.25) sfx('heartbeat');
  const pullPhase = bossPullPhase();
  const pullX = world.boss ? world.boss.x - player.x : 0, pullZ = world.boss ? world.boss.z - player.z : 0;
  const pullDistance = Math.hypot(pullX, pullZ);
  const pulled = !player.ghost && player.hp > 0 && pullPhase >= 0 && pullPhase < BOSS_PULL_DURATION &&
    pullDistance < BOSS_PULL_RADIUS && !lineBlocked(player.x, player.z, world.boss.x, world.boss.z);
  const spd = player.speed * (1 + player.st.speed) * (A('merit') && player.hp > player.maxHp * 0.8 ? 1.1 : 1) * (player.slowT > 0 ? 0.7 : 1) * (pulled ? 0.65 : 1);
  player.vx += (wx * spd - player.vx) * Math.min(1, dt * 14); player.vz += (wz * spd - player.vz) * Math.min(1, dt * 14);
  const pullStep = pulled ? Math.min(pullDistance, 2.8 * dt) / (pullDistance || 1) : 0;
  const fromX = player.x, fromZ = player.z;
  player.x += player.vx * dt + pullX * pullStep;
  player.z += player.vz * dt + pullZ * pullStep;
  pushOutProps(player, campusStudentRadius);
  const sp = Math.hypot(player.vx, player.vz); player.moving = clamp(sp / 3, 0, 1); player.ph += sp * dt * 2.6;
  if (sp > 0.5) { const ty = Math.atan2(player.vx, player.vz); let d = ty - player.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); player.yaw += d * Math.min(1, dt * 12); }
  advanceScholar(player, Math.hypot(player.x - fromX, player.z - fromZ), player.yaw, dt, PLAYER_SPEED, wx * spd * dt);
  player.spinT = Math.max(0, player.spinT - dt * 5); player.hit = Math.max(0, player.hit - dt * 5);
  player.stepAcc += sp * dt; if (player.stepAcc > 0.5) { player.stepAcc = 0; player.stepSide *= -1; footprint(player.x, player.z, player.yaw, player.stepSide); }
  if (!player.ghost) restoreHealth(player, player.st.regen * dt);
  if (match.network?.on && !player.ghost) sockSupport(player, remoteSockAuras(), dt);
  if (!player.ghost) flushHealFeedback(player);

  if (rosterMatchMode) {
    if (queuedEnemySpawns.length) spawnScheduledEnemy(dt);
    return;
  }
  if (pickupPreview) return;
  if (!match.network || !match.network.on || match.network.host) {
  if (match.elapsed >= nextBats && !world.boss) {
    const origin = netTarget();
    nextBats += 25;
    if (origin) {
      const a = Math.random() * TAU;
      for (let k = 0; k < 7; k++) {
        const x = clamp(origin.x + Math.cos(a) * 15 + rnd(-1.5, 1.5), -HX + 0.6, HX - 0.6);
        const z = clamp(origin.z + Math.sin(a) * 15 + rnd(-1.5, 1.5), -HZ + 0.6, HZ - 0.6);
        queuedEnemySpawns.push(() => {
          const bat = spawn('bat', x, z);
          if (bat) bat.spawn = 0;
          return bat;
        });
      }
    }
  }
  world.portalTime += dt; if (world.portalTime >= (match.elapsed < 20 ? 20 : 7) && !world.boss) { world.portalTime = 0; if (!ev.portal) { ev.portal = true; banner('传送门开启', '八个传送门轮流出怪，每波一队'); } portalWave(); }
  }
  const minute = Math.floor(match.elapsed / EVT);
  if (minute > 0 && !ev['m' + minute] && !world.boss && match.elapsed < match.nextBoss) { ev['m' + minute] = true; minuteEvent(minute); }
  if (!match.network || !match.network.on || match.network.host) {
  if (match.elapsed >= GIANT_T && !ev.giant) {
    ev.giant = true;
    banner('大块头来了', '个头很大的怪会挤占你的走位空间');
    for (const type of ['sleepy', 'cross', 'sleepy']) queuedEnemySpawns.push(() => spawnNear(type, 11, 14, true));
    feedback.shake = Math.max(feedback.shake, 0.3);
  }
  if (match.elapsed >= nextElite && !world.boss) {
    nextElite += DF().elite * 1.8;
    queuedEnemySpawns.push(() => spawnNear('hourglass', 12, 15));
    banner('DDL 沙漏人', '打倒它有机会掉宝箱', illustration('mons', 'hourglass'));
  }
  if (!world.boss && match.elapsed >= match.nextBoss - 10 && match.elapsed < match.nextBoss && !ev['warn' + match.nextBoss]) { ev['warn' + match.nextBoss] = true; const k = nextBossKind(); banner(BOSSES[k].name, '还有 10 秒', illustration('mons', k)); }
  if (match.elapsed >= match.nextBoss && !world.boss) {
    const enemy = spawnNear('boss', 12, 14);
    if (enemy) {
      $('bossBar').hidden = false; $('hud').classList.add('boss'); feedback.shake = 0.5;
      const name = BOSSES[enemy.kind].name;
      banner(bossCount ? `${name} · 第 ${bossCount + 1} 个` : name, '', illustration('mons', enemy.kind));
      match.nextBoss = Infinity;
      queuedEnemySpawns.length = 0;
      if (world.task) endTask(false);
    }
  }
  spawnScheduledEnemy(dt);
  }
}

// 联机暂停时世界照走，自己不挨打，也不出手
const attackPaused = () => !!match.network?.on && match.phase === 'paused';
function update(dt) {
  if (skillDemoMode) {
    match.elapsed += dt;
    player.spinT = Math.max(0, player.spinT - dt * 5);
  } else {
    updateMatch(dt);
  }
  buildGrid(); if (!player.ghost && !attackPaused()) { fire(dt); CW = null; updateSummons(dt); } CW = null; if (netGuest()) netTaskTick(dt); else updateTask(dt);
  if (match.network?.on && match.network.host) {
    for (const aura of remoteSockAuras()) {
      query(aura.x, aura.z, aura.radius, (enemy) => { enemy.sockSlow = 1; });
    }
  }
  if (demoSockAlly) {
    sockSupport(demoSockAlly, [{ x: player.x, z: player.z, radius: sockAuraRadius() }], dt);
    flushHealFeedback(demoSockAlly);
  }
  // 尺子回旋
  CW = 'spin';
  if (player.weapons.spin && !attackPaused()) {
    const s = ws('spin'), evo = player.evo.spin, n = s.n * (evo ? 2 : 1), rr = s.rad * area('melee') * (evo ? 1.3 : 1);
    const hitInterval = Math.max(0.3, 0.95 * TAU / (n * spinAngularSpeed(s, evo)));
    for (let i = 0; i < n; i++) {
      const [x, z] = spinPos(i, n, s, rr, evo);
      query(x, z, 0.6, (e) => { if (e.spinCd > 0) return; e.spinCd = hitInterval; hitEnemy(e, s.dmg, 0, 0, 'melee'); spark(e.x, 0.6, e.z, ecRand('spin') ?? 0xffd84d, 4, 3, 0.25, 0.2);
        if (player.duos.boomer && Math.random() < 0.35) shoot('pencilP', x, 0.7, z, Math.atan2(x - player.x, z - player.z), 16, 0.8, 10 + 4 * W('pencil'), 'ranged', { pierce: 1 }); });
    }
  }
  // 地上的法阵、湿地板、爆炸
  CW = 'coffee';
  for (const c of cups) {
    c.t += dt / 0.5; if (c.t < 1) { if (c.t > 0 && Math.random() < dt * 40) puff('coffee', c.x0 + (c.x - c.x0) * c.t, 0.9 + Math.sin(c.t * PI) * 3, c.z0 + (c.z - c.z0) * c.t, 1, 0.5, 0.32, 0.4); continue; } c.done = true; sfx('coffeeLand'); const CX = player.sp.coffee || {};
    elemBurst('coffee', c.x, c.z, c.rad); hitStar(c.x, c.z, EC('coffee') ?? 0xffd9a0, c.rad * 1.1, 0.4); spark(c.x, 0.4, c.z, EC('coffee') ?? 0xe0a060, 14, c.rad * 2.2, 0.4, 0.45, 8); ringFx(c.x, c.z, c.rad, EC('coffee') ?? 0xc08040, 0.4); burst(c.x, 0.3, c.z, 0x5a3418, 20, c.rad * 2, 0.35, 0.5, 9); ringMark(c.x, c.z, c.rad * 0.9, 'rgba(45,25,10,.35)', 5); feedback.shake = Math.max(feedback.shake, 0.05);
    query(c.x, c.z, c.rad, (e) => { e.slow = 2; hitEnemy(e, c.dmg, 0, 0, 'magic'); });
    if (pools.length >= POOL_MAX) pools.shift(); pools.push({ x: c.x, z: c.z, rad: c.rad, life: (c.evo ? 5 : 3.2) + (CX.long ? 2.5 : 0), max: (c.evo ? 5 : 3.2) + (CX.long ? 2.5 : 0), dmg: c.dmg * 0.4 * (1 + 0.1 * R('laundry')), tick: 0, zap: !!player.duos.zapcafe, pull: (c.evo ? 3.5 : 1.2) * (CX.pull ? 2.6 : 1) });
  }
  cups = cups.filter((c) => !c.done);
  for (const p of pools) {
    p.life -= dt; p.tick -= dt;
    if (p.tick <= 0) { p.tick = 0.3; query(p.x, p.z, p.rad, (e, dx, dz) => { e.slow = 0.5; if (p.pull && e.type !== 'boss') { const L = Math.hypot(dx, dz) || 1; e.kx -= dx / L * p.pull; e.kz -= dz / L * p.pull; } hitEnemy(e, p.dmg, 0, 0, 'magic', { noCrit: true }); });
      if (p.zap) { const e = nearest(p.x + rnd(-p.rad, p.rad), p.z + rnd(-p.rad, p.rad), p.rad); if (e) { zap([{ x: p.x, y: 0.3, z: p.z }, { x: e.x, y: 0.5, z: e.z }], 0x4aa8ff, 0.12, 0.3); hitEnemy(e, p.dmg * 2, 0, 0, 'magic'); } } }
  }
  for (let i = pools.length - 1; i >= 0; i--) if (pools[i].life <= 0) pools.splice(i, 1);
  CW = 'mop';
  for (const w of world.wet) w.life -= dt;
  world.wet = world.wet.filter((w) => w.life > 0);
  if (world.wet.length && match.elapsed >= nextWetTickAt) {
    nextWetTickAt = match.elapsed + WET_TICK_INTERVAL;
    const damageByEnemy = new Map(), cleanup = player.duos.cleanup, slip = SPX('mop', 'slip');
    for (const w of world.wet) {
      query(w.x, w.z, w.r, (e) => {
        damageByEnemy.set(e, Math.max(damageByEnemy.get(e) || 0, w.dmg));
      });
      if (cleanup && Math.random() < 0.5) spark(w.x, 0.3, w.z, 0x9be0fa, 2, 1, 0.35, 0.8, -0.5);
    }
    for (const [e, damage] of damageByEnemy) {
      if (e.dead) continue;
      e.slow = Math.max(e.slow, 0.5);
      hitEnemy(e, damage + (cleanup ? 6 : 0), 0, 0, 'melee', { noCrit: true });
      if (Math.random() < 0.5) spark(e.x, 0.25, e.z, ecRand('mop') ?? 0xbfe6ff, 2, 1, 0.35, 0.3, 6);
      if (slip && e.type !== 'boss' && Math.random() < 0.1) {
        e.frz = Math.max(e.frz || 0, 0.6);
        dmgNum(e.x, e.z, '滑倒', 'tag', 1.6);
      }
    }
  }
  CW = null;
  for (const b of blasts) { b.t -= dt; if (b.t <= 0) explodeAt(b.x, b.z); }
  blasts = blasts.filter((b) => b.t > 0);
  // 拖鞋：飞出去，再飞回来
  const bornS = [];
  CW = 'slipper';
  for (const sl of slippers) {
    if (Math.random() < dt * (EC('slipper') != null ? 40 : 26)) puff('slipper', sl.x, 0.8, sl.z, 1, 0.6, 0.34, 0.35);
    sl.t += dt; sl.spinA += dt * 18;
    if (sl.out && !sl.hd && !sl.small && sl.t > 0.42 && SPX('slipper', 'hover')) { sl.hd = 1; sl.hov = 1; sl.sv = [sl.vx, sl.vz]; sl.vx = sl.vz = 0; }
    if (sl.hov > 0) { sl.hov -= dt; sl.t -= dt; sl.ht = (sl.ht || 0) - dt; if (sl.ht <= 0) { sl.ht = 0.25; sl.hit = new Set(); ringFx(sl.x, sl.z, 1.2, EC('slipper') ?? 0xff9a7a, 0.2, 0.6); } if (sl.hov <= 0) { sl.vx = sl.sv[0]; sl.vz = sl.sv[1]; } }
    if (sl.out && !(sl.hov > 0) && sl.t > (sl.small ? 0.3 : 0.42)) { sl.out = false; sl.hit = new Set(); if (SPX('slipper', 'ret')) sl.dmg *= 2; if (sl.evo && !sl.small) for (const da of [-0.7, 0.7]) { const a = Math.atan2(sl.vx, sl.vz) + da; bornS.push({ x: sl.x, z: sl.z, vx: Math.sin(a) * 14, vz: Math.cos(a) * 14, t: 0, out: true, dmg: sl.dmg * 0.6, hit: new Set(), spinA: 0, evo: false, small: true }); } }
    if (!sl.out) { const dx = player.x - sl.x, dz = player.z - sl.z, Lp = Math.hypot(dx, dz) || 1; sl.vx += (dx / Lp * 20 - sl.vx) * Math.min(1, dt * 6); sl.vz += (dz / Lp * 20 - sl.vz) * Math.min(1, dt * 6); if (Lp < 0.8 || sl.t > 2.6) sl.done = true; }
    sl.x += sl.vx * dt; sl.z += sl.vz * dt;
    query(sl.x, sl.z, sl.hov > 0 ? 1.3 : SPX('slipper', 'huge') ? 1.15 : 0.6, (e) => { if (sl.hit.has(e)) return; sl.hit.add(e); const Lv = Math.hypot(sl.vx, sl.vz) || 1; hitEnemy(e, sl.dmg, sl.vx / Lv * 14, sl.vz / Lv * 14, 'ranged'); spark(e.x, 0.7, e.z, 0xff9a7a, 5, 4, 0.3, 0.3); if (Math.random() < 0.15) dmgNum(e.x, e.z, '啪！', 'tag', e.r * 2 + 1); });
  }
  slippers = slippers.filter((s) => !s.done).concat(bornS);
  // 点名册：书从天上砸下来
  CW = 'rollcall';
  for (const bk of books) {
    if (bk.done) { bk.after += dt; continue; }
    if (bk.target && !bk.target.dead) { bk.x = bk.target.x; bk.z = bk.target.z; } if (bk.t < 0.45 && Math.random() < dt * 40) puff('rollcall', bk.x + rnd(-0.3, 0.3), bk.t / 0.45 * 7 + 0.3, bk.z + rnd(-0.3, 0.3), 1, 0.5, 0.32, 0.4);
    bk.t -= dt;
    if (bk.t <= 0) {
      bk.done = true; sfx('bookSlam'); ringFx(bk.x, bk.z, 2.2, EC('rollcall') ?? 0xfff1c8, 0.3); hitStar(bk.x, bk.z, EC('rollcall') ?? 0xfff1c8, 3, 0.5); ripple(bk.x, bk.z, 0.8); feedback.shake = Math.max(feedback.shake, 0.15); dust(bk.x, bk.z, 16, 5); puff('rollcall', bk.x, 0.4, bk.z, 18, 5, 0.36, 0.45);
      query(bk.x, bk.z, 1.3, (o) => hitEnemy(o, bk.dmg * (o.type === 'boss' || o.type === 'hourglass' ? 2 : 1), 0, 0, 'magic'));
      { const X = player.sp.rollcall || {}; elemBurst('rollcall', bk.x, bk.z, 1.6);
        if (X.fear) { ringFx(bk.x, bk.z, 3.2, 0xffffff, 0.3, 0.7); query(bk.x, bk.z, 3.2, (o) => { if (o.type !== 'boss') o.frz = Math.max(o.frz || 0, 1); }); }
        if (X.again && !bk.re && bk.target && !bk.target.dead) books.push({ x: bk.x, z: bk.z, target: bk.target, t: 1.45, dmg: bk.dmg * 0.9, evo: bk.evo, done: false, after: 0, re: true });
        if (X.next && bk.target && bk.target.dead && (bk.ch || 0) < 3 && rollCall(1, bk.dmg, bk.evo)) books[books.length - 1].ch = (bk.ch || 0) + 1; }
      if (bk.evo) { ringFx(bk.x, bk.z, 2.8, 0xff8a6b, 0.3); query(bk.x, bk.z, 2.8, (o, dx, dz) => { const Lb = Math.hypot(dx, dz) || 1; if (Lb > 1.3) hitEnemy(o, bk.dmg * 0.4, 0, 0, 'magic', { noCrit: true }); }); }
    }
  }
  books = books.filter((b) => !b.done || b.after < 0.5);

  CW = null;
  const chaseSpeed = enemyMoveSpeed();
  const touchingDps = [];
  let contactSource = null;
  function addContact(enemy) {
    touchingDps.push(enemy.dps);
    if (!contactSource || enemy.dps > contactSource.dps) contactSource = enemy;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    e.hit = Math.max(0, e.hit - dt * 7); e.slow -= dt; e.spinCd = (e.spinCd || 0) - dt; e.stink -= dt;
    if (e.sockSlow > 0) e.sockSlow -= dt;
    if (burning(e)) {
      const damage = tickBurn(e, dt);
      if (damage > 0) {
        match.run.dmg += Math.max(0, Math.min(damage, e.hp)); e.hp -= damage;
        dmgNum(e.x, e.z, damage, 'burn', e.r * 2 + 0.3, e);
        spark(e.x, e.r + 0.4, e.z, 0xff7a2a, 3, 1, 0.35, 0.5, -2);
        if (e.hp <= 0) { killEnemy(e, 'magic'); continue; }
      }
    }
    e.acid -= dt; if (e.strongAcid > 0) e.strongAcid -= dt; e.brittle -= dt; e.chill = (e.chill || 0) - dt; if (e.shock > 0) e.shock -= dt;
    if (burning(e) && Math.random() < dt * 10) spark(e.x + rnd(-0.3, 0.3), e.r + 0.5, e.z + rnd(-0.3, 0.3), Math.random() < 0.5 ? 0xff7a2a : 0xffd23f, 1, 1.2, 0.46, 0.45, -4);
    if (e.acid > 0 && Math.random() < dt * 8) { spark(e.x + rnd(-0.4, 0.4), e.r + 0.7, e.z + rnd(-0.4, 0.4), 0x9be03a, 1, 0.6, 0.42, 0.5, 5); if (Math.random() < 0.2) blot(e.x + rnd(-0.3, 0.3), e.z + rnd(-0.3, 0.3), 0.22, 'rgba(120,190,40,.4)'); }
    if (e.chill > 0 && Math.random() < dt * 6) spark(e.x + rnd(-0.4, 0.4), e.r + 0.8, e.z + rnd(-0.4, 0.4), 0xd8f2ff, 1, 0.5, 0.32, 0.6, 2);
    if (e.fb > 0) {
      const step = Math.min(e.fb, dt), damage = e.fbDps * step;
      e.fb -= step;
      match.run.dmg += Math.max(0, Math.min(damage, e.hp));
      e.hp -= damage;
      if (Math.random() < dt * 3) spark(e.x, e.r + 0.4, e.z, 0x9fe0ff, 1, 1, 0.3, 0.5, -1);
      if (e.hp <= 0) { killEnemy(e, ''); continue; }
    }
    if (e.type === 'bossMissile') {
      if (netGuest()) netMirrorStep(e, dt);
      else updateBossMissile(e, dt);
      continue;
    }
    if (match.network && match.network.on && !match.network.host) {
      netMirrorStep(e, dt);
      if (e.frz > 0) { e.frz -= dt; continue; }
      if (!e.inv && !player.ghost && e.spawn <= 0 && Math.hypot(player.x - e.x, player.z - e.z) < e.r + 0.45) addContact(e);
      continue;
    }
    if (e.frz > 0) { e.frz -= dt; e.moving = 0; continue; }
    if (e.spawn > 0) { e.spawn -= dt * 1.7; if (Math.random() < 0.3 && !e.fly) dust(e.x, e.z, 2, 2); if (e.spawn > 0) continue; }
    const tg = netTarget(e);
    if (!tg) { e.moving = 0; continue; }
    const pdx = tg.x - e.x, pdz = tg.z - e.z, pd = Math.hypot(pdx, pdz) || 1;
    const localDistance = player.ghost || player.hp <= 0 ? Infinity : tg === player ? pd : Math.hypot(player.x - e.x, player.z - e.z);
    // 橡皮鸭会把附近的怪吸引过去（大魔王不吃这一套）
    let pursuit = tg;
    if (ducks.length && e.type !== 'boss') { let bd = SPX('duck', 'lure') ? 196 : 81; for (const dk of ducks) { const q = (dk.x - e.x) ** 2 + (dk.z - e.z) ** 2; if (q < bd) { bd = q; pursuit = dk; } } }
    const { x: tx, z: tz } = pursuit;
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz) || 1;
    const sockSlowed = e.sockSlow > 0;
    let s = (e.demoSpeed ?? chaseSpeed) * (!sockSlowed && e.slow > 0 ? 0.45 : 1), ux = dx / d, uz = dz / d;
    const followingPath = !rosterMatchMode && !e.fly && (regionOf(e.x, e.z) !== regionOf(tx, tz) || (d > 2.5 && lineBlocked(e.x, e.z, tx, tz))) && flowDir(e, pursuit);
    if (followingPath) { ux = FD[0]; uz = FD[1]; }
    const scriptedTravel = e.dash > 0 || e.rushT > 0 || e.leap || e.inv;
    e.cdA -= dt;
    switch (e.type) {
      case 'sleepy': if (e.sleep > 0) { e.sleep -= dt; s = 0; if (Math.random() < 0.02) burst(e.x, 1.2, e.z, 0x9a8cff, 1, 0.5, 0.25, 1.2, -1); } else if (e.cdA <= 0) { e.cdA = rnd(5, 9); e.sleep = 1.2; } break;
      case 'bat': {
        const w = Math.sin(match.realTime * 5 + e.seed * 20) * 0.8;
        const norm = Math.hypot(1, w);
        const sideX = ux - uz * w;
        uz = (uz + ux * w) / norm;
        ux = sideX / norm;
        break;
      }
      case 'clock':
        if (e.dash > 0) { e.dash -= dt; ux = e.dx; uz = e.dz; s = 10; if (Math.random() < 0.5) dust(e.x, e.z, 1, 1); }
        else if (e.ringing > 0) { e.ringing -= dt; s = 0; if (e.ringing <= 0) { e.dash = 0.45; e.dx = ux; e.dz = uz; } }
        else if (e.cdA <= 0 && d < 9) { e.cdA = 3.5; e.ringing = 0.7; dmgNum(e.x, e.z, '叮铃!', 'tag', 1.6); }
        break;
      case 'ghost':
        if (pd < 6) { ux = -pdx / pd; uz = -pdz / pd; s *= 0.6; }
        if (e.cdA <= 0 && pd < 12) {
          const speed = 5.6;
          e.cdA = 2.6;
          world.enemyShots.push({ x: e.x, y: 1.0, z: e.z, vx: pdx / pd * speed, vz: pdz / pd * speed, life: 2.2, source: e.type });
        }
        break;
      case 'phone': if (localDistance < 4) { player.slowT = 0.3; if (Math.random() < 0.02) dmgNum(player.x, player.z, '分心', 'tag', 2.2); } break;
      case 'snail': if (Math.random() < dt * 3) blot(e.x, e.z, 0.5, 'rgba(90,140,80,.4)'); break;
      case 'bomber':
        if (e.fuse > 0) {
          s = 0; e.fuse -= dt; const fk = 1 - e.fuse / (e.fuseMax || FUSE); e.warn = (match.realTime * (5 + fk * 16)) % 1 < 0.5 ? 0.85 : 0.1;
          if (Math.random() < 0.6) spark(e.x + rnd(-0.4, 0.4), 2.6, e.z + rnd(-0.4, 0.4), 0xffd84d, 1, 3, 0.35, 0.3, -1);
          if (e.fuse <= 0) { e.fuse = -1; killEnemy(e, ''); continue; }
        } else if (pd < 3.2) { e.fuse = e.fuseMax = FUSE; dmgNum(e.x, e.z, '要炸了！', 'tag', 3.6); ripple(e.x, e.z, 0.5); }
        break;
      case 'chalk':
        if (e.aim > 0) {
          s = 0;
          e.aim -= dt;
          if (e.aim <= 0) {
            const speed = 9.1;
            world.enemyShots.push({ x: e.x + e.ax * 0.5, y: 0.9, z: e.z + e.az * 0.5, vx: e.ax * speed, vz: e.az * speed, life: 1.5, rig: 'chalkP', dmg: 10, source: e.type });
            e.cdA = 2.6;
            spark(e.x + e.ax * 0.5, 0.9, e.z + e.az * 0.5, 0xffffff, 6, 3, 0.3, 0.2, 0);
          }
        }
        else if (pd < 5) { ux = -pdx / pd; uz = -pdz / pd; }
        else if (pd < 10.5) { if (pd < 8.5) s = 0; if (e.cdA <= 0) { e.aim = 0.75; e.ax = pdx / pd; e.az = pdz / pd; zap([{ x: e.x, y: 0.9, z: e.z }, { x: e.x + e.ax * 11, y: 0.9, z: e.z + e.az * 11 }], 0xff4a4a, 0.75, 0); } }
        break;
      case 'mole':
        if (e.ms === 'wind') { s = 0; e.pop -= dt; if (Math.random() < dt * 30) dust(e.x, e.z, 1, 2.5); if (e.pop <= 0) { e.ms = 'dig'; e.inv = true; e.ut = 1.5; dust(e.x, e.z, 16, 4); blot(e.x, e.z, 0.6, 'rgba(120,80,50,.22)'); } }
        else if (e.ms === 'dig') {
          s = 6.5; e.ut -= dt; if (Math.random() < dt * 30) dust(e.x, e.z, 1, 1.5); if (Math.random() < dt * 12) blot(e.x, e.z, 0.32, 'rgba(120,80,50,.16)');
          if (pd < 1.1 || e.ut <= 0) { e.ms = 'pop'; e.pop = 0.65; ringFx(e.x, e.z, 1.7, 0xffb04a, 0.65, 0.8); ringFx(e.x, e.z, 1.7, 0xff5a4a, 0.3, 0.6); }
        } else if (e.ms === 'pop') {
          s = 0; e.pop -= dt;
          if (e.pop <= 0) { e.inv = false; e.ms = 'dizzy'; e.dz = 2.4; e.up = 4; dust(e.x, e.z, 22, 6); ripple(e.x, e.z, 0.6); feedback.shake = Math.max(feedback.shake, 0.12); if (localDistance < 1.6) hurtPlayer(11 * DF().dmg * tDmg(), e.type); }
        } else if (e.ms === 'dizzy') {
          s = 0; e.dz -= dt; e.up -= dt; if (Math.random() < dt * 9) { const a = match.realTime * 6 + Math.random(); spark(e.x + Math.cos(a) * 0.5, e.r * 2 + 0.55, e.z + Math.sin(a) * 0.5, 0xffe07a, 1, 0.3, 0.3, 0.45, 0); }
          if (e.dz <= 0) { e.ms = 'walk'; e.mcd = 8; }
        } else { e.up = 0; e.mcd -= dt; if (e.mcd <= 0 && pd < 8.5 && pd > 2 && regionOf(e.x, e.z) === regionOf(tg.x, tg.z)) { e.ms = 'wind'; e.pop = 0.7; ringFx(e.x, e.z, 1.2, 0xffb04a, 0.7, 0.7); dmgNum(e.x, e.z, '！', 'tag', e.r * 2 + 1); } }
        break;
      case 'boss':
        if (!e.enraged && DF().enrage && e.hp < e.maxHp * 0.5) {
          e.enraged = true; banner(`${BOSSES[e.kind].name}发怒了`, '攻击更快，招式更多'); feedback.shake = 0.6; feedback.chroma = 0.8;
          ripple(e.x, e.z, 2); spark(e.x, 2, e.z, 0xff3a4a, 90, 9, 0.4, 0.9);
        }
        while (e.q && e.q.length && e.q[0].at <= match.elapsed) e.q.shift().fn();
        if (e.leap) {
          const k = clamp((match.elapsed - e.leap.t0) / (e.leap.t1 - e.leap.t0), 0, 1), q = k * k * (3 - 2 * k);
          e.x = e.leap.x0 + (e.leap.x1 - e.leap.x0) * q; e.z = e.leap.z0 + (e.leap.z1 - e.leap.z0) * q; s = 0;
          if (k >= 1) e.leap = null;
        } else if (match.elapsed < (e.hold || 0)) s = 0;
        if (e.rushW > 0) {
          e.rushW -= dt;
          if (Math.random() < dt * 30) dust(e.x, e.z, 2, 4);
          if (e.rushW <= 0) { sfx('rush'); e.rushT = 0.75; e.rushHit = false; feedback.shake = Math.max(feedback.shake, 0.3); }
        } else if (e.rushT > 0) {
          e.rushT -= dt; s = 17; ux = e.ax; uz = e.az; dust(e.x, e.z, 3, 5);
          if (!e.rushHit && localDistance < e.r + 1) { e.rushHit = true; hurtPlayer(34 * DF().dmg * tDmg(), e.type); }
          if (e.rushT <= 0 && e.rushN > 0) {
            const t2 = netTarget(e) || player, L2 = Math.hypot(t2.x - e.x, t2.z - e.z) || 1;
            e.rushN--; e.atkN++; e.rushHit = false; bossRush(e, (t2.x - e.x) / L2, (t2.z - e.z) / L2, 0.5);
          }
        } else if (e.slam > 0) {
          e.slam -= dt; tele.visible = true; tele.position.set(e.x, 0.05, e.z);
          tele.scale.setScalar(6.8 * (1 - e.slam / 0.9) + 0.5);
          tele.material.opacity = 0.15 + 0.25 * (1 - e.slam / 0.9);
          if (e.slam <= 0) {
            sfx('strike');
            tele.visible = false; ripple(e.x, e.z, 1.8); feedback.shake = 0.6; feedback.chroma = 0.5;
            dust(e.x, e.z, 50, 9); ringMark(e.x, e.z, 6.2, 'rgba(20,10,5,.5)', 12);
            ringFx(e.x, e.z, 7, 0xff5a4a, 0.4);
            if (localDistance < 7.2) hurtPlayer(32 * DF().dmg * tDmg(), e.type);
          }
        } else if (e.cdA <= 0 && !e.leap && match.elapsed >= (e.hold || 0)) castBossAttack(e, pdx / pd, pdz / pd);
        break;
    }
    if (sockSlowed) s *= SOCK_ALT_SPEED;
    if (e.stun > 0) { e.stun -= dt; s = 0; }
    // Brake ordinary pursuit just inside contact range. Charges, burrowing
    // and knockback continue to use their own movement.
    if (pursuit === tg && !followingPath && !scriptedTravel && dt > 0 && ux * dx + uz * dz > 0) {
      s = Math.min(s, Math.max(0, d - (e.r + 0.36)) / dt);
    }
    let ax = ux * s, az = uz * s;
    query(e.x, e.z, e.r * 0.9, (o, ox, oz) => { if (o === e || o.fly !== e.fly) return; const L2 = Math.hypot(ox, oz) || 0.01, push = (e.r + o.r - L2) * 2.4; if (push > 0) { ax -= ox / L2 * push; az -= oz / L2 * push; } });
    e.x += (ax + e.kx) * dt; e.z += (az + e.kz) * dt; e.kx *= Math.pow(0.02, dt); e.kz *= Math.pow(0.02, dt);
    if (!e.fly) pushOutProps(e, e.type === 'boss' ? 1.75 : e.r); else clampFieldPosition(e, e.r);
    e.moving = rosterMatchMode ? clamp(s / chaseSpeed, 0, 1) : Number(s > 0); e.ph += s * dt * 3.2;
    if (localDistance < e.r + 0.45 && !e.inv) addContact(e);
  }
  updateBossHazards();
  // 贴身伤害按 0.45 秒结算一次，每次都能闪避
  // 被围住时只算伤害最高的几只，避免一下暴毙
  const touching = touchingDps.sort((a, b) => b - a).slice(0, MAX_CONTACT_ENEMIES).reduce((sum, dps) => sum + dps, 0);
  if (touching && player.iframe <= 0) { player.iframe = 0.45; contactSource.lunge = 1; hurtPlayer(touching * 0.45, contactSource.type); }
  for (const b of world.enemyShots) { b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt; if (b.life > 0 && inWall(b.x, b.z, 0.05)) { b.life = 0; burst(b.x, 1, b.z, 0xf7f4ea, 8, 3, 0.28, 0.3); dust(b.x, b.z, 3, 2); } else if (!player.ghost && player.hp > 0 && Math.hypot(b.x - player.x, b.z - player.z) < 0.6) { b.life = 0; hurtPlayer((b.dmg || 8) * DF().dmg * tDmg(), b.source); burst(b.x, 1, b.z, 0xf7f4ea, 10, 3, 0.3, 0.3); } }
  world.enemyShots = world.enemyShots.filter((b) => b.life > 0);
  if (player.hp <= 0 && !player.ghost) { player.hp = 0; player.downAt = match.realTime; burst(player.x, 0.8, player.z, 0xd8423a, 60, 7, 0.35, 0.8); if (match.network && match.network.on) netDie(); else { startDying(); return; } }

  // 我方子弹：穿透、分裂、弹射、爆炸
  const born = [];
  for (const s of shots) {
    if (s.el != null ? Math.random() < dt * 40 : WPC[s.w] && Math.random() < dt * 24) { const c = s.el ?? WPC[s.w][(Math.random() * 2) | 0]; spark(s.x + rnd(-0.1, 0.1), s.y, s.z + rnd(-0.1, 0.1), c, 1, 0.5, s.el != null ? 0.36 : 0.28, 0.35, c === ELC.fire ? -3 : c === ELC.acid ? 4 : 0); }
    s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt; s.spinA = (s.spinA || 0) + s.spin * dt;
    query(s.x, s.z, s.r, (e) => {
      if (s.life <= 0 || s.hit.has(e)) return;
      s.hit.add(e); CW = s.w; hitEnemy(e, s.dmg, s.vx * 0.12, s.vz * 0.12, s.tag);
      spark(s.x, 0.8, s.z, s.rig === 'pencilP' ? 0xffc83d : s.rig === 'staple' ? 0xdfe6ef : 0xff8fb1, 3, 3, 0.25, 0.2);
      if (s.boom) boom(s.x, s.z, 1.3, s.dmg * 0.8, 'gun', 0xff8fb1);
      if (s.split) { s.split = false; const a = Math.atan2(s.vx, s.vz), sp = Math.hypot(s.vx, s.vz); for (const da of [-0.5, 0.5]) born.push({ ...s, vx: Math.sin(a + da) * sp, vz: Math.cos(a + da) * sp, life: 0.6, dmg: s.dmg * 0.6, hit: new Set(s.hit), split: false }); }
      if (--s.pierce < 0) { if (s.bounce > 0) { const n = nearest(s.x, s.z, 7, s.hit); if (n) { s.bounce--; s.pierce = 0; const L = Math.hypot(n.x - s.x, n.z - s.z) || 1, sp = Math.hypot(s.vx, s.vz); s.vx = (n.x - s.x) / L * sp; s.vz = (n.z - s.z) / L * sp; s.life = 0.8; return; } } s.life = 0; }
    });
  }
  shots = shots.filter((s) => s.life > 0).concat(born);
  CW = 'plane';
  const bornP = [], PX = player.sp.plane || {};
  for (const p of planes) {
    if (Math.random() < dt * (EC('plane') != null ? 45 : 28)) puff('plane', p.x, p.y, p.z, 1, 0.4, 0.3, 0.4);
    p.life -= dt;
    if (!p.target || p.target.dead) p.target = nearest(p.x, p.z, 12, p.hit);
    if (p.target) { const ty = Math.atan2(p.target.x - p.x, p.target.z - p.z); let dd = ty - p.yaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); p.yaw += clamp(dd, -5 * dt, 5 * dt); }
    p.sp = Math.min(15, p.sp + dt * 10); p.x += Math.sin(p.yaw) * p.sp * dt; p.z += Math.cos(p.yaw) * p.sp * dt;
    query(p.x, p.z, 0.3, (e) => { if (p.life <= 0 || p.hit.has(e)) return; p.hit.add(e); hitEnemy(e, p.dmg, 0, 0, 'ranged'); spark(p.x, 0.8, p.z, ecRand('plane') ?? 0xffffff, 8, 4, 0.3, 0.3); if (PX.bomb) boom(p.x, p.z, 1.6, p.dmg * 0.5, 'ranged', EC('plane') ?? 0xbfe0ff, true, 0.4);
      if (PX.split && !p.small) for (const da of [-0.9, 0.9]) bornP.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw + da, sp: 9, life: 1.8, dmg: p.dmg * 0.5, target: null, pierce: 0, hit: new Set(p.hit), small: true });
      if (--p.pierce < 0) p.life = 0; else p.target = null; });
  }
  planes = planes.filter((p) => p.life > 0).concat(bornP); CW = null;
  if (isolatedDemo) {
    world.enemies = world.enemies.filter((e) => !e.dead);
    return;
  }
  for (const g of world.gems) { const dx = player.x - g.x, dz = player.z - g.z, d = Math.hypot(dx, dz) || 0.01; if (d < player.magnet) g.pull = true; if (g.pull) { g.s = Math.min(g.s + dt * 40, g.vac ? 48 : 22); g.x += dx / d * g.s * dt; g.z += dz / d * g.s * dt; } if (d < 0.6) { g.got = true; gemSound(g.v); netXp(g, g.v * (1 + player.st.xp) * (A('grant') ? 1.3 : 1)); } }
  world.gems = world.gems.filter((g) => !g.got);
  // 联机：经验条全队共用，只有房主算升级，然后让所有人一起选
  if (!netGuest()) while (player.xp >= player.need) { player.xp -= player.need; player.lvl++; player.need = Math.round(3 + player.lvl * 2 + 0.2 * Math.pow(player.lvl, 2.25)); if (match.network && match.network.on) match.network.lvQ++; else match.pendingLevels++; }
  if (match.network && match.network.on) { if (match.network.host) netPickups(); }
  else if (match.phase === 'play') for (const c of world.chests) if (Math.hypot(player.x - c.x, player.z - c.z) < 1.3) { world.chests = world.chests.filter((q) => q !== c); openChest(c); break; }
  for (const d of drops) if (Math.hypot(player.x - d.x, player.z - d.z) < 1.1) { d.got = true; sfx('magnet'); for (const g of world.gems) { g.pull = true; g.vac = true; } ringFx(player.x, player.z, 9, 0x7fe0ff, 0.6); ripple(player.x, player.z, 1.2); banner('知识吸取', '全场经验都飞过来了'); }
  drops = drops.filter((d) => !d.got);
  for (const g of gifts) g.t += dt;
  gifts = gifts.filter((g) => g.t <= 40);
  if (match.phase === 'play') {
    const gift = gifts.findIndex((g) => Math.hypot(player.x - g.x, player.z - g.z) < 1.1);
    if (gift !== -1) {
      const [pickup] = gifts.splice(gift, 1);
      openChest({ relic: pickup.id });
    }
  }
  for (const a of world.altars) { a.age += dt; if (match.phase === 'play' && !(match.network && match.network.on) && Math.hypot(player.x - a.x, player.z - a.z) < 1.6) { world.altars = world.altars.filter((q) => q !== a); showArts(); break; } }
  if (A('bell')) { bellT -= dt; if (bellT <= 0) { bellT = 30; for (const g of world.gems) { g.pull = true; g.vac = 1; } dmgNum(player.x, player.z, '叮铃铃', 'tag', 2.6); ringFx(player.x, player.z, 10, 0xffd23d, 0.5); } }
  if (A('warmer') && !player.ghost && !attackPaused()) { warmT -= dt; if (warmT <= 0) { warmT = 0.5; const v = (5 + player.lvl) * dmgMul(''), cw = CW; CW = null; query(player.x, player.z, 4, (o) => { hitEnemy(o, v, 0, 0, '', { noCrit: true }); applyBurn(o, v); }); CW = cw; ringFx(player.x, player.z, 4, 0xff8a3a, 0.35, 0.35); } }
  if (A('watch') && !player.ghost && !attackPaused()) { watchT -= dt; if (watchT <= 0) { watchT = 12; for (const e of world.enemies) if (e.type !== 'boss' && !e.inv) e.frz = 1.5; ringFx(player.x, player.z, 12, 0x9fe0ff, 0.6); dmgNum(player.x, player.z, '时停！', 'tag', 2.6); } }
  if (A('bubble')) { if (!player.shield) { shieldT -= dt; if (shieldT <= 0) { player.shield = true; spark(player.x, 1, player.z, 0x9fe0ff, 20, 3, 0.3, 0.6, 0); } } else if (Math.random() < 0.4) spark(player.x + Math.cos(match.realTime * 5) * 0.8, 0.9, player.z + Math.sin(match.realTime * 5) * 0.8, 0x9fe0ff, 1, 0.2, 0.3, 0.4, 0); }
  world.enemies = world.enemies.filter((e) => !e.dead);
  if (match.pendingLevels > 0 && match.phase === 'play' && !(match.network && match.network.on)) showLevelUp();
}

const STILL = { ph: 0, hit: 0, seed: 0, moving: 0 };

let fireClock = 0, previewTeam = null;
/* 开始界面：每个同学各演各的小动作（挥手、伸懒腰、东张西望、跳起来欢呼、耍一下武器…），
   随机错开，不再整齐地一起跳；有人欢呼时旁边的同学会跟着反应 */
const TITLE_ACTS = ['wave', 'look', 'stretch', 'cheer', 'swing', 'flourish', 'proud', 'look', 'wave', 'double'];
const TITLE_LEN = { wave: 1.7, look: 2.2, stretch: 1.8, cheer: 1.5, double: 1.9, swing: 1.4, flourish: 1.3, startle: 1.1, proud: 1.4 };
const titleState = []; let titleSel = -1;
function titleCue(i, act, delay = 0) { const t = titleState[i]; if (!t) return; t.act = act; t.at = match.realTime + delay; t.next = t.at + TITLE_LEN[act] + rnd(1.5, 4); }
function titleActor(i, x, prep, sel, locked) {
  const t = titleState[i] ??= { act: null, at: 0, next: match.realTime + 0.6 + i * 0.37 + Math.random() * 2, last: '' };
  if (REDUCED || locked) return { act: null, at: 0, left: x > 0.4 };
  if (match.realTime >= t.next && (!prep || sel || Math.random() < 0.3)) {
    let act; do act = prep && sel ? ['swing', 'wave', 'flourish', 'cheer'][(Math.random() * 4) | 0] : TITLE_ACTS[(Math.random() * TITLE_ACTS.length) | 0]; while (act === t.last);
    t.last = act; titleCue(i, act);
    if (prep) t.next += sel ? 1.5 : 3; // 选人界面里选中的同学和讲台上的抬手动作轮流
    if (!prep && (act === 'cheer' || act === 'double')) for (const j of [i - 3, i + 3, i - 1, i + 1]) if (titleState[j] && match.realTime > titleState[j].at + 2 && Math.random() < 0.45) titleCue(j, Math.random() < 0.5 ? 'startle' : 'cheer', rnd(0.25, 0.5));
  } else if (match.realTime >= t.next) t.next = match.realTime + rnd(1, 3);
  // 屏幕左边的同学看向右边，右边的看向左边，大家都朝中间
  return { act: match.realTime >= t.at ? t.act : null, at: t.at, left: prep ? false : x > 0.4 };
}
function drawMonsterArt(id, actor, x, y, z, yaw, sx, sy, pitch, roll = 0) {
  const tint = tC2.copy(WHITE);
  if (actor.hit) tint.lerp(HITC, Math.min(1, actor.hit * 1.2));
  if (actor.warn) tint.lerp(REDC, actor.warn);
  if (burning(actor)) tint.lerp(ORANGE, 0.6 + 0.25 * Math.sin(match.realTime * 20));
  if (actor.frz > 0) tint.lerp(ICEC, 0.92);
  else if (actor.chill > 0) tint.lerp(ICEC, 0.72);
  if (actor.acid > 0) tint.lerp(ACIDC, 0.74 + 0.1 * Math.sin(match.realTime * 9));
  if (actor.shock > 0 && Math.sin(match.realTime * 70) > 0) tint.lerp(SHOCKC, 0.8);
  const baseSize = ET[actor.type === 'inkmini' ? 'ink' : actor.type].size;
  return monsterArt.draw(id, camera, x, y, z, yaw, sx / baseSize, sy / baseSize, tint, pitch, roll, actor.hit > 0.7, monsterPose(id, actor, match.realTime, REDUCED));
}

function drawRosterCard(id, actor, x, y, z, yaw, sx = 1, sy = sx, pitch = 0, roll = 0) {
  if (!rosterSession?.art) return false;
  const color = tC2.copy(WHITE);
  if (actor.hit) color.lerp(HITC, actor.hit > 0.7 ? 1 : actor.hit * 1.2);
  if (actor.warn) color.lerp(REDC, actor.warn);
  if (burning(actor)) color.lerp(ORANGE, 0.6 + 0.25 * Math.sin(match.realTime * 20));
  if (actor.frz > 0) color.lerp(ICEC, 0.92);
  else if (actor.chill > 0) color.lerp(ICEC, 0.72);
  if (actor.acid > 0) color.lerp(ACIDC, 0.74 + 0.1 * Math.sin(match.realTime * 9));
  if (actor.shock > 0 && Math.sin(match.realTime * 70) > 0) color.lerp(SHOCKC, 0.8);
  return rosterSession.art.draw(id, camera, x, y, z, yaw, sx, sy, color, pitch, roll, actor.hit > 0.7);
}

function drawCurrentMonster(id, actor, x, y, z, yaw, sx, sy, pitch, roll = 0) {
  if (rosterMatchMode) {
    const baseSize = ET[actor.type === 'inkmini' ? 'ink' : actor.type].size;
    return drawRosterCard(id, actor, x, y, z, yaw, sx / baseSize, sy / baseSize, pitch, roll);
  }
  return drawMonsterArt(id, actor, x, y, z, yaw, sx, sy, pitch, roll);
}

function draw(dt) {
  itemArt.begin();
  rosterSession?.art?.begin();
  const title = match.phase === 'title';
  scene.background.setHex(title ? 0xe2bf94 : 0x321c31);
  campus.group.visible = !title;
  titleRoom.visible = title && match.titleStep !== 'gacha';
  beginSceneFrame(title);
  monsterArt.begin(camera);
  const team = match.phase === 'title' ? null : match.network?.on ? match.network : previewTeam;
  beginRigFrame(camera, match.realTime, match.phase !== 'title' && !debugCam ? 0.34 : 0);

  drawBossHazards();
  if (match.phase !== 'title') {
    player.glowMul = 2.4; const yaw = player.yaw + (player.spinT > 0 ? (1 - player.spinT) * TAU : 0);
    // 联机倒下：先播完倒地，再变成飘着的灵魂
    if (player.ghost && player.downAt != null && match.realTime - player.downAt > 1.2) player.downAt = null;
    const lift = player.ghost && player.downAt == null ? 0.35 + Math.sin(match.realTime * 3) * 0.12 : 0;
    if (rosterTargetMode) {
      drawRosterCard('target', player, player.x, lift, player.z, 0);
      shadow(player.x, player.z, campusStudentRadius);
    } else drawCampusStudent(heroRig(match.heroId), player, player.x, lift, player.z, yaw);
    if (sweepFx.t > 0) { sweepFx.t -= dt * 4.2; const p = 1 - sweepFx.t, arc = sweepFx.arc || TAU, a0 = HP_ - (sweepFx.yaw || 0) + arc / 2, r = sweepFx.r, sc = r / 1.6; STILL.etint = elT('sweep');
      // 尺子本体加几道残影，注入元素后本体和残影都变成元素的颜色
      for (let g = 0; g < 4; g++) { const pp = p - g * 0.08; if (pp < 0) break; const a = a0 - pp * arc, k = 1 - g * 0.17; if (g) STILL.etint = elT('sweep', g) || STILL.etint; RIGS.ruler.push(STILL, worldM(player.x + Math.cos(a) * r * 0.52, 0.8 * campusStudentDrawScale(player.x, player.z) - g * 0.03, player.z + Math.sin(a) * r * 0.52, -a, sc * k, 1.6 * k, sc * 0.8 * k)); }
      STILL.etint = null; const a = a0 - p * arc;
      spark(player.x + Math.cos(a) * r * 0.98, 0.8, player.z + Math.sin(a) * r * 0.98, pc('sweep'), EC('sweep') != null ? 6 : 4, 2.5, 0.38, 0.35, EC('sweep') === ELC.fire ? -3 : 0); }
  } else {
    const port = innerWidth < 860, prep = match.titleStep === 'prep'; selF += (match.selectedIndex - selF) * Math.min(1, dt * 9);
    podium.visible = prep;
    if (titleSel !== match.selectedIndex) { titleSel = match.selectedIndex; if (prep) titleCue(match.selectedIndex, 'cheer', 0); }
    CLS_IDS.forEach((id, i) => {
      const lk = !isOpen(id), sel = prep && i === match.selectedIndex; let x, z, sc, y = 0, base = 0;
      if (!prep) { const col = Math.floor(i / 3), row = i % 3, sp = port ? 1.15 : 1.6; x = (col - 2 + (row === 1 ? 0.5 : 0)) * sp * (1 + row * 0.06); z = -0.2 - row * 1.5; base = row * 0.62; sc = port ? 0.95 : 1.0; }
      else if (Math.abs(i - selF) > 2.6) return;
      else { const a = (i - selF) * 0.6, f = Math.max(0, 1 - Math.abs(i - selF)); x = Math.sin(a) * 3.6; z = -1 - (1 - Math.cos(a)) * 5; sc = 0.9 + 0.6 * f; y = f * 0.22; }
      if (sel) y = .22;
      const A_ = titleActor(i, x, prep, sel, lk);
      const pseudo = { ph: 0, hit: 0, seed: i * 0.13, moving: 0, glowMul: 2.4, dark: lk && prep, act: A_.act, actAt: A_.at, scholarFacingLeft: A_.left };
      if (sel && !lk && !REDUCED) pseudo.podiumIdle = true;
      heroRig(id).push(pseudo, worldM(x + TX, y + base, z + TZ, 0, sc)); if (!base) shadow(x + TX, z + TZ, 0.55 * sc);
    });
  }
  if (match.phase !== 'title') podium.visible = false;
  if (team) {
    drawPeers(team); drawGraves(team);
  } else {
    ptags.hidden = true;
    teamEl.hidden = true;
    graveFx.forEach((g) => { g.visible = false; });
    teamRings.forEach((ring) => { ring.visible = false; });
  }
  if (demoSockAlly) {
    const { x, z } = demoSockAlly;
    drawCampusStudent(heroRig('scholar', ''), STILL, x, 0, z, HP_);
  }
  let fi = 0;
  for (const e of world.enemies) {
    if (e.type === 'bossMissile') {
      if (e.dead) continue;
      RIGS.bossMissile.push(e, worldM(e.x, 0.9, e.z, e.yaw ?? 0, 1 + 0.2 * e.hit));
      shadow(e.x, e.z, 0.42);
      continue;
    }
    if (e.type === 'mole' && e.inv) { const pk = e.ms === 'pop' ? 1 - e.pop / 0.65 : 0; RIGS.mound.push(e, worldM(e.x + (pk ? Math.sin(match.realTime * 50) * 0.05 : 0), 0, e.z, e.seed * 6, 1 + pk * 0.5, 1 + pk * 0.9, 1 + pk * 0.5)); continue; }
    const fz = e.fuse > 0 ? 1 - e.fuse / (e.fuseMax || FUSE) : 0, sw = e.size * (1 + fz * 0.4 + (fz ? Math.sin(match.realTime * 45) * 0.05 : 0)) , popY = e.type === 'mole' && e.up > 3.75 ? -(e.up - 3.75) * 4 : 0;
    if (e.fuse > 0 && fi < 4) { const a = fuseDiscs[fi * 2], b = fuseDiscs[fi * 2 + 1]; fi++; a.visible = b.visible = true; a.position.set(e.x, 0.07, e.z); b.position.set(e.x, 0.075, e.z); a.scale.setScalar(BLAST_R); b.scale.setScalar(Math.max(0.01, BLAST_R * fz)); }
    if (!(e.fuse > 0)) e.warn = 0;
    const facing = match.network?.on ? netTarget(e) : player;
    const closeDistance = facing ? Math.hypot(facing.x - e.x, facing.z - e.z) : Infinity;
    if (facing && (closeDistance > 0.25 || e.yaw == null)) e.yaw = Math.atan2(facing.x - e.x, facing.z - e.z);
    const rise = e.spawn > 0 ? e.spawn : 0, hopOk = !e.fly && rise <= 0 && e.type !== 'snail' && e.type !== 'boss', y = e.fly ? 0 : -rise * e.size * 1.3 + (hopOk ? Math.abs(Math.sin(e.ph)) * 0.13 * e.moving : 0), yaw = e.yaw ?? 0, sq = 1 + Math.sin(e.ph * 2) * 0.07 * e.moving;
    if (e.type === 'boss') e.ringing = bossAttacks.ringing;
    // 受击：沿受击方向弹开再弹回，身体往后仰，刚挨打那几帧抖一下；扑咬玩家时往前一冲
    e.rcl = (e.rcl || 0) * Math.exp(-dt * 16); const rc = e.rcl * 0.32 * Math.min(1, 1.6 / (e.r + 0.6)), jit = e.hit > 0.6 && closeDistance > e.r + 0.6 ? (Math.random() - 0.5) * 0.12 : 0;
    let lx = 0, lz = 0, ls = 0;
    if (e.lunge > 0) {
      e.lunge = Math.max(0, e.lunge - dt * 4);
      ls = Math.sin(e.lunge * PI);
      const reach = Math.min(0.55, closeDistance * 0.2);
      lx = Math.sin(yaw) * ls * reach; lz = Math.cos(yaw) * ls * reach;
    }
    const id = e.kind || RIG_OF(e.type);
    const drawX = e.x + (fz ? Math.sin(match.realTime * 60) * 0.06 * fz : 0) + (e.rdx || 0) * rc + jit + lx;
    const drawY = y + popY + (e.type === 'boss' ? bossAttacks.leapY : 0);
    const drawZ = e.z + (e.rdz || 0) * rc + lz;
    const sx = sw * (1 + e.hit * 0.24 - ls * 0.08), sy = sw * (sq - e.hit * 0.2 + ls * 0.12);
    const pitch = -Math.min(0.5, e.rcl * 0.35) + ls * 0.25;
    if (!drawCurrentMonster(id, e, drawX, drawY, drawZ, yaw, sx, sy, pitch)) {
      RIGS[id].push(e, worldM(drawX, drawY, drawZ, yaw, sx, sy, sx, pitch));
    }
    shadow(e.x, e.z, e.r * (e.fly ? 0.7 : 1) * (1 - rise * 0.7));
    if (burning(e) || e.frz > 0 || e.chill > 0 || e.acid > 0 || e.shock > 0 || e.fb > 0) statusFx(e, Math.max(0, y), camera, match.realTime);
  }
  for (let k = fi * 2; k < 8; k++) fuseDiscs[k].visible = false;
  for (const c of corpses) {
    // 0–0.45 s 抛飞翻滚（墙会挡住），落地压扁弹一下，之后缩小成一团烟
    c.t += dt; const was = c.t - dt;
    if (c.t < 0.45) {
      c.vy -= 26 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
      if (inWall(c.x, c.z, 0.2)) { c.x -= c.vx * dt; c.z -= c.vz * dt; c.vx *= -0.3; c.vz *= -0.3; }
      if (c.y < 0) { c.y = 0; c.vy = Math.abs(c.vy) * 0.35; c.vx *= 0.5; c.vz *= 0.5; c.spin *= 0.5; if (!c.land) { c.land = 1; dust(c.x, c.z, 4, 2); } }
      c.vx *= Math.pow(0.2, dt); c.vz *= Math.pow(0.2, dt);
    }
    const end = Math.max(0, (c.t - 0.42) / 0.12), sq = c.y < 0.05 && c.land ? 1 + 0.25 * Math.exp(-(c.t - 0.3) * 20) : 1, k = c.size * Math.max(0.02, 1 - end);
    const id = RIG_OF(c.type);
    const actor = { type: c.type, ph: 0, hit: c.t < 0.09 ? 1 : 0.35, seed: c.seed, moving: 0, dark: false };
    const sx = k * sq, sy = k / sq, pitch = -c.t * c.spin, roll = c.roll * c.t;
    if (!drawCurrentMonster(id, actor, c.x, c.y, c.z, c.yaw, sx, sy, pitch, roll)) {
      RIGS[id].push(actor, worldM(c.x, c.y, c.z, c.yaw, sx, sy, sx, pitch, roll));
    }
    if (was < 0.5 && c.t >= 0.5) { burst(c.x, 0.4 + c.y, c.z, 0xfff6e4, 7, 2.6, 0.5, 0.45, -1); burst(c.x, 0.4 + c.y, c.z, c.c, 5, 3, 0.32, 0.4, 2); }
  }
  corpses = corpses.filter((c) => c.t < 0.54);
  for (const m of minions) { m.glowMul = 1; m.etint = elT('minion', (m.seed * 10) | 0); const f = Math.min(1, m.temp * 3, (m.max - m.temp) * 6 + 0.2); RIGS.minion.push(m, worldM(m.x, Math.abs(Math.sin(m.ph)) * 0.15 * m.moving, m.z, m.yaw, 1.1 * f)); shadow(m.x, m.z, 0.35); }
  for (const dk of ducks) { dk.etint = elT('duck'); const f = Math.min(1, dk.life * 4) * (1 + (dk.life < 0.8 ? Math.sin(match.realTime * 40) * 0.08 : 0)); RIGS.duck.push(dk, worldM(dk.x, dk.drop * 3 + Math.abs(Math.sin(dk.ph)) * 0.12, dk.z, Math.sin(dk.ph * 0.7) * 0.6 + dk.seed * 6, 1.1 * f, 1.1 * f, 1.1 * f, 0, Math.sin(dk.ph) * 0.15)); shadow(dk.x, dk.z, 0.45); }
  slippers.forEach((sl, i) => { STILL.etint = elT('slipper', i); RIGS.slipperP.push(STILL, worldM(sl.x, 0.8, sl.z, sl.spinA, (sl.small ? 0.7 : 1) * (SPX('slipper', 'huge') ? 1.7 : 1))); }); STILL.etint = null;
  STILL.etint = elT('rollcall'); for (const bk of books) { const y = bk.done ? 0.13 : bk.t / 0.45 * 7 + 0.13; RIGS.bookP.push(STILL, worldM(bk.x, y, bk.z, bk.x * 3, 1.2, 1.2, 1.2, bk.done ? 0 : bk.t * 6)); if (!bk.done) shadow(bk.x, bk.z, 0.6 * Math.max(0, 1 - bk.t)); }
  STILL.etint = null;
  sockRing.visible = !!player.weapons.sock && match.phase !== 'title';
  const auras = remoteSockAuras();
  if (sockRing.visible && player.alt.sock && !player.ghost && player.hp > 0)
    auras.unshift({ x: player.x, z: player.z, radius: sockAuraRadius() });
  outerSockMaterial.opacity = 0.64 + 0.16 * Math.sin(match.realTime * 3);
  sockAuraMeshes.forEach((mesh, i) => {
    const aura = auras[i];
    mesh.visible = !!aura;
    if (aura) {
      mesh.position.set(aura.x, 0.032, aura.z);
      mesh.scale.setScalar(aura.radius * 1.12);
      mesh.rotation.z -= dt * 0.65;
    }
  });
  if (sockRing.visible) { const R0 = sockR || 2; sockRing.position.set(player.x, 0.04, player.z); sockRing.scale.setScalar(R0 * 1.12 * (1 + 0.04 * Math.sin(match.realTime * 4))); sockRing.rotation.z += dt * 0.5; sockRing.material.opacity = 0.62 + 0.14 * Math.sin(match.realTime * 3); sockRing.material.color.set(EC('sock') ?? 0xa8e04a); if (EC('sock') != null && match.phase === 'play' && Math.random() < dt * 1.4) elemBurst('sock', player.x, player.z, R0);
    const nS = player.evo.sock ? 4 : 3; for (let k = 0; k < nS; k++) { const a = -match.realTime * 1.6 + k / nS * TAU; RIGS.sockP.push({ ph: match.realTime * 3 + k, hit: 0, seed: k * 0.3, moving: 0, glowMul: 2, etint: elT('sock', k) }, worldM(player.x + Math.cos(a) * R0 * 0.78, 0.75 + Math.sin(match.realTime * 3 + k * 2) * 0.18, player.z + Math.sin(a) * R0 * 0.78, a + match.realTime * 2, 1.25)); }
    if (match.phase === 'play' && Math.random() < dt * 16) { const a = rnd(0, TAU), r = rnd(0.4, 1) * R0; spark(player.x + Math.cos(a) * r, 0.3, player.z + Math.sin(a) * r, ecRand('sock') ?? (Math.random() < 0.7 ? 0xa8d84a : 0xd8f08a), 1, 0.8, 0.42, 0.7, -2.5); } }
  drawTask(dt); drawWet();
  for (const Lp of lamps) { Lp.etint = elT('lamp'); Lp.glowMul = 3; Lp.ph = 0; Lp.moving = 0; Lp.hit = 0; RIGS.lamp.push(Lp, worldM(Lp.x, Lp.drop * 4, Lp.z, Lp.aim, 1.15 * (Lp.life < 1 ? Lp.life : 1))); shadow(Lp.x, Lp.z, 0.5); }
  for (const s of shots) { STILL.tint = s.tint; STILL.etint = s.elc || null; const k = s.sc || 1; { const sp = Math.hypot(s.vx, s.vz); streak(s.x, s.y, s.z, Math.atan2(s.vx, s.vz), clamp(sp * 0.16, 1.2, 3.6) * k, 0.55 * k, s.el ?? WPC[s.w]?.[0] ?? 0xffffff, 0.9); } RIGS[s.rig].push(STILL, worldM(s.x, s.y, s.z, Math.atan2(s.vx, s.vz), k, k, k, s.spinA || 0, s.spinA ? s.spinA * 0.7 : 0)); }
  STILL.tint = null; STILL.etint = null;
  planes.forEach((p, i) => { STILL.etint = elT('plane', i); const k = p.small ? 0.6 : 0.9; streak(p.x, p.y, p.z, p.yaw, 2.6 * k, 0.6 * k, EC('plane') ?? 0xbfe0ff, 0.8); RIGS.planeP.push(STILL, worldM(p.x, p.y + Math.sin(match.realTime * 8 + p.life) * 0.08, p.z, p.yaw, k, k, k, 0, Math.sin(match.realTime * 6) * 0.3)); }); STILL.etint = null;
  for (const b of world.enemyShots) { streak(b.x, b.y, b.z, Math.atan2(b.vx, b.vz), 1.8, 0.5, b.source === 'boss' ? 0xff5a6a : 0xff9a5a, 0.7); if (b.rig) RIGS[b.rig].push(STILL, worldM(b.x, b.y, b.z, Math.atan2(b.vx, b.vz), 1.2)); else RIGS.paper.push(STILL, worldM(b.x, b.y, b.z, b.life * 6, 1, 1, 1, b.life * 4)); }
  if (player.weapons.spin && match.phase !== 'title') {
    const s = ws('spin'), evo = player.evo.spin, n = s.n * (evo ? 2 : 1), rr = s.rad * area('melee') * (evo ? 1.3 : 1);
    for (let i = 0; i < n; i++) { const [sx_, sz_, a] = spinPos(i, n, s, rr, evo); STILL.etint = elT('spin', i); RIGS.ruler.push(STILL, worldM(sx_, 0.6, sz_, -a + HP_ * 0.5, evo ? 1.3 : 1)); STILL.etint = null; if (STILL.etint === null && elOf('spin').includes('elec') && match.phase === 'play' && Math.random() < dt * 5) { const [bx, bz] = spinPos((i + 1) % n, n, s, rr, evo); zap([{ x: sx_, y: 0.7, z: sz_ }, { x: bx, y: 0.7, z: bz }], 0x8fd0ff, 0.12, 0.25, 2); } const sc_ = ecRand('spin'); if (match.phase === 'play' && Math.random() < dt * (sc_ != null ? 60 : 14)) spark(player.x + Math.cos(a) * (rr + rnd(-0.6, 0.8)), 0.6, player.z + Math.sin(a) * (rr + rnd(-0.6, 0.8)), sc_ ?? 0xffe07a, 1, 0.6, sc_ != null ? 0.42 : 0.3, sc_ != null ? 0.5 : 0.3, sc_ === ELC.fire ? -3 : 0); }
    if (match.phase === 'play' && EC('spin') != null && Math.random() < dt * 2.5) { ringFx(player.x, player.z, rr + 0.8, ecRand('spin'), 0.45, 0.6); if (elOf('spin').includes('elec')) elemBurst('spin', player.x, player.z, rr + 0.8); }
  }
  for (const c of world.chests) {
    itemArt.draw(ITEM.satchel, c.x, Math.abs(Math.sin(match.realTime * 3)) * 0.2, c.z, 1.4);
    shadow(c.x, c.z, 0.7);
    if (Math.random() < 0.4) spark(c.x, 1, c.z, 0xffd23f, 1, 1.2, 0.35, 0.9, -2);
  }
  for (const g of gifts) {
    const col = RELICS[g.id].curse ? 0x6a8aff : RAR3[RELICS[g.id].r],
      bl = g.t > 34 ? (Math.sin(match.realTime * 20) > 0 ? 1 : 0.3) : 1;
    itemArt.draw(
      ITEM.satchel,
      g.x,
      0.15 + Math.abs(Math.sin(match.realTime * 4 + g.x)) * 0.15,
      g.z,
      0.96 * bl,
    );
    shadow(g.x, g.z, 0.35);
    if (Math.random() < 0.5)
      spark(g.x + rnd(-0.2, 0.2), 0.7, g.z + rnd(-0.2, 0.2), col, 1, 1, 0.4, 0.8, -3);
  }
  for (const d of drops) {
    const sway = Math.sin(match.realTime * 3 + d.x * 0.7);
    itemArt.draw(ITEM.magnet, d.x, 0.24 + sway * 0.09, d.z, 1.26, 0.34 + sway * 0.055);
    shadow(d.x, d.z, 0.52);
  }
  for (const a of world.altars) {
    itemArt.draw(ITEM.altar, a.x, 0, a.z, 2.15 * Math.min(1, a.age * 2));
    shadow(a.x, a.z, 0.9);
    if (Math.random() < 0.3) spark(a.x, 1.6, a.z, 0xffd23f, 1, 1.2, 0.3, 0.9, -2);
  }
  if (!rosterMatchMode) { drawAltarMark(); drawPortals(dt); }

  for (const g of world.gems) {
    const tier = g.sz || 0;
    const sway = Math.sin(match.realTime * 3.6 + g.ph);
    itemArt.draw(GEM_CELLS[tier], g.x, 0.09 + sway * 0.055 + (g.pull ? 0.17 : 0), g.z,
      0.63 + tier * 0.18, g.pull ? clamp((player.x - g.x) * -0.13, -0.4, 0.4) : sway * 0.11);
    if (tier === 2 && Math.random() < dt * 3) spark(g.x, 0.9, g.z, 0xffe07a, 1, 1, 0.3, 0.5, -1);
  }
  if (match.phase === 'title') heroOutline.hide(); else drawHeroOutline(heroRig(match.heroId), dt, world.enemies, player, isolatedDemo);
  for (const id in RIGS) RIGS[id].end();
  drawImpacts(dt);
  drawFx(dt);
  finishShadows();
  // 法阵
  poolMeshes.forEach((m, i) => { const p = pools[i]; m.visible = !!p; if (!p) return; const grow = Math.min(1, ((p.max || 3) - p.life) * 5 + 0.2); m.position.set(p.x, 0.045, p.z); m.scale.setScalar(p.rad * grow); m.rotation.z -= dt * 6; m.material.color.set(p.zap ? 0x9fd0ff : 0xffffff); { const pc = EC('coffee'); if (pc != null) m.material.color.set(pc).lerp(WHITE_C, 0.35); } m.material.opacity = Math.min(0.9, p.life * 1.5);
    if (Math.random() < dt * 14) { const a = rnd(0, TAU), r = rnd(0.3, 1) * p.rad; spark(p.x + Math.cos(a) * r, 0.25, p.z + Math.sin(a) * r, ecRand('coffee') ?? (Math.random() < 0.5 ? 0xf2e0c0 : 0x8a5a2b), 1, 1.2, 0.36, 0.45, -3); }
    if (EC('coffee') != null && Math.random() < dt * 1.6) ringFx(p.x, p.z, p.rad, ecRand('coffee'), 0.5, 0.55); });
  for (const c of cups)
    if (c.t >= 0)
      itemArt.draw(
        ITEM.coffee,
        c.x0 + (c.x - c.x0) * c.t,
        0.9 + Math.sin(c.t * PI) * 3,
        c.z0 + (c.z - c.z0) * c.t,
        1.1,
        c.t * 2,
        elT('coffee'),
      );
  if (world.task?.type === 'shroom')
    for (const [i, q] of world.task.dirt.entries()) {
      if (q.on)
        itemArt.draw(
          ITEM.mushroom,
          q.x,
          Math.abs(Math.sin(match.realTime * 2.4 + i)) * 0.12,
          q.z,
          1.2 * q.s * clamp(world.task.age * 2.5 - i * 0.06, 0, 1),
        );
    }
  itemArt.end();
  monsterArt.end();
  // 火盆的火 + 漂浮的火星
  fireClock += dt;
  const airRoom = regionOf(camLook.x, camLook.z);
  while (fireClock > 0.03) { fireClock -= 0.03; if (Math.random() < 0.25) { const ax = camLook.x + rnd(-15, 15), az = camLook.z + rnd(-15, 15), rm = regionOf(ax, az);
    if (rm === 2) emit(GLOW, ax, rnd(0.2, 1.5), az, [0x9ff5d8, 0x9fdcff, 0xffb8dc][(Math.random() * 3) | 0], 1, 0.15, 0.16, 3.2, -0.5, 1, 0.3);
    else if (rm === 3) emit(GLOW, ax, rnd(0.5, 3), az, [0xff8a9a, 0x7fc0ff, 0xffe07a, 0x9fe8a8, 0xc8b0ff][(Math.random() * 5) | 0], 1, 0.2, 0.15, 3, 0.05, 1, 0.3);
    else if (rm === 4) emit(GLOW, ax, rnd(0.3, 2), az, 0xffffff, 1, 0.3, 0.1, 2.4, -0.05, 1, 0.3);
    else emit(GLOW, ax, rnd(0.5, 3), az, 0xfff1c8, 1, 0.15, 0.12, 3, -0.1, 1, 0.25); } }
  roomTint.lerp(ROOM_TINT[match.phase === 'title' ? 1 : airRoom], Math.min(1, dt * 2.5));
  stepEffects(dt, player);

  updateMarks(dt);

  const Wd = innerWidth, Hd = innerHeight;
  heroScreen.set(player.x, 1.4, player.z).project(camera);
  for (const nm of NUMS) { if (nm.life <= 0) continue; const ndt = Math.min(dt, 0.05); nm.life -= ndt; nm.x += (nm.vx || 0) * ndt; nm.y += (nm.vy ?? 1.4) * ndt; nm.vy = (nm.vy ?? 1.4) - (nm.g || 0) * ndt; v3.set(nm.x, nm.y, nm.z).project(camera);
    const age = match.realTime - (nm.pop ?? 0), crit = nm.rot !== 0, pop = (age < 0.07 ? 0.5 + age / 0.07 * (crit ? 1.5 : 1.1) : 1 + (crit ? 0.6 : 0.3) * Math.exp(-(age - 0.07) * 14) * Math.cos((age - 0.07) * 30)) * (1 + (nm.big || 0)) * (nm.life < 0.2 ? 0.6 + nm.life * 2 : 1), wob = crit && age < 0.25 ? Math.sin(age * 70) * 6 * (1 - age / 0.25) : 0;
    nm.el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * Wd}px, ${(-v3.y * 0.5 + 0.5) * Hd}px) translate(-50%, -50%) rotate(${(nm.rot || 0) + wob}deg) scale(${pop})`; const overHero = (nm.cls === '' || nm.cls === 'burn') && Math.abs((v3.x - heroScreen.x) * Wd) < 90 && Math.abs((v3.y - heroScreen.y) * Hd) < 130; nm.el.style.opacity = Math.min(1, nm.life * 5) * (overHero ? 0.3 : 1); }
  // 镜头 + 火把光
  const shk = REDUCED ? 0 : feedback.shake;
  if (match.phase === 'title') {
    camLook.set(TX, 0, TZ); const port = innerWidth < 860;
    if (match.titleStep === 'home') { tV.set(Math.sin(match.realTime * 0.15) * 0.8, port ? 6 : 3.0, port ? 29 : 12.5); tL.set(0, port ? 3.4 : 1.6, -1); }
    else if (!port) { tV.set(2.2, 2.4, 8); tL.set(2.2, 1.3, -1); } else { tV.set(0, 3, 20); tL.set(0, -2.0, -1); }
    tV.x += TX; tV.z += TZ; tL.x += TX; tL.z += TZ;
    const ck = Math.min(1, dt * 4); camPos.lerp(tV, ck); camTgt.lerp(tL, ck); camera.position.copy(camPos); camera.lookAt(camTgt);
    torch.position.set(TX, 4.2, TZ + 4.5);
  } else {
    const aspect = innerWidth / innerHeight;
    feedback.camPunch = Math.max(0, feedback.camPunch - dt * 6); const dyingZoom = match.phase === 'dying' || match.phase === 'dead' ? 0.82 + 0.18 * Math.exp(-(match.realTime - dyingAt) * 3) : 1;
    const matchHalfHeight = rosterMatchMode ? rosterArenaSide(rosterSpec, rosterSession.form) / 2
      : skillDemoMode ? 4.2 * Math.max(1, 1.65 / aspect) : campusMatchHalfHeight(aspect);
    const closeUp = rosterSession?.closeUp ? 1.65 : 1;
    const halfHeight = matchHalfHeight * (1 - (REDUCED ? 0 : feedback.camPunch * 0.025)) * dyingZoom / closeUp;
    if (rosterMatchMode) PART.mat.uniforms.uScale.value = GLOW.mat.uniforms.uScale.value = Hd * 0.9 * closeUp;
    if (camera.top !== halfHeight || camera.right !== halfHeight * aspect) {
      camera.top = halfHeight; camera.bottom = -halfHeight;
      camera.right = halfHeight * aspect; camera.left = -camera.right;
      camera.updateProjectionMatrix();
    }
    if (rosterMatchMode) camLook.set(0, 0, 0);
    else if (skillDemoMode) camLook.set(DEMO_X+2, 0.65, DEMO_Z);
    else camLook.lerp(v3.set(player.x, 0, player.z), Math.min(1, dt*6));
    // 震屏用平滑的抖动（不是每帧乱跳），再叠一个朝受击方向的“踢”，弹簧回位
    const kd = Math.exp(-dt * 14); camKick.x *= kd; camKick.z *= kd;
    const nx = Math.sin(match.realTime * 47.3) * 0.6 + Math.sin(match.realTime * 89.1 + 1.7) * 0.4, nz = Math.sin(match.realTime * 53.9 + 2.1) * 0.6 + Math.sin(match.realTime * 77.7 + 0.4) * 0.4;
    const kickX = camLook.x + nx * shk * 1.2 + camKick.x;
    const kickZ = camLook.z + nz * shk * 1.2 + camKick.z;
    const depth = halfHeight / Math.sin(campusElevation);
    const x = rosterMatchMode ? kickX : clamp(kickX, -HX + camera.right, HX - camera.right);
    const z = rosterMatchMode ? kickZ : clamp(kickZ, -mapHalfDepth + depth, mapHalfDepth - depth);
    camera.position.set(x, camLook.y + campusMatchCameraDistance * Math.sin(campusElevation), z + campusMatchCameraDistance * Math.cos(campusElevation));
    camera.lookAt(x, camLook.y, z);
    torch.position.set(player.x, 3.2 * campusStudentScale, player.z);
  }
  if (debugCam) { camera.position.set(...debugCam.pos); camera.lookAt(...debugCam.look); }
  if (team) drawPeerMarkers(team);
  torch.intensity = 8 * (0.92 + 0.08 * Math.sin(match.realTime * 11) * Math.sin(match.realTime * 7.3));
  feedback.shake = Math.max(0, feedback.shake - dt * 1.8); feedback.chroma = Math.max(0, feedback.chroma - dt * 2.2); feedback.hurt = Math.max(0, feedback.hurt - dt * 1.4); player.warn = Math.max(0, (player.warn || 0) - dt * 4.5); $('hurtFx').classList.toggle('low', match.phase === 'play' && player.hp < player.maxHp * 0.3);
  finalPass.uniforms.uChroma.value = REDUCED ? feedback.chroma * 0.3 : feedback.chroma;
  finalPass.uniforms.uHurt.value = rosterTargetMode ? 0 : feedback.hurt;
  for (let i = 0; i < 6; i++) SCREEN_RIPS[i].z = sripStart[i] < 0 ? -1 : match.realTime - sripStart[i];
  if (match.phase !== 'title' && !isolatedDemo) {
    renderCombatStats();
    $('hpFill').style.width = (player.hp / player.maxHp * 100) + '%'; $('hpText').textContent = Math.ceil(player.hp);
    $('xpFill').style.width = (player.xp / player.need * 100) + '%'; $('clock').textContent = fmt(match.elapsed); $('wave').textContent = pickupPreview ? '拾取预览' : world.boss ? (world.boss.enraged ? `${BOSSES[world.boss.kind].name}发怒` : BOSSES[world.boss.kind].name) : nextEventText();
    if (hud.points !== meta.pts) { hud.points = meta.pts; $('score').textContent = meta.pts; bump($('scPill'), 'pop'); }
    if (hud.lv !== player.lvl) { hud.lv = player.lvl; $('lv').textContent = player.lvl; bump($('lvb'), 'pop'); }
    $('kills').textContent = player.kills; $('hpGhost').style.width = (player.hp / player.maxHp * 100) + '%'; $('pcard').classList.toggle('low', player.hp < player.maxHp * 0.3);
    if (world.boss) { $('bossFill').style.width = (Math.max(0, world.boss.hp) / world.boss.maxHp * 100) + '%'; const nm = BOSSES[world.boss.kind || 'boss'].name, el = $('bossBar').firstElementChild; if (el.textContent !== nm) el.textContent = nm; }
  }
  stepBanner(dt);
}
const TITLE_TYPES = ['sleepy', 'cross', 'bat', 'clock', 'chalk', 'ink', 'ghost', 'mole', 'phone', 'snail', 'bomber', 'hourglass'];
function titleAmbience(dt) {
  if (world.enemies.length < TITLE_TYPES.length * 2) { const type = TITLE_TYPES[world.enemies.length % TITLE_TYPES.length]; const e = spawn(type, TX + rnd(-12, 12), TZ + rnd(-13, -6)); if (e) { e.spawn = 0; e.wt = 0; e.inv = e.under = false; e.up = 99; } }
  for (const e of world.enemies) {
    e.wt -= dt; if (e.wt <= 0) { e.wt = rnd(1.5, 4); e.tx = clamp(e.x + rnd(-4, 4), TX - 13, TX + 13); e.tz = clamp(e.z + rnd(-3, 3), TZ - 13.5, TZ - 5); }
    const dx = e.tx - e.x, dz = e.tz - e.z, d = Math.hypot(dx, dz);
    if (d > 0.2) { e.x += dx / d * ENEMY_START_SPEED * 0.5 * dt; e.z += dz / d * ENEMY_START_SPEED * 0.5 * dt; e.moving = 1; e.ph += ENEMY_START_SPEED * dt * 2; } else e.moving = 0;
    e.hit = Math.max(0, e.hit - dt * 5);
  }
}
// 高刷屏也只跑 60 帧。允许提前 2 毫秒，避免 60Hz 屏的抖动造成掉帧。
const FRAME_MS = 1000 / 60, FRAME_SLACK_MS = 2;
let nextFrameAt = 0;
function frameDue(now) {
  if (now < nextFrameAt - FRAME_SLACK_MS) return false;
  nextFrameAt = Math.max(nextFrameAt + FRAME_MS, now);
  return true;
}
// 单机暂停或选卡时世界不动：留半秒让特效收尾，之后保留最后一帧，不再重画。
const STILL_AFTER_MS = 500;
function worldStill(now) {
  if ((match.phase !== 'paused' && match.phase !== 'levelup') || match.network?.on || rosterMatchMode || skillDemoMode) { stillSince = null; return false; }
  stillSince ??= now;
  return now - stillSince > STILL_AFTER_MS;
}
let last = performance.now();
function frame(now) {
  if (!frameDue(now)) { requestAnimationFrame(frame); return; }
  const raw = Math.min(0.05, (now - last) / 1000) * (rosterSession?.rate ?? 1); last = now;
  if (rosterMatchMode && (!rosterSession.playing || !rosterSession.art)) {
    if (rosterSession.art && rosterSession.redraw) {
      draw(0);
      composer.render();
      rosterSession.redraw = false;
    }
    requestAnimationFrame(frame);
    return;
  }
  match.realTime += raw; uTime.value = match.realTime;
  let dt = raw * timeScale;
  if (feedback.hitStopT > 0) { feedback.hitStopT -= raw; dt *= 0.03; }
  if (rosterMatchMode) {
    if (match.realTime >= rosterSession.restartAt) {
      resetRosterMatch();
      rosterNotify('round');
    }
    if (match.phase === 'dying' && match.realTime - dyingAt > 1.25) {
      if (player.revives > 0 && !rosterSession.opponent.dead) revive();
      else if (!Number.isFinite(rosterSession.restartAt)) rosterSession.restartAt = match.realTime + 0.75;
    }
    if (rosterSession.delayedFx.length) {
      rosterSession.delayedFx = rosterSession.delayedFx.filter((fx) => {
        if (fx.at > match.realTime) return true;
        fx.draw();
        return false;
      });
    }
    rosterSession.redraw = false;
  } else if (match.phase === 'dying' && match.realTime - dyingAt > 1.25) showDeath();
  if (match.phase === 'title' && match.titleStep === 'gacha' && !skillDemoMode) {
    updateGacha(raw);
    gameAudio.update('title', false, 1);
    requestAnimationFrame(frame);
    return;
  }
  if (skillDemoMode && !demoSkill) { requestAnimationFrame(frame); return; }
  if (skillDemoMode) {
    if (match.elapsed >= (DEMO_DURATION[demoSkill] || 3.6)) resetSkillDemo();
    update(raw);
  } else {
    if (match.network?.on && match.phase !== 'title') netTick(raw);
    if ((match.phase === 'play' && !match.network?.phase) || (match.network?.on && !match.network.phase && match.phase === 'paused')) update(dt); else if (match.phase === 'title') titleAmbience(raw);
  }
  if (rosterMatchMode) {
    if (match.phase === 'play' && rosterSession.opponent.dead && !Number.isFinite(rosterSession.restartAt)) {
      rosterSession.restartAt = match.realTime + (rosterSpec.monster === 'ink' ? 2.1 : 1.25);
    }
  } else if (!skillDemoMode) gameAudio.update(match.phase, !!world.boss && !world.boss.dead, player.hp / player.maxHp);
  if (worldStill(now)) { requestAnimationFrame(frame); return; }
  draw(skillDemoMode || match.phase === 'play' || match.phase === 'title' ? dt : match.phase === 'dying' ? raw * 0.45 : raw * 0.12);
  composer.render(); requestAnimationFrame(frame);
}
let debugCam = null;
window.__game = { set cam(v) { debugCam = v; }, get chests() { return world.chests; }, get pendingLevels() { return match.pendingLevels; }, openChest2: openChest, SP, LVUP, WALLS, regionOf, inWall, HX, HZ, portalWave, PORTALS, get gems() { return world.gems; }, hurtPlayer, TIER, CLS_IDS, minuteEvent, spawnAltar, showArts, get altars() { return world.altars; }, get drops() { return drops; }, infuse(id) { pendingInfuse.push(id); showInfuse(); },
  get state() { return match.phase; }, startRun, rigPortrait: (id) => skinPortrait(null, null, id), set bossKind(k) { forceBoss = k; }, bossHazards, setDiff(d) { match.difficulty = d; }, setMode(m) { match.mode = m; }, unlockAll() { meta.heroes = [...CLS_IDS]; meta.arts = Object.keys(ARTS); meta.relics = Object.keys(RELICS); }, meta, showCodex, settle, get cups() { return cups; }, get pools() { return pools; }, get bolts() { return effects.bolts; }, startTask, get task() { return world.task; }, get enemies() { return world.enemies; }, spawn, upgradeOptions, get boss() { return world.boss; }, get T() { return match.elapsed; }, set T(v) { match.elapsed = v; }, player, applyUpgrade, showTitle,
  pick(i) { pickHero(i); }, get NET() { return match.network; }, netLobby, renderLobby, ACH, SKINS, ALT, gch, showUltPick, get pendingUlt() { return pendingUlt; }, openGacha, gachaStart, gachaPull, showAch, checkAch, get run() { return match.run; }, renderHome, renderGacha, showLevelUp, showWin, showDeath, openChest, get step_() { return match.titleStep; },
  step(s) { for (let k = 0; k < s * 30; k++) { update(1 / 30); match.realTime += 1 / 30; uTime.value = match.realTime; draw(1 / 30); if (match.phase !== 'play') break; } },
};

function setupStaticMatchHud(showTeam, showEvent) {
  // 补齐开局尚未出现的局内组件，供本地界面预览。
  match.elapsed = showEvent ? 2 * EVT : 76;
  player.lvl = 8;
  player.xp = Math.ceil(player.need / 2);
  Object.assign(player.st, { dmg: 0.24, crit: 0.12, atkSpd: 0.16, critDmg: 1.74 });
  match.run.dmg = 2684;
  player.weapons = { sweep: 4, shotgun: 2, coffee: 1 };
  player.wup = { sweep: { lv: 3 }, shotgun: { lv: 1 } };
  player.elem = { sweep: ['fire'] };
  player.duos = { parry: 1 };
  player.relics = showTeam
    ? Object.fromEntries(Object.keys(RELICS).map((id, index) => [id, index % 4 + 1]))
    : { dumbbell: 2, drink: 1, magnet: 1 };
  startTask('traps');
  Object.assign(world.task, { x: -7, z: 1, t: world.task.t - 12, age: 12, prog: 2, step: 2 });
  world.task.plates = plateGrid(world.task.need, world.task.x, world.task.z);
  for (const i of world.task.order.slice(0, world.task.step)) world.task.plates[i].lit = true;
  renderSlots();
  renderItems();
  uTime.value = match.realTime;
  if (showTeam) {
    const peers = [
      { id: 'lin', name: '小林', h: 'scholar', x: -2.6, z: 3.4, hp: 62, lv: 8, yaw: -0.5, dmg: 4261,
        skills: [['pencil', 5, 'base'], ['plane', 2, 'base'], ['spin', 1, 'base']] },
      { id: 'zhou', name: '小周', h: 'jock', x: 2.5, z: -1.3, hp: 87, lv: 8, yaw: 0.4, dmg: 2175,
        skills: [['sock', 4, 'base'], ['mop', 3, 'base'], ['bolt', 1, 'base']] },
    ];
    const players = [{ id: 'me', name: '体育委员' }, ...peers];
    previewTeam = {
      id: 'me', room: { players }, teamIds: players.map((member) => member.id),
      liveStats: new Map(peers.map((peer) => [peer.id, [peer.dmg, 0, 0, 0, 0]])),
      peers: Object.fromEntries(peers.map((peer, index) => [peer.id, {
        ...peer, mh: CLASSES[peer.h].hp,
        ps: { ph: 0, hit: 0, seed: index, moving: 0, glowMul: 2.4 },
      }])),
    };
    netTeamHud(previewTeam);
  }
  if (showEvent) {
    minuteEvent(match.elapsed / EVT);
    for (const spawnQueued of queuedEnemySpawns.splice(0)) spawnQueued();
  }
  else $('banner').hidden = true;
  match.phase = 'preview';
}

function resetPickupPreview() {
  resetDemoField();
  Object.assign(player, { x: 16.55, z: 22.9, vx: 0, vz: 0, lvl: 1, xp: 0, need: 32, weapons: {}, wup: {} });
  world.gems = [
    [19.3, 21.52, 1], [20.1, 23.62, 3], [22.9, 23.65, 12],
    [20.4, 17.18, 1], [22.58, 17.16, 3],
  ].map(([x, z, v], i) => ({ x, z, v, sz: gemSize(v), pull: false, s: 0, ph: i * 1.2 }));
  drops = [{ x: 21.57, z: 22.58 }];
  camLook.set(player.x, 0, player.z);
  $('banner').classList.remove('on');
  $('banner').replaceChildren();
  hide();
  renderSlots();
  match.phase = 'play';
}

if (pickupPreview) {
  startRun();
  resetPickupPreview();
  $('pickupPreview').hidden = false;
  $('pickupReset').onclick = resetPickupPreview;
} else if (staticMatchPreview) {
  const previewMode = saveParams.get('static-match');
  startRun();
  const step = 1 / 30;
  for (let i = 0; i < 120; i++) {
    match.realTime += step;
    update(step);
  }
  if (previewMode === 'upgrade') {
    match.elapsed = 12;
    player.lvl = 2;
    player.xp = 0;
    match.pendingLevels = 1;
    $('banner').hidden = true;
    showLevelUp([
      { kind: 's', id: 'luck', tier: 1 },
      { kind: 's', id: 'regen', tier: 2 },
      { kind: 'u', id: 'sweep', u: 'lv', tier: 0 },
    ]);
  } else {
    setupStaticMatchHud(previewMode === 'team', saveParams.has('event'));
  }
  // 初始化时还没有可用于投影的相机，清掉首帧前产生的屏幕涟漪。
  sripStart.fill(-99);
  feedback.shake = feedback.chroma = feedback.hurt = 0;
  for (const number of NUMS) number.life = 0;
  const renderPreview = () => {
    draw(0);
    // 相机在 draw 末尾定位，用它重新投影静态画面里的任务标记。
    drawTask(0);
    composer.render();
  };
  requestAnimationFrame(() => {
    renderPreview();
    requestAnimationFrame(renderPreview);
  });
  void monsterArt.ready.then(() => requestAnimationFrame(renderPreview));
  addEventListener('resize', () => requestAnimationFrame(renderPreview));
} else if (rosterMatchMode) {
  addEventListener('pagehide', () => renderer.forceContextLoss(), { once: true });
  void openRosterMatch();
} else if (gachaPreview) {
  meta.pts = 2400;
  showTitle('gacha');
} else if (cloudGame) {
  titleEl.hidden = true;
  show('<h2>正在读取游戏存档</h2>');
  startCloudGame().catch((error) => {
    if (error instanceof BrawlSaveConflict) return showSaveError(error);
    show('<h2>暂时无法读取游戏存档</h2><p>请检查网络，或关闭同一浏览器里的其他游戏页面再重试。</p><div class="actions"><button class="primary" id="saveRetry">重试</button></div>');
    $('saveRetry').onclick = () => location.reload();
  });
} else if (!skillDemoMode) {
  const previewStudent = localPreview ? CLS_IDS.indexOf(saveParams.get('student')) : -1;
  if (previewStudent >= 0) {
    match.selectedIndex = selF = previewStudent;
    showTitle('prep');
  } else showTitle();
}
if (!staticMatchPreview || pickupPreview) requestAnimationFrame(frame);
