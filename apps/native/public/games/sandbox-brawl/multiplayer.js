import { ET, CLS_IDS, TAGS, MAXW, MAXLV, PLAYER_SPEED, DIFFICULTIES, MODES, ENDLESS_REQUIREMENT } from './game-rules.js';
import {
  match, world, STRONG_ACID_BONUSES, HX, HZ, BOSS_KINDS, bossHazards, FUSE, ACID_DURATION,
  CHOICE_SECONDS, DF, tDmg,
} from './match-state.js';
import { difficultyLevel, endlessOpen, isOpen, meta, skinOf, SKINS, isUnread, difficultyOpen } from './game-progress.js';
import { banner } from './game-banners.js';
import {
  $, ico, hide, panel, ov, show, illustration, SKILL_FORM_ICONS, titleEl, wipe, fmt,
  unreadDot, updateUnreadDot,
} from './game-ui.js';
import { STATS, player, wLevel } from './player-stats.js';
import { CLASSES } from './classmates.js';
import { WEAPONS, ALT } from './combat-catalog.js';
import { clamp, HP_, TAU, rnd } from './game-math.js';
import { healFeedback, ripple, feedback, v3 } from './hit-feedback.js';
import { advanceScholar } from './scholar.js?v=front-mirror';
import { bossHazardSpec, hazardWarning } from './boss-attacks.js';
import { taskBodies, altarPin, endTask, TASKS, plateGrid, taskHud, PLATE_C } from './map-tasks.js';
import { spark, tele, dust, ringFx, scene, drawCampusStudent, heroRig, camera } from './game-scene.js';
import * as THREE from './vendor/three.module.js';
import { toonOf } from './actor-rigs.js';
import { campusStudentScale, campusStudentDrawScale } from './campus.js?v=calm-paint';

/* ================= 联机：最多 4 人，同一张地图 =================
 * 房主跑整局（刷怪、怪的走位、大魔王、时间线、任务、宝箱、遗物），每 0.1 秒把这些发给队友。
 * 每个人自己的技能在自己这边打：打掉的血每 0.1 秒报给房主。
 * 经验条全队共用：谁捡到经验球都算全队的，经验球用同一个编号，不会重复算。
 * 升级、开宝箱、碰到遗物时整局停住，所有人各选各的，最后一个人选完才一起继续（房主等齐所有人）。
 * 倒下的人留下一个墓地，自己变成灵魂（没有伤害和技能，还能捡经验球）；
 * 活着的队友在墓地里站满 4 秒就能把他救起来。全员倒下这局结束。 */

function createMultiplayer({
  markAcid, markIce, killEnemy, spawn, hurtPlayer, sockAuraRadius, startRun, settle, showWin, showTitle,
  nextChoice, openChest, showArts, pickDeathTaunt, deathTauntCard, buildSummary, backToTitle, difficultyOptions, readNotice,
}) {
  const NET_API = (new URLSearchParams(location.search).get('api') || '/api/native/v1/games/brawl') + '/room';
  const NET_TYPES = Object.keys(ET), NET_TI = Object.fromEntries(NET_TYPES.map((t, i) => [t, i]));
  const TEAM_COLORS = ['#66c4ff', '#ffcb52', '#68dfa5', '#f7a7d3'];
  const ptags = document.createElement('div'); ptags.id = 'ptags'; ptags.hidden = true; document.body.appendChild(ptags);
  let netName = ''; try { netName = localStorage.getItem('syntara.brawl.name') || ''; } catch (e) {}
  const netHp = () => (match.network && match.network.on && match.network.host ? 1 + 0.35 * (match.network.n - 1) : 1);
  async function netPost(body) {
    let r; try { r = await fetch(NET_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch (e) { throw new Error('连不上联机服务器。网页版和 iPad 可以联机，桌面 App 暂时不行'); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j) throw new Error((j && j.error) || '连不上联机服务器。网页版和 iPad 可以联机，桌面 App 暂时不行');
    return j;
  }
  const netSend = (m) => { if (match.network) netPost({ op: 'send', code: match.network.code, key: match.network.key, m }).catch(() => {}); };
  const roomDifficultyLevel = () => Math.min(difficultyLevel(), ...match.network.room.players.map((p) => p.difficultyLevel ?? 0));
  const roomEndlessOpen = () => endlessOpen() && match.network.room.players.every((p) => p.id === match.network.id || p.endlessUnlocked);
  const myHero = () => (isOpen(CLS_IDS[match.selectedIndex]) ? CLS_IDS[match.selectedIndex] : meta.heroes[0]);
  function netOpen(res, host) {
    if (match.network && match.network.es) match.network.es.close();
    match.network = { code: res.code, key: res.key, id: res.id, host, room: res.room, on: false, n: 1, peers: {}, mir: new Map(), K: [], used: new Set(), sendT: 0, sid: 0 };
    netRunReset();
    const es = new EventSource(`${NET_API}?code=${encodeURIComponent(res.code)}&key=${encodeURIComponent(res.key)}`);
    es.onmessage = (ev) => { try { netRecv(JSON.parse(ev.data)); } catch (e) { console.warn(e); } };
    es.onerror = () => { if (es.readyState === 2) netLost('和房间的连接断了'); };
    match.network.es = es;
  }
  addEventListener('pagehide', () => { if (match.network) { try { navigator.sendBeacon(NET_API, JSON.stringify({ op: 'leave', code: match.network.code, key: match.network.key })); } catch (e) {} } });
  function netRecv(ev) {
    if (!match.network) return;
    if (ev.t === 'closed') return netLost(ev.reason || '房间关闭了');
    if (ev.t === 'room') { const gone = match.network.room.players.filter((p) => !ev.room.players.some((q) => q.id === p.id)); match.network.room = ev.room; if (match.network.on) { for (const p of gone) { delete match.network.peers[p.id]; banner(p.name + ' 离开了'); } if (match.network.host) netPhaseCheck(); } else if (lobbyOpen()) renderLobby(); return; }
    if (ev.t === 'start') { match.network.room = ev.room; return netBegin(ev.m || {}); }
    if (ev.t !== 'm' || !ev.m) return;
    const m = ev.m, from = ev.from;
    if (m.k === 'p' || m.k === 's') {
      if (m.p && match.network.on) netPeer(from, m.p);
      if (m.k === 's' && !match.network.host && match.network.on) netApply(m);
      if (m.k === 'p' && match.network.host && match.network.on) {
        const acidHits = Array.isArray(m.EA) && m.EA.length <= 472 ? m.EA : [];
        const iceHits = Array.isArray(m.EI) && m.EI.length <= 472 ? m.EI : [];
        if (acidHits.length || iceHits.length) {
          const byId = new Map(world.enemies.filter((e) => !e.dead && !e.inv).map((e) => [e.id, e]));
          for (const hit of acidHits) {
            if (!Array.isArray(hit) || hit.length !== 2) continue;
            const [id, stacks] = hit, enemy = byId.get(id);
            if (enemy && Number.isInteger(stacks) && stacks >= 0 && stacks < STRONG_ACID_BONUSES.length) markAcid(enemy, stacks);
          }
          for (const hit of iceHits) {
            if (!Array.isArray(hit) || hit.length !== 2) continue;
            const [id, freeze] = hit, enemy = byId.get(id);
            if (enemy && (freeze === 0 || freeze === 0.6 || freeze === 1.2)) markIce(enemy, freeze);
          }
        }
        if (m.D) netDamage(m.D);
        if (Array.isArray(m.G) && m.G.length) netGems(m.G);
        if (match.network.phase && m.dn === match.network.phase.id && match.network.phase.wait.delete(from)) netPhaseCheck();
      }
    }
    else if (m.k === 'st' && match.network.on && match.network.teamIds.includes(from) && validStats(m.st)) {
      match.network.finalStats.set(from, m.st);
      netReviveCredit(from, m.revives);
      refreshDmgBoard();
    }
    else if (m.k === 'end' && match.network.on && !match.network.host && from === match.network.room.host) { if (m.win) { if (match.phase !== 'win') showWin(); } else netOver(); }
  }
  // 伤害统计：每个人自己记自己的，随位置包带给队友，结束时再补发一次最终值
  const netStats = () => [Math.round(match.run.dmg), Math.round(match.run.taken), match.run.downs, match.run.rev, Math.round(match.run.top)];
  const validStats = (st) => Array.isArray(st) && st.length === 5 && st.every((v) => Number.isFinite(v) && v >= 0);
  function refreshDmgBoard() {
    const el = $('dmgBoard');
    if (el) el.outerHTML = dmgBoard();
  }
  function netReviveCredit(id, revives) {
    const count = revives?.[match.network.id], previous = match.network.reviveCredits.get(id) || 0;
    if (!Number.isSafeInteger(count) || count <= previous) return;
    match.network.reviveCredits.set(id, count);
    match.run.rev += count - previous;
    if (match.phase === 'win' || match.phase === 'dead') {
      netSend({ k: 'st', st: netStats(), revives: match.network.revives });
      refreshDmgBoard();
    }
  }
  const bigNum = (v) => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v));
  const averageDps = (damage) => bigNum(damage / Math.max(1, match.elapsed));
  const combatStatFields = $('combatStats').querySelectorAll('[data-stat]');
  function renderCombatStats() {
    for (const field of combatStatFields) {
      const id = field.dataset.stat;
      const value = id === 'dps' ? averageDps(match.run.dmg)
        : id === 'total' ? bigNum(match.run.dmg) : STATS[id].show(player.st[id]);
      if (field.textContent !== value) field.textContent = value;
    }
  }
  function dmgBoard() {
    if (!match.network?.on || match.network.n < 2) return '';
    const rows = match.network.roster.map((rp, index) => {
      const me = rp.id === match.network.id;
      const st = me ? netStats() : match.network.finalStats.get(rp.id) || match.network.liveStats.get(rp.id) || [0, 0, 0, 0, 0];
      const hero = me ? match.heroId : match.network.peers[rp.id]?.h || rp.hero;
      return { me, st, c: CLASSES[hero] || CLASSES.brawler, index, name: rp.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') };
    }).sort((a, b) => b.st[0] - a.st[0]);
    const total = rows.reduce((n, r) => n + r.st[0], 0), best = Math.max(1, rows[0].st[0]);
    const top = (k) => { const m = Math.max(...rows.map((r) => r.st[k])); return m > 0 ? m : -1; }, tk = top(1), dn = top(2), rv = top(3), hi = top(4);
    return `<div class="dmgboard" id="dmgBoard"><div class="db-head"><b>伤害统计</b><small>全队 ${bigNum(total)} · 每秒 ${bigNum(total / Math.max(1, match.elapsed))}</small></div>${rows.map((r, i) => `
    <div class="db-row${r.me ? ' me' : ''}" style="--team-color:${TEAM_COLORS[Math.max(0, r.index)]};--i:${i}">
      <div class="db-who">${ico(TAGS[r.c.tag].c, r.c.start)}<div><b>${r.name}${r.me ? '（你）' : ''}${i === 0 && r.st[0] > 0 && rows.length > 1 ? '<em>MVP</em>' : ''}</b><small>${r.c.name}</small></div></div>
      <div class="db-bar"><i><u style="width:${(r.st[0] / best * 100).toFixed(1)}%"></u></i><b>${bigNum(r.st[0])}</b><small>${total ? Math.round(r.st[0] / total * 100) : 0}%</small></div>
      <div class="db-cells"><span${r.st[4] === hi ? ' class="hot"' : ''}><b>${bigNum(r.st[4])}</b><small>最高一击</small></span><span${r.st[1] === tk ? ' class="hot"' : ''}><b>${bigNum(r.st[1])}</b><small>承伤</small></span><span${r.st[2] === dn ? ' class="hot"' : ''}><b>${r.st[2]}</b><small>倒下</small></span><span${r.st[3] === rv ? ' class="hot"' : ''}><b>${r.st[3]}</b><small>救人</small></span></div>
    </div>`).join('')}</div>`;
  }
  function netSkillLoadout(skills) {
    return skills.slice(0, MAXW).filter((entry) => {
      if (!Array.isArray(entry) || entry.length !== 3) return false;
      const [id, level, form] = entry;
      if (typeof id !== 'string' || !Object.hasOwn(WEAPONS, id) || !Number.isInteger(level) || level < 1 || level > MAXLV) return false;
      return form === 'base' || (form === 'evo' && !!WEAPONS[id].evo) || (form === 'alt' && Object.hasOwn(ALT, id));
    });
  }
  function netPeer(id, p) {
    const room = match.network.room.players.find((q) => q.id === id); if (!room) return;
    let q = match.network.peers[id]; if (!q) q = match.network.peers[id] = { id, name: room.name, x: p.x, z: p.z, ps: { ph: 0, hit: 0, seed: Math.random(), moving: 0, glowMul: 2.4 } };
    const radius = [p.x, p.z, p.sockAura].every(Number.isFinite) && p.hp > 0
      ? clamp(p.sockAura, 0, Math.hypot(2 * HX, 2 * HZ)) : 0;
    if (validStats(p.st)) match.network.liveStats.set(id, p.st);
    if (Array.isArray(p.skills)) q.skills = netSkillLoadout(p.skills);
    netReviveCredit(id, p.revives);
    Object.assign(q, { tx: p.x, tz: p.z, yaw: p.y, mv: p.m, hp: p.hp, mh: p.mh, lv: p.lv, h: p.h, sk: p.sk, dead: !!p.d, name: room.name, radius, sockSeen: performance.now() });
    q.grave = q.dead && Array.isArray(p.g) && p.g.every(Number.isFinite) ? { x: p.g[0], z: p.g[1], prog: clamp(p.g[2], 0, REVIVE_T) } : null;
    if (Array.isArray(p.heal)) {
      const [sequence, amount] = p.heal;
      if (Number.isSafeInteger(sequence) && sequence > (q.healSequence || 0) &&
          Number.isFinite(amount) && amount > 0 && amount <= p.mh) {
        q.healSequence = sequence;
        if (!q.dead) healFeedback(q, amount);
      }
    }
  }
  // 房主：队友打掉的血
  function netDamage(Dm) {
    const by = new Map(); for (const e of world.enemies) if (!e.dead) by.set(e.id, e);
    for (let i = 0; i < Dm.length; i += 2) { const e = by.get(Dm[i]); if (!e || e.dead) continue; e.hp -= Dm[i + 1]; e.hit = 1; if (e.hp <= 0) killEnemy(e, ''); }
  }
  // 追击时选最近的活人；刷怪时优先以房主为中心，房主倒下后选一名活着的队友。

  const r1 = (v) => Math.round(v * 10), r2 = (v) => Math.round(v * 100) / 100;
  function netTick(dt) {
    if (!match.network || !match.network.on) return;
    for (const p of Object.values(match.network.peers)) {
      if (p.tx == null) continue;
      const k = Math.min(1, dt * 10), dx = p.tx - p.x, dz = p.tz - p.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 8) { p.x = p.tx; p.z = p.tz; }
      else { p.x += dx * k; p.z += dz * k; }
      advanceScholar(p.ps, distance > 8 ? 0 : k * distance, p.yaw || 0, dt, PLAYER_SPEED, distance > 8 ? 0 : k * dx);
      p.ps.moving = p.mv || 0; p.ps.ph += (p.mv || 0) * dt * 14; p.ps.ghostly = p.dead;
    }
    player.ghostly = !!player.ghost;
    match.network.sendT -= dt; if (match.network.sendT > 0) return; match.network.sendT = 0.1;
    netPhaseSkipSilent();
    const me = { x: r2(player.x), z: r2(player.z), y: r2(player.yaw), m: r2(player.moving), hp: Math.ceil(player.hp), mh: Math.ceil(player.maxHp), lv: player.lvl, h: match.heroId, sk: skinOf(match.heroId), d: player.ghost ? 1 : 0, st: netStats() };
    me.skills = Object.keys(player.weapons).map((id) => [id, wLevel(id), player.evo[id] ? 'evo' : player.alt[id] ? 'alt' : 'base']);
    if (!player.ghost && player.lastHeal) me.heal = player.lastHeal;
    if (player.ghost && player.grave) me.g = [r2(player.grave.x), r2(player.grave.z), r2(player.grave.prog)];
    if (Object.keys(match.network.revives).length) me.revives = match.network.revives;
    netTeamHud(match.network);
    if (!player.ghost && player.hp > 0 && player.weapons.sock && player.alt.sock &&
        (match.phase === 'play' || match.phase === 'levelup')) me.sockAura = r2(sockAuraRadius());
    if (!match.network.host) {
      const Dm = []; for (const [nid, e] of match.network.mir) { const d = e.base - e.hp; if (d > 0.5) { Dm.push(nid, Math.round(d)); e.base = e.hp; } if (e.dead && !e.gone) { e.gone = 1; e.deadAt = match.realTime; } }
      const EA = [...match.network.acidHits], EI = [...match.network.iceHits];
      match.network.acidHits.clear();
      match.network.iceHits.clear();
      return netSend({ k: 'p', p: me, D: Dm, EA, EI, G: match.network.G.splice(0), dn: match.network.phase && match.network.phase.done ? match.network.phase.id : 0 });
    }
    const E = [], EH = [], EA = [], EI = [];
    for (const e of world.enemies) {
      if (e.dead) continue;
      E.push(e.id, NET_TI[e.type], r1(e.x), r1(e.z), Math.max(1, Math.round(e.hp / e.maxHp * 1000)), (e.giant ? 1 : 0) | (e.inv ? 2 : 0), e.fuse > 0 ? r1(e.fuse) : 0);
      // 血量随刷出时的波次和难度而定，队友用房主的实际数值。
      EH.push(Math.max(0.01, r2(e.hp)), r2(e.maxHp));
      if (e.acid > 0) EA.push([e.id, r2(e.acid), r2(Math.max(0, e.strongAcid || 0)), e.acidStacks || 0]);
      if (e.chill > 0 || e.frz > 0) EI.push([e.id, r2(Math.max(0, e.chill || 0)), r2(Math.max(0, e.frz))]);
    }
    const S = []; for (const b of world.enemyShots) { if (!b.nid) b.nid = ++match.network.sid; S.push(b.nid, r1(b.x), r1(b.z), r1(b.vx), r1(b.vz), r1(b.life), b.rig === 'chalkP' ? 1 : b.source === 'boss' ? 2 : 0, b.dmg || 8); }
    const B = world.boss && !world.boss.dead ? [world.boss.id, world.boss.atkN || 0, r2(world.boss.slam || 0), r2(world.boss.rushW || 0), r2(world.boss.rushT || 0), r2(world.boss.ax || 0), r2(world.boss.az || 0), world.boss.enraged ? 1 : 0, r2(world.boss.pullAt || 0), BOSS_KINDS.indexOf(world.boss.kind)] : null;
    const H = [...bossHazards.values()].map((h) => [h.id, h.kind, r2(h.x), r2(h.z), r2(h.at), r2(h.a || 0)]);
    netPhaseTry();
    const CH = []; for (const c of world.chests) { c.id = c.id || ++world.sequence; CH.push(c.id, r1(c.x), r1(c.z), c.sp ? 1 : 0); }
    const AL = []; for (const a of world.altars) { a.id = a.id || ++world.sequence; AL.push(a.id, r1(a.x), r1(a.z)); }
    netSend({ k: 's', p: me, T: r2(match.elapsed), NB: Number.isFinite(match.nextBoss) ? r2(match.nextBoss) : null, E, EH, EA, EI, S, B, H, K: match.network.K.splice(0), X: [r2(player.xp), player.need, player.lvl], C: match.network.C.splice(0), CH, AL, TK: netTaskPack(), TE: match.network.TE, PH: match.network.phase ? match.network.PH : null, PW: match.network.phase ? [...match.network.phase.wait] : null });
    // 全员倒下：这局结束
    if (player.ghost && match.network.room.players.every((p) => p.id === match.network.id || match.network.peers[p.id]?.dead)) { netSend({ k: 'end', win: 0 }); netOver(); }
  }
  // 队友：用房主发来的快照更新本地的怪
  function netApply(m) {
    if (match.phase === 'win' || match.phase === 'dead') return;
    if (Math.abs(match.elapsed - m.T) > 0.4) match.elapsed = m.T;
    if (m.NB === null || Number.isFinite(m.NB)) match.nextBoss = m.NB ?? Infinity;
    const E = m.E || [], seen = new Set();
    for (let i = 0; i < E.length; i += 7) {
      const nid = E[i], x = E[i + 2] / 10, z = E[i + 3] / 10; seen.add(nid);
      const j = i / 7 * 2, snapshotHp = m.EH?.[j], snapshotMaxHp = m.EH?.[j + 1];
      const hasHp = Number.isFinite(snapshotHp) && snapshotHp > 0 && Number.isFinite(snapshotMaxHp) && snapshotMaxHp >= snapshotHp;
      let e = match.network.mir.get(nid);
      if (e?.dead && e.deadAt != null && match.realTime - e.deadAt > 1.5) { match.network.mir.delete(nid); e = null; }
      if (!e) {
        const type = NET_TYPES[E[i + 1]];
        if (!type) continue;
        match.network.mirroring = true; e = spawn(type, x, z); match.network.mirroring = false;
        if (!e) continue;
        e.nid = nid; e.spawn = 0;
        if (E[i + 5] & 1) { e.giant = 1; e.size *= 2.4; e.r *= 2.4; }
        if (hasHp) e.maxHp = snapshotMaxHp;
        e.hp = hasHp ? snapshotHp : e.maxHp * E[i + 4] / 1000;
        e.base = e.hp;
        match.network.mir.set(nid, e);
      }
      if (e.dead) continue;
      const hostHp = hasHp ? snapshotHp : e.maxHp * E[i + 4] / 1000;
      const unsent = Math.max(0, e.base - e.hp); e.hp = Math.min(e.hp, hostHp - unsent); e.base = e.hp + unsent;
      e.nx = x; e.nz = z; e.inv = !!(E[i + 5] & 2); e.under = e.inv; if (E[i + 6]) { e.fuse = E[i + 6] / 10; e.fuseMax = e.fuseMax || FUSE; } else e.fuse = 0;
    }
    if (Array.isArray(m.EA) && m.EA.length <= 472) {
      for (const status of m.EA) {
        if (!Array.isArray(status) || status.length !== 4) continue;
        const [id, remaining, strongRemaining, stacks] = status, e = match.network.mir.get(id);
        if (!e || e.dead || !Number.isFinite(remaining) || remaining <= 0 || remaining > ACID_DURATION) continue;
        e.acid = Math.max(e.acid, remaining);
        if (Number.isFinite(strongRemaining) && strongRemaining > 0 && strongRemaining <= ACID_DURATION &&
            Number.isInteger(stacks) && stacks > 0 && stacks < STRONG_ACID_BONUSES.length) {
          e.acidStacks = Math.max(e.strongAcid > 0 ? e.acidStacks : 0, stacks);
          e.strongAcid = Math.max(e.strongAcid || 0, strongRemaining);
        }
      }
    }
    if (Array.isArray(m.EI) && m.EI.length <= 472) {
      for (const status of m.EI) {
        if (!Array.isArray(status) || status.length !== 3) continue;
        const [id, chill, frozen] = status, e = match.network.mir.get(id);
        if (!e || e.dead) continue;
        if (Number.isFinite(chill) && chill > 0 && chill <= 1.5) e.chill = Math.max(e.chill || 0, chill);
        if (Number.isFinite(frozen) && frozen > 0 && frozen <= 1.2 && e.type !== 'boss') e.frz = Math.max(e.frz, frozen);
      }
    }
    for (const nid of m.K || []) { const e = match.network.mir.get(nid); if (e && !e.dead) killEnemy(e, ''); }
    for (const [nid, e] of match.network.mir) if (!seen.has(nid)) { if (!e.dead) e.dead = true; match.network.mir.delete(nid); }
    const B = m.B; if (B) { const e = match.network.mir.get(B[0]); if (e && !e.dead) { world.boss = e; e.kind = BOSS_KINDS[B[9]] || 'boss'; if (!meta.seen.includes(e.kind)) meta.seen.push(e.kind); $('bossBar').hidden = false; $('hud').classList.add('boss'); if (B[1] !== e.atkN) { e.atkN = B[1]; e.slam = B[2]; e.rushW = B[3]; e.rushT = B[4]; e.ax = B[5]; e.az = B[6]; e.rushHit = false; } e.enraged = !!B[7]; } }
    else if (world.boss && !world.boss.dead) { world.boss = null; $('bossBar').hidden = true; $('hud').classList.remove('boss'); }
    if (m.T >= match.network.bossSnapshotT) {
      match.network.bossSnapshotT = m.T;
      if (world.boss && B) {
        world.boss.pullAt = B[8] || 0;
        for (const [id, kind, x, z, at, a] of m.H || []) {
          if (!bossHazards.has(id) && match.elapsed - at < (bossHazardSpec(kind).linger || 0) + 0.75) { bossHazards.set(id, { id, kind, x, z, at, a: a || 0 }); if (at > match.elapsed) hazardWarning(kind, x, z); }
        }
      } else bossHazards.clear();
    }
    const S = m.S || [], out = [];
    for (let i = 0; i < S.length; i += 8) { if (match.network.used.has(S[i])) continue; const old = world.enemyShots.find((b) => b.nid === S[i]); const b = old || { nid: S[i] }; Object.assign(b, { x: S[i + 1] / 10, y: 1, z: S[i + 2] / 10, vx: S[i + 3] / 10, vz: S[i + 4] / 10, life: S[i + 5] / 10, rig: S[i + 6] === 1 ? 'chalkP' : undefined, dmg: S[i + 7], source: S[i + 6] === 1 ? 'chalk' : S[i + 6] === 2 ? 'boss' : 'ghost' }); out.push(b); }
    for (const b of world.enemyShots) if (b.life <= 0 && b.nid) match.network.used.add(b.nid);
    world.enemyShots = out; if (match.network.used.size > 4000) match.network.used.clear();
    // 全队共用的经验条、被捡走的经验球、宝箱、遗物、任务、一起选的阶段
    if (Array.isArray(m.X)) { player.xp = m.X[0]; player.need = m.X[1]; player.lvl = m.X[2]; }
    if (Array.isArray(m.C) && m.C.length) { for (const gid of m.C) match.network.gotG.add(gid); world.gems = world.gems.filter((g) => !g.gid || !match.network.gotG.has(g.gid)); }
    netWorld(m);
    netPhaseSync(m.PH, m.PW);
  }

  function netRunReset() {
    Object.assign(match.network, { phase: null, PH: null, PW: null, phId: 0, lastPh: 0, lvQ: 0, q: [], gotG: new Set(), C: [], G: [], gc: 0, TE: null, bossSnapshotT: -1, liveStats: new Map(), finalStats: new Map(), revives: {}, reviveCredits: new Map(), acidHits: new Map(), iceHits: new Map() });
  }
  // 捡到经验球：联机时报给房主，房主按编号去重后加到全队的经验条上
  function netXp(g, v) {
    if (!match.network || !match.network.on) { player.xp += v; return; }
    if (!g.gid) g.gid = match.network.id + '.' + (++match.network.gc);
    if (match.network.gotG.has(g.gid)) return;
    if (match.network.host) { match.network.gotG.add(g.gid); match.network.C.push(g.gid); player.xp += v; }
    else { match.network.G.push(g.gid, r2(v)); player.xp += v; }
  }
  function netGems(G) {
    let any = false;
    for (let i = 0; i + 1 < G.length; i += 2) {
      const gid = G[i], v = G[i + 1];
      if (typeof gid !== 'string' || gid.length > 40 || !Number.isFinite(v) || v < 0 || v > 5000 || match.network.gotG.has(gid)) continue;
      match.network.gotG.add(gid); match.network.C.push(gid); player.xp += v; any = true;
    }
    if (any) world.gems = world.gems.filter((g) => !g.gid || !match.network.gotG.has(g.gid));
  }
  // 房主：谁（自己或还站着的队友）碰到宝箱、遗物，就排进「一起选」的队列
  function netPickups() {
    if (match.network.phase || match.phase === 'win' || match.phase === 'dead') return;
    const bodies = taskBodies(), whoOf = (b) => (b === player ? match.network.id : b.id);
    for (const c of world.chests) { const b = bodies.find((o) => Math.hypot(o.x - c.x, o.z - c.z) < 1.3); if (b) { world.chests = world.chests.filter((q) => q !== c); match.network.q.push({ kind: 'ch', a: c.sp ? 1 : 0, who: whoOf(b) }); break; } }
    for (const a of world.altars) { const b = bodies.find((o) => Math.hypot(o.x - a.x, o.z - a.z) < 1.6); if (b) { world.altars = world.altars.filter((q) => q !== a); match.network.q.push({ kind: 'al', who: whoOf(b) }); break; } }
  }
  function netTaskPack() {
    if (!world.task) return null;
    return { id: world.task.id, type: world.task.type, x: r2(world.task.x), z: r2(world.task.z), t: r2(world.task.t), max: world.task.max, prog: r2(world.task.prog), need: world.task.need, rad: world.task.rad, step: world.task.step || 0, order: world.task.order || null,
      lit: world.task.plates ? world.task.plates.map((p) => (p.lit ? 1 : 0)) : null, dirt: world.task.dirt ? world.task.dirt.map((q) => [r2(q.x), r2(q.z), r2(q.s), q.on ? 1 : 0]) : null };
  }
  // 队友：用房主的快照更新宝箱、遗物、任务
  function netWorld(m) {
    const CH = m.CH || [], oldC = new Map(world.chests.map((c) => [c.id, c])); world.chests = [];
    for (let i = 0; i + 3 < CH.length; i += 4) world.chests.push(oldC.get(CH[i]) || { id: CH[i], x: CH[i + 1] / 10, z: CH[i + 2] / 10, sp: CH[i + 3] });
    const AL = m.AL || [], oldA = new Map(world.altars.map((a) => [a.id, a])), had = world.altars.length; world.altars = [];
    for (let i = 0; i + 2 < AL.length; i += 3) world.altars.push(oldA.get(AL[i]) || { id: AL[i], x: AL[i + 1] / 10, z: AL[i + 2] / 10, age: 0, fresh: 1 });
    if (world.altars.some((a) => a.fresh)) { for (const a of world.altars) delete a.fresh; if (!had) altarPin(); }
    const TK = m.TK;
    if (world.task && (!TK || TK.id !== world.task.id)) endTask(!!(Array.isArray(m.TE) && m.TE[0] === world.task.id && m.TE[1]));
    if (!TK || !TASKS[TK.type]) return;
    if (!world.task) {
      world.task = { id: TK.id, type: TK.type, x: TK.x, z: TK.z, t: TK.t, max: TK.max, prog: TK.prog, need: TK.need, rad: TK.rad, age: 0 };
      if (Array.isArray(TK.dirt)) world.task.dirt = TK.dirt.map(([x, z, s, on]) => ({ x, z, s, on: !!on }));
      if (TK.type === 'traps') { world.task.order = TK.order || [0, 1, 2, 3]; world.task.step = TK.step; world.task.plates = plateGrid(TK.need, world.task.x, world.task.z); world.task.plates.forEach((p, i) => { p.lit = !!(TK.lit && TK.lit[i]); }); }
      banner('新任务', TASKS[world.task.type].name); ripple(world.task.x, world.task.z, 1); taskHud(); world.taskHudTime = 0;
      return;
    }
    world.task.t = TK.t; world.task.prog = TK.prog;
    if (world.task.dirt && Array.isArray(TK.dirt)) world.task.dirt.forEach((q, i) => { if (q.on && TK.dirt[i] && !TK.dirt[i][3]) { q.on = false; spark(q.x, 0.3, q.z, 0xffffff, 10, 3.5, 0.32, 0.45); } });
    if (world.task.plates && Array.isArray(TK.lit)) {
      if (TK.step < world.task.step) for (const p of world.task.plates) p.bad = 1;
      world.task.plates.forEach((p, i) => { const lit = !!TK.lit[i]; if (lit && !p.lit) { p.flash = 1; spark(p.x, 0.5, p.z, PLATE_C[p.i], 24, 5, 0.38, 0.55); } p.lit = lit; });
      world.task.step = TK.step;
    }
  }
  // 队友这边的任务只做动画，进度听房主的
  function netTaskTick(dt) {
    if (!world.task) return;
    world.task.t -= dt; world.task.age += dt;
    if (world.task.plates) for (const p of world.task.plates) { p.flash = Math.max(0, p.flash - dt * 3); p.bad = Math.max(0, p.bad - dt * 2.5); }
  }
  /* ---- 一起选：升级 / 宝箱 / 遗物 ----
   * 房主排队，一次只开一个阶段；阶段编号放在每个快照里（PH），队友看到新编号就停下来选。
   * 选完的人在自己的消息里带上 dn（阶段编号），房主等齐房间里所有人后清掉 PH，大家一起继续。 */
  function netPhaseTry() {
    if (match.network.phase || match.phase === 'win' || match.phase === 'dead' || match.phase === 'title') return;
    let it = null;
    if (match.network.lvQ > 0) { it = { kind: 'lv', n: match.network.lvQ, a: player.lvl }; match.network.lvQ = 0; }
    else if (match.network.q.length) it = match.network.q.shift();
    if (!it) return;
    const id = ++match.network.phId;
    match.network.PH = [id, it.kind, it.n || 0, it.a || 0, it.who || ''];
    match.network.phase = { id, done: false, at: performance.now(), wait: new Set(match.network.room.players.map((p) => p.id)) };
    netEnterPhase(match.network.PH);
  }
  function netEnterPhase(PH) {
    const [id, kind, n, a, who] = PH;
    if (!match.network.phase || match.network.phase.id !== id) match.network.phase = { id, done: false };
    match.network.lastPh = id;
    player.vx = player.vz = 0; player.moving = 0;
    hide(); match.phase = 'levelup';
    const name = who && who !== match.network.id ? (match.network.room.players.find((p) => p.id === who) || { name: '队友' }).name : '';
    if (kind === 'lv') { if (!match.network.host) player.lvl = a; match.pendingLevels += n; nextChoice(); }
    else if (kind === 'ch') { if (name) banner(`${name} 开了宝箱`, '大家各选一个'); openChest({ x: player.x, z: player.z, sp: a }); }
    else if (kind === 'al') { if (name) banner(`${name} 找到了遗物`, '大家各选一个'); showArts(); }
    else nextChoice();
  }
  function netChoiceDone() {
    const ph = match.network.phase; if (!ph || ph.done) return;
    ph.done = true; match.phase = 'levelup';
    netWaitText(match.network.host ? [...ph.wait] : match.network.PW || []);
    if (match.network.host && ph.wait.delete(match.network.id)) netPhaseCheck();
  }
  function netWaitText(ids) {
    const names = ids.filter((id) => id !== match.network.id).map((id) => (match.network.room.players.find((p) => p.id === id) || {}).name).filter(Boolean);
    const text = names.length ? `${names.join('、')} 还在选` : '马上继续';
    const el = panel.querySelector('.nwait');
    if (el && !ov.hidden) { if (el.textContent !== text) el.textContent = text; return; }
    show(`<h2>等队友选完</h2><p class="nwait">${text}</p><p>所有人选完后一起继续，怪也在等。超过 ${CHOICE_SECONDS} 秒没选会自动选第一张。</p>`, 'frame nwaitp');
  }
  function netPhaseCheck() {
    const ph = match.network.phase; if (!ph || !ph.wait) return;
    for (const id of [...ph.wait]) if (!match.network.room.players.some((p) => p.id === id)) ph.wait.delete(id);
    if (ph.wait.size) { if (ph.done) netWaitText([...ph.wait]); return; }
    netLeavePhase();
  }
  // 切到后台的队友连消息都不发，倒计时也传不过来：太久没动静就不等了。
  function netPhaseSkipSilent() {
    const ph = match.network.phase, now = performance.now();
    if (!match.network.host || !ph?.wait || now - ph.at < CHOICE_SECONDS * 1000) return;
    const silent = [...ph.wait].filter((id) => id !== match.network.id && now - (match.network.peers[id]?.sockSeen ?? ph.at) > CHOICE_SECONDS * 1000);
    for (const id of silent) ph.wait.delete(id);
    if (silent.length) netPhaseCheck();
  }
  function netLeavePhase() {
    match.network.phase = null; match.network.PH = null;
    if (match.phase === 'levelup') { hide(); match.phase = 'play'; }
    player.iframe = Math.max(player.iframe, 1);
  }
  function netPhaseSync(PH, PW) {
    match.network.PW = PW;
    if (match.network.phase && (!PH || PH[0] !== match.network.phase.id)) netLeavePhase();
    if (Array.isArray(PH) && !match.network.phase && PH[0] > match.network.lastPh) netEnterPhase(PH);
    if (match.network.phase && match.network.phase.done && Array.isArray(PW)) netWaitText(PW);
  }
  // 队友这边的怪：平滑跟到房主给的位置；大魔王的砸地和冲撞在本地按时间结算
  function netMirrorStep(e, dt) {
    if (e.type === 'bossMissile' && e.nx != null && Math.hypot(e.nx - e.x, e.nz - e.z) > 0.02) e.yaw = Math.atan2(e.nx - e.x, e.nz - e.z);
    if (e.nx != null) { const dx = e.nx - e.x, dz = e.nz - e.z, d = Math.hypot(dx, dz); if (d > 6) { e.x = e.nx; e.z = e.nz; } else { const k = Math.min(1, dt * 10); e.x += dx * k; e.z += dz * k; } e.moving = d > 0.05 ? 1 : 0; e.ph += Math.min(d, 1) * dt * 30; }
    if (e.fuse > 0) e.fuse = Math.max(0.01, e.fuse - dt);
    if (e.type !== 'boss') return;
    const pd = Math.hypot(player.x - e.x, player.z - e.z);
    if (e.slam > 0) { e.slam -= dt; tele.visible = true; tele.position.set(e.x, 0.05, e.z); tele.scale.setScalar(6.8 * (1 - e.slam / 0.9) + 0.5); tele.material.opacity = 0.15 + 0.25 * (1 - e.slam / 0.9);
      if (e.slam <= 0) { tele.visible = false; ripple(e.x, e.z, 1.8); feedback.shake = 0.6; dust(e.x, e.z, 50, 9); ringFx(e.x, e.z, 7, 0xff5a4a, 0.4); if (pd < 7.2) hurtPlayer(32 * DF().dmg * tDmg(), e.type); } }
    if (e.rushW > 0) { e.rushW -= dt; if (e.rushW <= 0) e.rushT = 0.75; }
    else if (e.rushT > 0) { e.rushT -= dt; dust(e.x, e.z, 3, 5); if (!e.rushHit && pd < e.r + 1) { e.rushHit = true; hurtPlayer(34 * DF().dmg * tDmg(), e.type); } }
  }
  const GRAVE_R = 1.8, REVIVE_T = 4;
  function netDie() {
    player.ghost = 1; match.run.downs++;
    player.hp = 0;
    player.healPending = 0;
    player.slowT = 0;
    player.grave = { x: player.x, z: player.z, prog: 0 };
    hide();
    match.phase = 'play';
    match.deathTaunt = pickDeathTaunt();
    const reviveHint = '你变成了灵魂：没有伤害和技能，还能捡经验球。队友在你的墓地里站 4 秒就能救你';
    banner('你倒下了', match.deathTaunt
      ? `<span class="down-taunt">${match.deathTaunt.speaker}：「${match.deathTaunt.line}」</span>${reviveHint}`
      : reviveHint);
  }
  // 灵魂：队友站在墓地圈里就累积复活进度，离开会慢慢退回去
  function netGhostStep(dt) {
    const g = player.grave; if (!g) return;
    let rescuer, distance = GRAVE_R;
    for (const id of match.network.teamIds) {
      const p = match.network.peers[id];
      if (!p || p.dead || p.hp <= 0) continue;
      const candidate = Math.hypot(p.x - g.x, p.z - g.z);
      if (candidate < distance) { rescuer = id; distance = candidate; }
    }
    g.prog = rescuer ? g.prog + dt : Math.max(0, g.prog - dt * 0.5);
    if (!rescuer || g.prog < REVIVE_T) return;
    match.network.revives[rescuer] = (match.network.revives[rescuer] || 0) + 1;
    player.ghost = 0; player.ghostly = false; player.grave = null; match.deathTaunt = null; match.defeatSource = null; player.downAt = null; player.riseAt = match.realTime;
    player.x = g.x; player.z = g.z; player.vx = player.vz = 0;
    player.hp = player.maxHp * 0.5; player.iframe = 2.5;
    ripple(player.x, player.z, 1.4); spark(player.x, 0.8, player.z, 0xffd23f, 90, 9, 0.45, 0.9); ringFx(player.x, player.z, GRAVE_R + 0.6, 0x7fffb0, 0.5);
    banner('队友把你救起来了');
  }
  const graveFx = TEAM_COLORS.map((color) => {
    const g = new THREE.Group(), flat = (geo, color, opacity, y) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); m.rotation.x = -HP_; m.position.y = y; g.add(m); return m; };
    flat(new THREE.CircleGeometry(GRAVE_R, 48), color, 0.18, 0.04);
    const ring = flat(new THREE.RingGeometry(GRAVE_R - 0.14, GRAVE_R, 56), color, 0.85, 0.05);
    const fill = flat(new THREE.CircleGeometry(1, 48), color, 0.5, 0.045);
    const stoneMat = toonOf(Number.parseInt(color.slice(1), 16));
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.7, 0.22), stoneMat); slab.position.y = 0.35; g.add(slab);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 24), stoneMat); cap.rotation.x = HP_; cap.position.y = 0.7; g.add(cap);
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 10, 0, TAU, 0, HP_), toonOf(0x8a6a4a)); mound.scale.set(1, 0.32, 1.4); mound.position.set(0, 0, 0.7); g.add(mound);
    g.visible = false; g.userData = { ring, fill }; scene.add(g); return g;
  });
  const teamRingGeo = new THREE.RingGeometry(0.66 * campusStudentScale, 0.82 * campusStudentScale, 36);
  const teamRings = TEAM_COLORS.map((color) => {
    const ring = new THREE.Mesh(teamRingGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.94, depthWrite: false }));
    ring.rotation.x = -HP_;
    ring.visible = false;
    scene.add(ring);
    return ring;
  });

  function drawGraves(team) {
    graveFx.forEach((g, i) => {
      const id = team.teamIds[i];
      const p = id === team.id ? player : team.peers[id];
      const v = p && (p === player ? p.ghost : p.dead) && p.grave;
      g.visible = !!v; if (!v) return;
      g.position.set(v.x, 0, v.z);
      const k = v.prog / REVIVE_T, { ring, fill } = g.userData;
      fill.visible = k > 0.01; fill.scale.setScalar(Math.max(0.01, k) * (GRAVE_R - 0.14));
      ring.material.opacity = 0.75 + 0.15 * Math.sin(match.realTime * (k > 0 ? 10 : 3));
      if (Math.random() < 0.15) spark(v.x + rnd(-1, 1), 0.2, v.z + rnd(-1, 1), TEAM_COLORS[i], 1, 0.6, 0.3, 0.9, -2);
    });
  }
  const teamEl = $('team');
  function netTeamHud(team) {
    const html = team.room.players.filter((rp) => rp.id !== team.id).map((rp) => {
      const index = team.teamIds.indexOf(rp.id);
      const peer = team.peers[rp.id];
      const c = CLASSES[peer?.h || rp.hero] || CLASSES.brawler;
      const dead = peer?.dead, hp = peer?.hp || 0, mh = peer?.mh || 1;
      const prog = peer?.grave?.prog ?? 0;
      const w = dead ? (prog / REVIVE_T) * 100 : Math.max(0, Math.min(1, hp / mh)) * 100;
      const right = dead ? (prog > 0 ? `救援中 ${Math.round((prog / REVIVE_T) * 100)}%` : '灵魂') : `${Math.max(0, hp)}/${mh}`;
      const name = rp.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const damage = team.liveStats.get(rp.id)?.[0];
      const dps = damage === undefined ? '—' : averageDps(damage);
      const skills = peer?.skills?.map(([id, level, form]) => {
        const skill = WEAPONS[id];
        const label = `${form === 'alt' ? ALT[id].name : form === 'evo' ? skill.evo.name : skill.name} Lv ${level}`;
        return `<span class="tm-skill" role="img" aria-label="${label}" title="${label}">${illustration(SKILL_FORM_ICONS[form], id)}<span aria-hidden="true">${form === 'base' ? level : '★'}</span></span>`;
      }).join('') || '';
      return `<div class="tm frame${dead ? ' dead' : ''}" data-seat="${index + 1}" style="--team-color:${TEAM_COLORS[index]}">${ico(TAGS[c.tag].c, c.start)}<div>
      <b><span>${name}</span><small>${right}</small></b><i><u style="width:${w.toFixed(1)}%"></u></i>
      <div class="tm-loadout">${skills ? `<div class="tm-skills" role="group" aria-label="技能">${skills}</div>` : ''}<span class="tm-dps">DPS <strong>${dps}</strong></span></div>
    </div></div>`;
    }).join('');
    teamEl.hidden = html.length === 0;
    if (teamEl.dataset.sig !== html) { teamEl.dataset.sig = html; teamEl.innerHTML = html; }
  }
  function drawPeers(team) {
    teamRings.forEach((ring, i) => {
      const id = team.teamIds[i];
      const me = id === team.id;
      const p = me ? player : team.peers[id];
      ring.visible = !!p && !(me ? p.ghost : p.dead);
      if (ring.visible) {
        ring.position.set(p.x, 0.06, p.z);
        ring.scale.setScalar(campusStudentDrawScale(p.x, p.z) / campusStudentScale);
      }
      if (!p || me || !CLASSES[p.h]) return;
      const ps = p.ps;
      if (p.dead && !ps.wasDown) { ps.wasDown = true; ps.downAt = match.realTime; }
      else if (!p.dead && ps.wasDown) { ps.wasDown = false; ps.downAt = null; ps.riseAt = match.realTime; }
      if (p.dead && ps.downAt != null && match.realTime - ps.downAt > 1.2) ps.downAt = null;
      const lift = p.dead && ps.downAt == null ? 0.35 + Math.sin(match.realTime * 3 + ps.seed * 9) * 0.12 : 0;
      drawCampusStudent(heroRig(p.h, SKINS[p.sk] ? p.sk : ''), p.ps, p.x, lift, p.z, p.yaw || 0);
    });
  }

  const peerMarkers = TEAM_COLORS.map((color, i) => {
    const el = document.createElement('div');
    el.className = 'pmarker';
    el.hidden = true;
    el.dataset.seat = i + 1;
    el.style.setProperty('--team-color', color);
    el.innerHTML = `<span class="team-no">${i + 1}</span><div class="pmarker-info"><b class="pmarker-label"></b><i class="pmarker-health"><u></u></i></div><small class="pmarker-distance"></small><svg class="pmarker-arrow" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h11m-5-5 5 5-5 5"/></svg>`;
    ptags.appendChild(el);
    const [, info, distance, arrow] = el.children;
    return { el, label: info.firstElementChild, health: info.querySelector('u'), distance, arrow };
  });

  function drawPeerMarkers(team) {
    ptags.hidden = false;
    camera.updateMatrixWorld();
    const width = innerWidth, height = innerHeight;
    const cx = width / 2, cy = height / 2;
    const left = 48, right = width - left;
    const top = Math.min(height * 0.29, width <= 720 ? 116 : 74);
    const bottom = height - Math.min(height * 0.25, width <= 720 ? 103 : 83);
    const axes = camera.projectionMatrix.elements;
    const edges = [[], [], [], []];
    const teamBounds = teamEl.getBoundingClientRect();

    peerMarkers.forEach((marker, i) => {
      const id = team.teamIds[i];
      const me = id === team.id;
      const p = me ? player : team.peers[id];
      const dead = p && (me ? p.ghost : p.dead);
      const target = dead ? p.grave : me ? null : p;
      marker.el.hidden = !target;
      if (!target) return;

      marker.el.classList.toggle('grave', !!dead);
      const name = me ? '你的坟墓' : dead ? `${p.name}的坟墓` : p.name;
      if (marker.label.textContent !== name) marker.label.textContent = name;
      v3.set(target.x, dead ? 1.15 : 2.65 * campusStudentDrawScale(target.x, target.z), target.z).applyMatrix4(camera.matrixWorldInverse);
      const depth = camera.isOrthographicCamera ? 1 : Math.max(Math.abs(v3.z), 0.001);
      const dx = cx * axes[0] * v3.x / depth;
      const dy = -cy * axes[5] * v3.y / depth || (v3.z >= 0 && !dx ? 1 : 0);
      const x = cx + dx, y = cy + dy;
      const outside = v3.z >= 0 || x < left || x > right || y < top || y > bottom;
      marker.el.classList.toggle('offscreen', outside);
      if (!outside) {
        marker.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        if (!dead) marker.health.style.width = `${p.mh ? clamp(p.hp / p.mh, 0, 1) * 100 : 0}%`;
        return;
      }

      const horizontal = dx < 0 ? left : right;
      const vertical = dy < 0 ? top : bottom;
      const tx = Math.abs((horizontal - cx) / dx), ty = Math.abs((vertical - cy) / dy);
      const side = tx < ty ? (dx < 0 ? 0 : 1) : (dy < 0 ? 2 : 3);
      const scale = Math.min(tx, ty);
      const distance = Math.round(Math.hypot(target.x - player.x, target.z - player.z));
      const text = `${dead ? '墓 · ' : ''}${distance}米`;
      if (marker.distance.textContent !== text) marker.distance.textContent = text;
      marker.arrow.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      edges[side].push({ marker, x: cx + dx * scale, y: cy + dy * scale });
    });

    edges.forEach((entries, side) => {
      if (!entries.length) return;
      const vertical = side < 2, axis = vertical ? 'y' : 'x';
      const min = vertical ? top : left, max = vertical ? bottom : right;
      const gap = Math.min(vertical ? 34 : 92, (max - min) / Math.max(1, entries.length - 1));
      entries.sort((a, b) => a[axis] - b[axis]);
      let next = min;
      entries.forEach((entry, i) => {
        entry[axis] = clamp(entry[axis], next, max - gap * (entries.length - i - 1));
        next = entry[axis] + gap;
        if (side === 0 && entry.y + 14 >= teamBounds.top && entry.y - 14 <= teamBounds.bottom) entry.x = Math.min(right, teamBounds.right + 48);
        entry.marker.el.style.transform = `translate(${entry.x}px, ${entry.y}px) translate(-50%, -50%)`;
      });
    });
  }

  function netBegin(m) {
    match.difficulty = DIFFICULTIES.includes(m.d) ? m.d : 'easy'; match.mode = m.mode === 'endless' ? 'endless' : 'std';
    const me = match.network.room.players.find((p) => p.id === match.network.id), hero = me && CLASSES[me.hero] && isOpen(me.hero) ? me.hero : myHero();
    match.selectedIndex = CLS_IDS.indexOf(hero); match.network.n = match.network.room.players.length; match.network.on = true; match.network.peers = {}; match.network.mir.clear(); match.network.K = []; match.network.used.clear(); netRunReset();
    match.network.roster = match.network.room.players;
    match.network.teamIds = match.network.roster.map((p) => p.id);
    const idx = match.network.room.players.findIndex((p) => p.id === match.network.id);
    hide(); titleEl.hidden = true;
    wipe(() => { startRun(); player.ghost = 0; player.ghostly = false; player.grave = null; player.x = (idx - (match.network.n - 1) / 2) * 1.8; banner(match.network.n > 1 ? `${match.network.n} 人联机` : '联机（一个人）', match.mode === 'std' ? '一起撑到 10:00，打倒期末 Boss' : '无尽模式：一起撑得越久越好'); });
  }
  function netOver() {
    if (match.phase === 'dead' || match.phase === 'win') return;
    match.phase = 'dead'; $('stage').classList.add('dead'); const gain = settle(false); netSend({ k: 'st', st: netStats(), revives: match.network.revives });
    show(`<div class="eyebrow">联机 · ${MODES[match.mode].name} · ${DF().name}</div><h2>全员倒下了</h2>
    ${deathTauntCard(match.deathTaunt)}
    <div class="stats"><div style="--i:0"><b>${fmt(match.elapsed)}</b><small>撑了</small></div><div style="--i:1"><b>${player.kills}</b><small>击倒</small></div><div style="--i:2"><b>${player.lvl}</b><small>等级</small></div><div style="--i:3"><b>+${gain}</b><small>积分</small></div></div>
    ${dmgBoard()}${buildSummary()}<div class="actions"><button class="primary" id="nback">回联机大厅</button><button id="nhome">离开房间</button></div>`);
    $('nback').onclick = () => netToLobby(); $('nhome').onclick = () => netLeave();
  }
  function netToLobby() { if (match.network) { match.network.on = false; match.network.peers = {}; if (match.network.host) netPost({ op: 'reset', code: match.network.code, key: match.network.key }).catch(() => {}); } wipe(() => { showTitle('home'); netLobby(); }); }
  function netLeave() {
    const was = match.network; match.network = null; if (was) { was.es && was.es.close(); netPost({ op: 'leave', code: was.code, key: was.key }).catch(() => {}); }
    if (match.phase !== 'title') { settle(false); wipe(() => showTitle('home')); } else { hide(); backToTitle(); }
  }
  function netLost(reason) {
    const was = match.network; if (!was) return; match.network = null; was.es && was.es.close();
    const inRun = match.phase !== 'title';
    show(`<h2>联机断开了</h2><p>${reason}。</p><div class="actions"><button class="primary" id="nlok">回首页</button></div>`);
    $('nlok').onclick = () => { hide(); if (inRun) { settle(false); wipe(() => showTitle('home')); } else backToTitle(); };
  }
  const lobbyOpen = () => !ov.hidden && panel.classList.contains('lobby');
  function netLobby() { if (match.phase === 'title') titleEl.hidden = true; renderLobby(); }
  function renderLobby(err = '') {
    if (!match.network) {
      show(`<h2>联机</h2><p>最多 4 人一起打同一局。房主负责刷怪和 Boss，经验条全队共用，升级、宝箱、遗物大家一起停下来选。</p>
      <div class="nrow"><input id="nName" maxlength="12" placeholder="你的名字" value="${netName.replace(/"/g, '')}"><button class="primary" id="nCreate">建房间</button></div>
      <div class="nrow"><input id="nCode" maxlength="4" placeholder="房间码" autocomplete="off"><button id="nJoin">加入</button></div>
      <p class="err" id="nErr">${err}</p><div class="actions"><button id="nClose">返回</button></div>`, 'frame lobby');
      const nm = () => { netName = $('nName').value.trim().slice(0, 12) || '同学'; try { localStorage.setItem('syntara.brawl.name', netName); } catch (e) {} return netName; };
      const busy = (b) => { $('nCreate').disabled = $('nJoin').disabled = b; };
      const roomPlayer = () => {
        const hero = myHero();
        return { name: nm(), hero, skin: skinOf(hero), difficultyLevel: difficultyLevel(), endlessUnlocked: endlessOpen() };
      };
      $('nCreate').onclick = async () => { busy(true); try { const r = await netPost({ op: 'create', ...roomPlayer() }); netOpen(r, true); renderLobby(); } catch (e) { renderLobby(e.message); } };
      $('nJoin').onclick = async () => { const code = $('nCode').value.trim().toUpperCase(); if (code.length !== 4) return renderLobby('房间码是 4 位'); busy(true); try { const r = await netPost({ op: 'join', code, ...roomPlayer() }); netOpen(r, false); renderLobby(); } catch (e) { renderLobby(e.message); } };
      $('nCode').onkeydown = (e) => { if (e.key === 'Enter') $('nJoin').click(); };
      $('nClose').onclick = () => { hide(); backToTitle(); };
      return;
    }
    const R_ = match.network.room, me = R_.players.find((p) => p.id === match.network.id), host = match.network.id === R_.host, mine = me ? me.hero : myHero();
    const canPlayEndless = roomEndlessOpen();
    const endlessRequirement = endlessOpen() ? '等队友通关标准模式的困难难度' : ENDLESS_REQUIREMENT;
    if (host && match.mode === 'endless' && !canPlayEndless) match.mode = 'std';
    const slot = (p) => { const c = CLASSES[p.hero] || CLASSES.brawler; return `<div class="pl ${p.id === match.network.id ? 'me' : ''}">${ico(TAGS[c.tag].c, c.start)}<div>${p.name}${p.id === R_.host ? '（房主）' : ''}<small>${c.name}${SKINS[p.skin] ? ' · ' + SKINS[p.skin].n : ''}</small></div></div>`; };
    show(`<h2>房间 <span class="code">${R_.code}</span></h2><p>把房间码告诉同学，他们在首页点「联机」输入就能进来。最多 4 人。</p>
    <div class="plist">${R_.players.map(slot).join('')}${Array.from({ length: 4 - R_.players.length }, () => '<div class="pl empty">等人加入</div>').join('')}</div>
    <h3>我用</h3><div class="chips">${CLS_IDS.filter(isOpen).map((id) => `<button class="chip ${id === mine ? 'sel' : ''}" data-h="${id}"${unreadDot(isUnread(`heroes:${id}`))}>${ico(TAGS[CLASSES[id].tag].c, CLASSES[id].start)}${CLASSES[id].short || CLASSES[id].name}</button>`).join('')}</div>
    ${host ? `<h3>难度</h3><div class="opts3">${difficultyOptions(roomDifficultyLevel())}</div>
      <h3>模式</h3><div class="opts2">${Object.keys(MODES).map((m) => { const lk = m === 'endless' && !canPlayEndless; return `<button class="opt ${m === match.mode && !lk ? 'on' : ''} ${lk ? 'lk' : ''}" data-m="${m}" ${lk ? 'disabled' : ''}><b>${MODES[m].name}</b>${lk ? `<small>${endlessRequirement}</small>` : ''}</button>`; }).join('')}</div>` : `<p>房主选难度后开局。</p>`}
    <p class="err">${err}</p>
    <div class="actions">${host ? `<button class="primary big" id="nGo" ${R_.started ? 'disabled' : ''}>开局${R_.players.length > 1 ? `（${R_.players.length} 人）` : ''}</button>` : '<button class="primary" disabled>等房主开局…</button>'}<button id="nLeave">离开房间</button></div>`, 'frame lobby');
    panel.querySelectorAll('[data-h]').forEach((b) => b.onclick = () => {
      match.selectedIndex = CLS_IDS.indexOf(b.dataset.h);
      if (readNotice(`heroes:${b.dataset.h}`)) updateUnreadDot(b, false);
      netPost({ op: 'hello', code: match.network.code, key: match.network.key, hero: b.dataset.h, skin: skinOf(b.dataset.h), difficultyLevel: difficultyLevel(), endlessUnlocked: endlessOpen() }).then((r) => { if (match.network) { match.network.room = r.room; renderLobby(); } }).catch((e) => renderLobby(e.message));
    });
    panel.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { match.difficulty = b.dataset.d; renderLobby(); });
    panel.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => { match.mode = b.dataset.m; renderLobby(); });
    if ($('nGo')) $('nGo').onclick = () => { if (!difficultyOpen(match.difficulty, roomDifficultyLevel()) || (match.mode === 'endless' && !roomEndlessOpen())) return renderLobby(); $('nGo').disabled = true; netPost({ op: 'start', code: match.network.code, key: match.network.key, m: { d: match.difficulty, mode: match.mode } }).catch((e) => renderLobby(e.message)); };
    $('nLeave').onclick = () => netLeave();
  }

  return {
    ptags, netHp, netPost, netSend, netStats, renderCombatStats, dmgBoard, netTick, netXp, netPickups, netTaskTick,
    netChoiceDone, netMirrorStep, netDie, netGhostStep, graveFx, teamRings, drawGraves, teamEl, netTeamHud,
    drawPeers, drawPeerMarkers, netToLobby, netLeave, netLobby, renderLobby,
  };
}

export { createMultiplayer };
