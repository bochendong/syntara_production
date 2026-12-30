import {
  BOSS_METEOR, BOSS_MISSILE_BLAST, world, bossHazards, HX, match, DF, tDmg,
  trackableBossTarget, HZ, BOSS_PULL_WARNING, queuedEnemySpawns, netTarget,
  BOSS_PULL_DURATION, BOSS_PULL_RADIUS,
} from './match-state.js';
import { player } from './player-stats.js';
import { sfx, rosterMatchMode, rosterSession, rosterNotify } from './game-mode.js';
import { clamp, rnd, TAU, PI, HP_ } from './game-math.js';
import { zap, spark, ringFx, blot, burst, dust, inWall, scene } from './game-scene.js';
import { feedback, ripple, dmgNum } from './hit-feedback.js';
import { BOSSES } from './combat-catalog.js';
import { rosterBossSkillLabel } from './roster-match-config.js?v=workbench';
import { ET } from './game-rules.js';
import * as THREE from './vendor/three.module.js';
import { toonOf, GEO } from './actor-rigs.js';

const BOSS_ATTACKS = ['meteor', 'rush', 'pull', 'slam', 'missiles', 'summon'];

const HAZ = {
  meteor:   { shape: 'circle', ...BOSS_METEOR, drop: 'rock' },
  missile:  { shape: 'circle', ...BOSS_MISSILE_BLAST },
  stamp:    { shape: 'circle', radius: 3, warning: 1.0, damage: 42, color: 0xe2453a, drop: 'stamp' },
  slash:    { shape: 'line', len: 18, half: 0.95, warning: 0.9, damage: 38, color: 0xff3b4f },
  rushT:    { shape: 'line', len: 13, half: 1.7, warning: 0.85, damage: 0, color: 0xff4a4a },
  shout:    { shape: 'cone', radius: 12, half: 0.5, warning: 0.95, damage: 38, color: 0xffa02e },
  lane:     { shape: 'line', len: 46, half: 1.25, warning: 1.15, damage: 38, color: 0xffc83d },
  bellIn:   { shape: 'circle', radius: 5.6, warning: 1.0, damage: 42, color: 0xffd23d },
  bellOut:  { shape: 'donut', radius: 13, inner: 5.6, warning: 1.0, damage: 42, color: 0xff8a3d },
  throw:    { shape: 'line', len: 17, half: 0.9, warning: 0.8, damage: 34, color: 0xff7a2e },
  balldrop: { shape: 'circle', radius: 2.2, warning: 1.0, damage: 34, color: 0xff7a2e, drop: 'ball' },
  tick:     { shape: 'circle', radius: 1.9, warning: 0.8, damage: 34, color: 0xff5a4a },
  ink:      { shape: 'circle', radius: 2.5, warning: 0.95, damage: 30, color: 0x4a55d8, drop: 'ink', linger: 5, tick: 8 },
  tent:     { shape: 'line', len: 11, half: 0.75, warning: 0.9, damage: 36, color: 0x6a4cff },
  leap:     { shape: 'circle', radius: 4.4, warning: 1.05, damage: 44, color: 0x4a55d8 },
};
const bossHazardSpec = (kind) => HAZ[kind] || HAZ.missile;
function hazardWarning(kind, x, z) { if (HAZ[kind]?.damage && Math.hypot(x - player.x, z - player.z) < 26) sfx('warning'); }

function createBossAttacks({ spawn, hurtPlayer }) {
  function addBossHazard(kind, x, z, at, a = 0) {
    const id = ++world.sequence;
    bossHazards.set(id, { id, kind, x, z, at, a });
    hazardWarning(kind, x, z);
  }
  const haz = (kind, x, z, delay = 0, a = 0) => addBossHazard(kind, clamp(x, -HX - 30, HX + 30), z, match.elapsed + HAZ[kind].warning + delay, a);
  function hazardHits(h, sp, p) {
    const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
    if (sp.shape === 'circle') return d < sp.radius;
    if (sp.shape === 'donut') return d > sp.inner && d < sp.radius;
    const sn = Math.sin(h.a), cs = Math.cos(h.a), along = dx * sn + dz * cs;
    if (sp.shape === 'line') return along > -0.3 && along < sp.len + 0.3 && Math.abs(dx * cs - dz * sn) < sp.half + 0.25;
    return d < sp.radius && along > 0 && Math.acos(clamp(along / (d || 1), -1, 1)) < sp.half;
  }
  function hazardStrikeFx(h, sp) {
    if (sp.damage) sfx('strike');
    const sn = Math.sin(h.a), cs = Math.cos(h.a);
    if (sp.shape === 'line') {
      if (!sp.damage) return;
      zap([{ x: h.x, y: 0.5, z: h.z }, { x: h.x + sn * sp.len, y: 0.5, z: h.z + cs * sp.len }], sp.color, 0.3, 0.25, 5);
      for (let k = 1; k < 5; k++) spark(h.x + sn * sp.len * k / 5, 0.4, h.z + cs * sp.len * k / 5, sp.color, 6, 5, 0.3, 0.4, 0);
      feedback.shake = Math.max(feedback.shake, 0.2);
    } else if (sp.shape === 'cone') {
      for (let k = 1; k <= 3; k++) ringFx(h.x + sn * sp.radius * k / 3.4, h.z + cs * sp.radius * k / 3.4, 1.2 + k * 1.1, sp.color, 0.35);
      for (let k = 0; k < 8; k++) { const a = h.a + rnd(-sp.half, sp.half), d = rnd(2, sp.radius); spark(h.x + Math.sin(a) * d, 0.5, h.z + Math.cos(a) * d, sp.color, 5, 5, 0.3, 0.4, 0); }
      feedback.shake = Math.max(feedback.shake, 0.25);
    } else if (sp.shape === 'donut') {
      ringFx(h.x, h.z, sp.radius, sp.color, 0.45); ringFx(h.x, h.z, sp.inner, sp.color, 0.3);
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, d = (sp.inner + sp.radius) / 2; spark(h.x + Math.sin(a) * d, 0.5, h.z + Math.cos(a) * d, sp.color, 5, 5, 0.3, 0.4, 0); }
      feedback.shake = Math.max(feedback.shake, 0.35);
    } else {
      bossBlastFx(h.x, h.z, sp.radius, sp.color);
      if (sp.linger) blot(h.x, h.z, sp.radius * 0.5, 'rgba(40,44,120,.5)', 5, sp.radius * 0.5);
      if (sp.radius > 4) feedback.shake = Math.max(feedback.shake, 0.5);
    }
  }

  function bossBlastFx(x, z, radius, color) {
    ringFx(x, z, radius, color, 0.38);
    burst(x, 0.45, z, color, 32, 6, 0.32, 0.45);
    dust(x, z, 15, 4);
  }

  function updateBossHazards() {
    let hitDamage = 0; const alive = !player.ghost && player.hp > 0;
    for (const [id, h] of bossHazards) {
      const sp = bossHazardSpec(h.kind), age = match.elapsed - h.at;
      if (age > (sp.linger || 0) + 0.75) { bossHazards.delete(id); continue; }
      if (age < 0) continue;
      if (!h.done) { h.done = true; hazardStrikeFx(h, sp); if (alive && sp.damage && hazardHits(h, sp, player)) hitDamage = Math.max(hitDamage, sp.damage); }
      else if (sp.linger && age < sp.linger && alive && hazardHits(h, sp, player)) {
        player.slowT = Math.max(player.slowT, 0.3);
        if (!(match.elapsed >= player.puddleT && match.elapsed - player.puddleT < 0.6)) { player.puddleT = match.elapsed; hitDamage = Math.max(hitDamage, sp.tick); }
      }
    }
    if (hitDamage > 0) hurtPlayer(hitDamage * DF().dmg * tDmg(), 'boss');
  }
  const bossTargets = () => [player, ...Object.values(match.network?.on ? match.network.peers : {})].filter(trackableBossTarget);
  function bossQ(e, delay, fn) { (e.q ||= []).push({ at: match.elapsed + delay, fn }); e.q.sort((a, b) => a.at - b.at); }
  function bossShots(e, count, speed, offset = 0) {
    for (let k = 0; k < count; k++) { const a = (k + offset) / count * TAU; world.enemyShots.push({ x: e.x, y: 1.2, z: e.z, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed, life: 3, source: 'boss' }); }
    ripple(e.x, e.z, 0.8);
  }
  function bossRush(e, dx, dz, windup = 0.85) { e.rushW = windup; e.ax = dx; e.az = dz; addBossHazard('rushT', e.x, e.z, match.elapsed + windup, Math.atan2(dx, dz)); }

  function castBossAttack(e, dx, dz) {
    const K = BOSSES[e.kind] || BOSSES.boss, wide = DF().storm || e.enraged;
    const attack = K.atk[e.atk] || K.wide;
    if (rosterMatchMode) rosterSession.lastAttack = e.atk;
    e.atk = (e.atk + 1) % (K.atk.length + Number(wide));
    if (rosterMatchMode) {
      rosterSession.nextAttack = e.atk;
      if (rosterSession.attack !== null) e.atk = rosterSession.attack;
      rosterNotify('attack', { label: rosterBossSkillLabel(e.kind, attack) });
    }
    e.atkN = (e.atkN || 0) + 1; sfx('bossCast');
    e.cdA = DF().cd * (e.enraged ? 0.7 : 1);
    const targets = bossTargets(), yawTo = (t) => Math.atan2(t.x - e.x, t.z - e.z), say = (text) => dmgNum(e.x, e.z, text, 'tag', 5);
    const hold = (sec) => { e.hold = match.elapsed + sec; e.cdA += sec * 0.6; };
    const cx = (x) => clamp(x, -HX + 0.6, HX - 0.6), cz = (z) => clamp(z, -HZ + 0.6, HZ - 0.6);
    switch (attack) {
      case 'stamp':
        say('盖章！');
        for (const t of targets) { haz('stamp', t.x, t.z); bossQ(e, 0.55, () => { if (trackableBossTarget(t)) haz('stamp', t.x, t.z); }); }
        break;
      case 'slash': {
        say('打叉！'); hold(1.3);
        const L = HAZ.slash.len / 2;
        for (const t of targets) { const a = yawTo(t); for (const [d, off] of [[0, PI / 4], [0, -PI / 4], [0.65, 0], [0.65, HP_]]) { const b = a + off; haz('slash', t.x - Math.sin(b) * L, t.z - Math.cos(b) * L, d, b); } }
        break;
      }
      case 'missiles':
        say(e.kind === 'dean' ? '粉笔头！' : '追踪导弹！');
        for (const target of targets) {
          const yaw = yawTo(target);
          const missile = spawn('bossMissile', cx(e.x + Math.sin(yaw) * 2), cz(e.z + Math.cos(yaw) * 2));
          if (missile) Object.assign(missile, { target, yaw, launchAt: match.elapsed + 0.35 });
        }
        break;
      case 'pull': say(e.kind === 'dean' ? '没收！' : '小心吸引！'); e.pullAt = match.elapsed + BOSS_PULL_WARNING; break;
      case 'rush': say(e.kind === 'coach' ? '折返跑！' : '冲撞！'); bossRush(e, dx, dz); e.rushN = e.kind === 'coach' ? 2 : 0; break;
      case 'slam': e.slam = 0.9; break;
      case 'summon': {
        const count = match.difficulty === 'easy' ? 6 : 10;
        for (let k = 0; k < count; k++) {
          const a = k / count * TAU, type = K.minions[k % 2 && (match.difficulty === 'hard' || e.enraged) ? 1 : 0];
          const x = cx(e.x + Math.cos(a) * 4.6), z = cz(e.z + Math.sin(a) * 4.6);
          queuedEnemySpawns.push(() => {
            const minion = spawn(type, x, z);
            if (minion) minion.spawn = 0.4;
            return minion;
          });
        }
        ripple(e.x, e.z, 1);
        break;
      }
      case 'papers': {
        const count = match.difficulty === 'hard' ? 18 : 14;
        say('卷子雨！'); bossShots(e, count, 7); bossQ(e, 0.45, () => bossShots(e, count, 7, 0.5));
        break;
      }
      case 'shout': say('安静！'); hold(1.1); for (const t of targets) haz('shout', e.x, e.z, 0, yawTo(t)); break;
      case 'shout3': {
        say('全体罚站！'); hold(1.8);
        const a = Math.atan2(dx, dz);
        for (const off of [0, 1.05, -1.05]) haz('shout', e.x, e.z, 0, a + off);
        for (const off of [0.52, -0.52, PI]) haz('shout', e.x, e.z, 0.75, a + off);
        break;
      }
      case 'lane':
        say('巡逻！');
        for (const t of targets.slice(0, 2)) { for (const k of [-2, 0, 2]) haz('lane', t.x - 23, t.z + k * 2.6, 0, HP_); for (const k of [-1, 1]) haz('lane', t.x - 23, t.z + k * 2.6, 0.75, HP_); }
        break;
      case 'throw':
        say('躲避球！'); hold(1.5);
        for (const t of targets) { const a = yawTo(t); haz('throw', e.x, e.z, 0, a); haz('throw', e.x, e.z, 0.35, a + 0.4); haz('throw', e.x, e.z, 0.35, a - 0.4); haz('throw', e.x, e.z, 0.7, a); }
        break;
      case 'whistle': say('集合！'); hold(2.1); haz('bellIn', e.x, e.z); haz('bellOut', e.x, e.z, 0.95); break;
      case 'ticks':
        say(e.kind === 'coach' ? '点名！' : '倒计时！');
        for (const t of targets) for (let i = 0; i < 4; i++) bossQ(e, i * 0.5, () => { if (trackableBossTarget(t)) haz('tick', t.x, t.z); });
        break;
      case 'ballrain':
        say('球来了！');
        for (const t of targets) for (let i = 0; i < 5; i++) { const a = rnd(0, TAU), d = i ? rnd(2, 6) : 0; haz('balldrop', cx(t.x + Math.cos(a) * d), cz(t.z + Math.sin(a) * d), i * 0.22); }
        break;
      case 'inkrain':
        say('墨水雨！');
        for (const t of targets) for (let i = 0; i < 3; i++) { const a = rnd(0, TAU), d = i ? rnd(2.5, 5) : 0; haz('ink', cx(t.x + Math.cos(a) * d), cz(t.z + Math.sin(a) * d), i * 0.3); }
        break;
      case 'flood':
        say('墨水泛滥！'); hold(1);
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; haz('ink', cx(e.x + Math.cos(a) * 6.5), cz(e.z + Math.sin(a) * 6.5), (i % 2) * 0.4); }
        break;
      case 'tent':
        say('触手！'); hold(1.7);
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; haz('tent', e.x, e.z, 0, a); haz('tent', e.x, e.z, 0.7, a + PI / 8); }
        break;
      case 'leap': {
        const t = netTarget(e) || player, w = HAZ.leap.warning;
        say('泰山压顶！'); e.leap = { x0: e.x, z0: e.z, x1: t.x, z1: t.z, t0: match.elapsed, t1: match.elapsed + w }; haz('leap', t.x, t.z); hold(w + 0.4);
        break;
      }
      case 'spiral':
        say('墨水弹幕！'); hold(2);
        for (let i = 0; i < 26; i++) bossQ(e, i * 0.075, () => { for (const o of [0, PI]) { const a = i * 0.36 + o; world.enemyShots.push({ x: e.x, y: 1.2, z: e.z, vx: Math.cos(a) * 6.5, vz: Math.sin(a) * 6.5, life: 3, source: 'boss' }); } });
        break;
    }
  }

  function updateBossMissile(e, dt) {
    if (match.elapsed < e.launchAt) return;
    e.life -= dt;
    if (!trackableBossTarget(e.target)) e.target = netTarget(e);
    if (e.life <= 0 || !e.target) { e.dead = true; return; }
    const angle = Math.atan2(e.target.x - e.x, e.target.z - e.z) - e.yaw;
    e.yaw += clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -3.2 * dt, 3.2 * dt);
    const step = ET.bossMissile.spd * dt;
    e.x += Math.sin(e.yaw) * step;
    e.z += Math.cos(e.yaw) * step;
    const hit = netTarget(e);
    if ((hit && Math.hypot(hit.x - e.x, hit.z - e.z) < 0.8) || inWall(e.x, e.z, 0.08)) {
      addBossHazard('missile', e.x, e.z, match.elapsed + BOSS_MISSILE_BLAST.warning);
      e.dead = true;
    }
  }

  function bossPullPhase() {
    return world.boss && !world.boss.dead && world.boss.pullAt ? match.elapsed - world.boss.pullAt : Infinity;
  }

  function bossGroundMesh(geometry, color, opacity, height) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    mesh.rotation.x = -HP_;
    mesh.position.y = height;
    mesh.renderOrder = 3;
    return mesh;
  }

  const bossWarningRing = new THREE.RingGeometry(0.9, 1, 48);
  const bossWarningDisc = new THREE.CircleGeometry(1, 48);
  const bossRockGeometry = new THREE.DodecahedronGeometry(1);
  const bossRockMaterial = toonOf(0xc92d3b);
  const bossWarningMeshes = Array.from({ length: 28 }, () => {

    const group = new THREE.Group();
    const rim = bossGroundMesh(bossWarningRing, BOSS_METEOR.color, 0.9, 0.1);
    const fill = bossGroundMesh(bossWarningDisc, BOSS_METEOR.color, 0.28, 0.08);
    const rock = new THREE.Mesh(bossRockGeometry, bossRockMaterial);
    rock.scale.set(0.95, 1.3, 0.85);
    const stamp = new THREE.Group();
    const stampBase = new THREE.Mesh(GEO.cyl, toonOf(0xe2453a)); stampBase.scale.set(2, 0.5, 2);
    const stampGrip = new THREE.Mesh(GEO.cyl, toonOf(0x7a4a2a)); stampGrip.scale.set(0.7, 1.4, 0.7); stampGrip.position.y = 0.9;
    stamp.add(stampBase, stampGrip);
    const ink = new THREE.Mesh(GEO.sph, toonOf(0x2b2f7a)); ink.scale.set(1.5, 2, 1.5);
    const ball = new THREE.Mesh(GEO.sph, toonOf(0xff7a2e)); ball.scale.setScalar(1.8);
    const drops = { rock, stamp, ink, ball };
    group.add(rim, fill, rock, stamp, ink, ball);
    group.visible = false;
    scene.add(group);
    return { group, rim, fill, drops };
  });
  const hazFlat = (geometry, color, opacity, y) => { const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide })); mesh.position.y = y; mesh.renderOrder = 3; return mesh; };
  const hazLineGeo = new THREE.PlaneGeometry(1, 1).rotateX(-HP_).translate(0, 0, 0.5);
  const hazConeGeo = new THREE.CircleGeometry(1, 20, HP_ - HAZ.shout.half, HAZ.shout.half * 2).rotateX(HP_);
  const hazPair = (geometry) => () => { const group = new THREE.Group(), frame = hazFlat(geometry, 0xff0000, 0.2, 0.08), fill = hazFlat(geometry, 0xff0000, 0.4, 0.1); group.add(frame, fill); group.visible = false; scene.add(group); return { group, frame, fill }; };
  const hazPools = {
    circle: bossWarningMeshes,
    line: Array.from({ length: 28 }, hazPair(hazLineGeo)),
    cone: Array.from({ length: 8 }, hazPair(hazConeGeo)),
    donut: Array.from({ length: 3 }, () => { const group = new THREE.Group(), fill = bossGroundMesh(new THREE.RingGeometry(HAZ.bellOut.inner / HAZ.bellOut.radius, 1, 64), 0xff8a3d, 0.3, 0.09); group.add(fill); group.visible = false; scene.add(group); return { group, fill }; }),
  };
  let bossLeapY = 0, bossRinging = false;
  const bossPullRings = Array.from({ length: 3 }, () => {
    const mesh = bossGroundMesh(bossWarningRing, 0xa647e3, 0.65, 0.11);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });

  function drawBossHazards() {
    const used = { circle: 0, line: 0, cone: 0, donut: 0 }; bossLeapY = 0; bossRinging = false;
    for (const h of bossHazards.values()) {
      const sp = bossHazardSpec(h.kind), remaining = h.at - match.elapsed;
      const lingering = !!sp.linger && remaining <= 0 && -remaining < sp.linger;
      if (!lingering && (h.done || remaining <= 0 || remaining > sp.warning + 0.02)) continue;
      const progress = lingering ? 1 : clamp(1 - remaining / sp.warning, 0, 1);
      if (h.kind === 'leap') bossLeapY = Math.sin(progress * PI) * 6;
      if (h.kind === 'bellIn' || h.kind === 'bellOut') bossRinging = true;
      const pool = hazPools[sp.shape]; if (used[sp.shape] >= pool.length) continue;
      const m = pool[used[sp.shape]++];
      m.group.visible = true; m.group.position.set(h.x, 0, h.z); m.group.rotation.y = h.a || 0;
      if (sp.shape === 'circle') {
        m.rim.scale.setScalar(sp.radius); m.rim.material.color.setHex(sp.color); m.rim.material.opacity = lingering ? 0.4 : 0.9;
        m.fill.scale.setScalar(sp.radius * (0.2 + progress * 0.8)); m.fill.material.color.setHex(lingering ? 0x23266e : sp.color);
        m.fill.material.opacity = lingering ? 0.62 * clamp((sp.linger + remaining) / 0.8, 0, 1) : 0.24 + progress * 0.28;
        const falling = !lingering && remaining < 0.66, y = 0.8 + 13 * (Math.max(0, remaining) / 0.66) ** 1.3;
        for (const k in m.drops) { const d = m.drops[k]; d.visible = falling && sp.drop === k; d.position.y = y; }
        m.drops.rock.rotation.set(progress * 5, progress * 7, progress * 4); m.drops.ball.rotation.set(progress * 6, 0, progress * 4);
      } else if (sp.shape === 'line') {
        m.frame.scale.set(sp.half * 2, 1, sp.len); m.fill.scale.set(sp.half * 2 * (0.15 + 0.85 * progress), 1, sp.len);
        m.frame.material.color.setHex(sp.color); m.fill.material.color.setHex(sp.color); m.fill.material.opacity = 0.22 + progress * 0.34;
      } else if (sp.shape === 'cone') {
        m.frame.scale.setScalar(sp.radius); m.fill.scale.setScalar(sp.radius * (0.2 + 0.8 * progress));
        m.frame.material.color.setHex(sp.color); m.fill.material.color.setHex(sp.color); m.fill.material.opacity = 0.22 + progress * 0.34;
      } else { m.fill.scale.setScalar(sp.radius); m.fill.material.color.setHex(sp.color); m.fill.material.opacity = 0.16 + progress * 0.4; }
    }
    for (const k in hazPools) for (let i = used[k]; i < hazPools[k].length; i++) hazPools[k][i].group.visible = false;
    const phase = bossPullPhase();
    const visible = phase >= -BOSS_PULL_WARNING - 0.02 && phase < BOSS_PULL_DURATION;
    bossPullRings.forEach((ring, i) => {
      ring.visible = visible;
      if (!visible) return;
      const inward = (Math.max(0, phase) * 1.2 + i / 3) % 1;
      ring.position.set(world.boss.x, 0.11, world.boss.z);
      ring.scale.setScalar(BOSS_PULL_RADIUS * (i === 0 ? 1 : 1 - inward * 0.88));
      ring.material.opacity = phase < 0 ? (i === 0 ? 0.66 : 0.16) : (i === 0 ? 0.8 : 0.55);
    });
  }

  return {
    bossBlastFx, updateBossHazards, bossRush, castBossAttack, updateBossMissile, bossPullPhase, drawBossHazards,
    get leapY() { return bossLeapY; },
    get ringing() { return bossRinging; },
  };
}

export { bossHazardSpec, hazardWarning, createBossAttacks };
