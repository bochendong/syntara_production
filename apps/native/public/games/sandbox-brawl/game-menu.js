import {
  study, nextStudyReward, hasUnread, meta, freeDrawReady, GROWTH_COST_STEP, growthCost,
  growthTotal, GROWTH_STATS, growthLevel, GROWTH_CAP, growthBonusLabel, growthRefund,
  endlessOpen, isUnread, achReward, SKINS, DEF0, PRICE, FRAGMENT_POOLS, itemExtraLevels,
  relicLevelDamage, artLevelHp, itemLevel, fragmentCount, fragmentComplete, ITEM_MAX_LEVEL,
  FRAGMENT_REFUND, fragmentCost, G_ULT, G_SKINS, gItem, RC, RN, isOpen, fragmentDrops,
  fragmentKey, fragmentName, fragmentOwned, FRAGMENT_LABEL, skinHow, skillOpen, altOwned,
  FRAGMENT_UNLOCK, gachaNoticeKey, GACHA_POOLS, FREE_DRAW_POOL, GACHA, usesFreeDraw,
  gachaCost, gachaHero, newDrawItem,
} from './game-progress.js';
import {
  titleEl, unreadDot, ico, illustratedBadge, $, show, panel, illustration, hide, fmt,
  updateUnreadDot, REDUCED, codexIcon, SKILL_FORM_ICONS, wipe, confetti,
} from './game-ui.js';
import { STATS } from './player-stats.js';
import { CLASSES } from './classmates.js';
import {
  DIFFS, ENDLESS_REQUIREMENT, CLS_IDS, PLAYER_SPEED, TAGS, SKILL_GAIN_LABELS, LVUP,
  skillUpgradeAmounts, SP, MON_ORDER, MON_INFO, MON_MORE, MON_C,
} from './game-rules.js';
import { RIGS_DEF, heroSkinParts, toonOf, GEO, outlineMat } from './actor-rigs.js';
import * as THREE from './vendor/three.module.js';
import { WEAPONS, ALT } from './combat-catalog.js';
import { createGachaTheater, spinTurns, CAST_TIME, CONTACT_TIME, CARD_TIME } from './gacha-theater.js';

function createGameMenu({
  progress, renderer, gameAudio, gachaPreview, practiceLink,
  getTime, isTitle, setStep, backToTitle, renderPrep, netLobby,
}) {
  const {
    ACH, achFor, hasUnreadDraw, readNotice, resetGrowth, buyGrowth, buy,
    drawableHeroes, remainingGachaHeroes, canGachaDraw,
  } = progress;

  function studyChip() {
    if (!study) return '';
    const next = nextStudyReward();
    const left = next ? Math.max(1, next.days - Math.max(study.streak, 0)) : 0;
    return `<div class="studyChip" id="hStudy"><b>连续学习 ${study.streak} 天</b>${next ? `<span>再学 ${left} 天解锁${next.label}「${next.name}」</span>` : '<span>限定奖励已全部解锁</span>'}</div>`;
  }

  function renderHome(focusId = 'hGo') {
    titleEl.className = 'home';
    titleEl.innerHTML = `<div class="homeTop"><div class="logo" role="heading" aria-level="1" aria-label="${document.title}">${[...document.title].map((ch, i) => `<span aria-hidden="true" style="--i:${i}">${ch}</span>`).join('')}</div>
    <div class="tagline">拖延、错题、手机、DDL 都长出了腿</div>${studyChip()}</div>
    <button class="homeHelp" id="hHow">怎么玩</button>
    <nav class="homeLinks homeLinksLeft" aria-label="成就和图鉴">
      <button id="hAch"${unreadDot(hasUnread('ach'))}>${ico('#eaa43a', 'star')}成就</button>
      <button id="hBook"${unreadDot(meta.unread.length > 0)}>${ico('#5289dc', 'rollcall')}图鉴</button>
    </nav>
    <nav class="homeLinks homeLinksRight" aria-label="排行、抽卡和成长">
      <button id="hRank">${ico('#36a680', 'crown')}排行</button>
      <button id="hGacha"${unreadDot(hasUnreadDraw() || freeDrawReady())}>${ico('#d86f93', 'sparkle')}抽卡</button>
      <button id="hGrowth">${illustratedBadge('stats', 'xp', STATS.xp.c)}成长</button>
    </nav>
    <div class="homeBot"><button class="primary big" id="hGo"${unreadDot(hasUnread('heroes'))}>开始</button><button id="hNet">联机</button></div>`;
    $('hGo').onclick = () => { setStep('prep'); renderPrep(true); };
    $('hNet').onclick = netLobby;
    $('hHow').onclick = showHow;
    $('hBook').onclick = () => showCodex();
    $('hAch').onclick = showAch;
    $('hRank').onclick = showRanking;
    $('hGacha').onclick = () => openGacha();
    $('hGrowth').onclick = showGrowth;
    $(focusId).focus({ preventScroll: true });
  }
  function showGrowth() {
    titleEl.hidden = true;
    show(`<div class="chead"><h2>成长</h2><span class="pts" id="growthBalance"></span></div>
    <p>永久提升所有同学的开局属性和对局结算积分。每买一次，下一次升级就贵 ${GROWTH_COST_STEP} 积分。</p>
    <div class="growth-list" aria-label="基础属性"></div>
    <p id="growthResetNote" role="status" hidden></p>
    <div class="actions" id="growthActions">
      <button class="primary" id="growthClose">关闭</button>
      <button id="growthReset">重置</button>
    </div>
    <div class="actions" id="growthConfirm" hidden>
      <button id="growthCancel">取消</button>
      <button class="primary" id="growthApplyReset">确认重置</button>
    </div>`, 'frame growth');
    const list = panel.querySelector('.growth-list');
    const close = $('growthClose');
    const reset = $('growthReset');
    const note = $('growthResetNote');
    const actions = $('growthActions');
    const confirm = $('growthConfirm');
    const cancel = $('growthCancel');
    function showResetConfirmation(open) {
      actions.hidden = open;
      confirm.hidden = !open;
      note.hidden = !open;
      list.inert = open;
    }
    function renderGrowth() {
      const cost = growthCost();
      $('growthBalance').textContent = `积分 ${meta.pts}`;
      reset.disabled = growthTotal() === 0;
      list.innerHTML = Object.keys(GROWTH_STATS).map((id) => {
        const name = id === 'points' ? '积分获取倍率' : STATS[id].name;
        const level = growthLevel(id), maxed = level >= GROWTH_CAP;
        const current = growthBonusLabel(id, level);
        const next = maxed ? '' : ` → ${growthBonusLabel(id, level + 1)}`;
        const label = maxed ? '已满级' : `${cost} 积分升级`;
        return `<div class="growth-row">
        ${id === 'points' ? ico('#ed9b32', 'star', 30) : illustration('stats', id)}
        <div><b>${name}</b> <small>${level} / ${GROWTH_CAP} 级</small><span>${current}${next}</span></div>
        <button type="button" data-growth="${id}" aria-label="${name}，${label}" ${maxed || meta.pts < cost ? 'disabled' : ''}>${label}</button>
      </div>`;
      }).join('');
      list.querySelectorAll('[data-growth]').forEach((button) => {
        button.onclick = () => {
          const id = button.dataset.growth;
          if (!buyGrowth(id)) return;
          note.hidden = true;
          renderGrowth();
          const next = list.querySelector(`[data-growth="${id}"]:enabled`) || close;
          next.focus({ preventScroll: true });
        };
      });
    }
    reset.onclick = () => {
      note.textContent = `重置会清空所有成长等级，返还 ${growthRefund()} 积分。`;
      showResetConfirmation(true);
      cancel.focus({ preventScroll: true });
    };
    cancel.onclick = () => {
      showResetConfirmation(false);
      reset.focus({ preventScroll: true });
    };
    $('growthApplyReset').onclick = () => {
      const refund = resetGrowth();
      showResetConfirmation(false);
      renderGrowth();
      note.textContent = `已返还 ${refund} 积分。`;
      note.hidden = false;
      close.focus({ preventScroll: true });
    };
    close.onclick = () => { hide(); titleEl.hidden = false; renderHome('hGrowth'); };
    renderGrowth();
    close.focus({ preventScroll: true });
  }
  function showRanking() {
    const rows = meta.top.map(({ h, d, t }, index) => {
      const hero = CLASSES[h]?.name || '同学';
      const difficulty = DIFFS[d]?.name;
      return `<li><span>${index + 1}. ${hero}${difficulty ? ` · ${difficulty}` : ''}</span><b>${fmt(t)}</b></li>`;
    });
    const empty = endlessOpen() ? '还没有无尽记录' : ENDLESS_REQUIREMENT;
    titleEl.hidden = true;
    show(`<h2>无尽排行</h2>
    ${rows.length ? `<ol class="lb">${rows.join('')}</ol>` : `<p>${empty}</p>`}
    <div class="actions"><button class="primary" id="rankClose">关闭</button></div>`, 'frame ranking');
    $('rankClose').onclick = () => { hide(); titleEl.hidden = false; renderHome('hRank'); };
    $('rankClose').focus();
  }
  function showAch() {
    if (isTitle()) titleEl.hidden = true;
    const doneCount = ACH.filter((a) => meta.ach.includes(a.id)).length;
    show(`<div class="chead"><h2>成就</h2><span class="pts">已达成 ${doneCount} / ${ACH.length}</span></div>
    <div class="codex-columns ach-columns">
      <section class="cgrid" aria-label="选择成就">${ACH.map((a) => {
          const done = meta.ach.includes(a.id);
          return `<button type="button" class="ctile${done ? '' : ' lock'}" aria-pressed="false" aria-controls="achDetail"${unreadDot(isUnread(`ach:${a.id}`))}>
          <span class="crelic">${illustration('ach', a.id)}</span><span>${a.n}</span>
        </button>`;
        }).join('')}</section>
      <section id="achDetail" class="cdetail ach-detail" aria-label="成就详情" aria-live="polite" tabindex="0"></section>
    </div>
    <div class="actions"><button class="primary" id="aok">关闭</button></div>`, 'frame codex achievements');
    const tiles = panel.querySelectorAll('.ctile');
    const detail = $('achDetail');
    let selected = -1;
    function select(index) {
      if (index === selected) return;
      if (selected >= 0) {
        tiles[selected].classList.remove('sel');
        tiles[selected].setAttribute('aria-pressed', 'false');
      }
      selected = index;
      tiles[index].classList.add('sel');
      tiles[index].setAttribute('aria-pressed', 'true');
      const a = ACH[index];
      const done = meta.ach.includes(a.id);
      const goal = !done && a.goal?.();
      const progress = goal ? Math.min(goal[0], goal[1]) : 0;
      detail.innerHTML = `
      <div class="codex-art ach-art${done ? '' : ' locked'}">${illustration('ach', a.id)}</div>
      <div class="ach-detail-head"><h3>${a.n}</h3><span class="ach-status${done ? ' done' : ''}">${done ? '已达成' : '未达成'}</span></div>
      <dl class="ach-facts">
        <div><dt>达成条件</dt><dd>${a.d}${goal ? `
          <div class="ach-progress"><div class="mini" role="progressbar" aria-label="成就进度" aria-valuenow="${progress}" aria-valuemax="${goal[1]}"><i style="width:${progress / goal[1] * 100}%"></i></div><small>${progress} / ${goal[1]}</small></div>` : ''}</dd></div>
        <div><dt>奖励</dt><dd>${achReward(a)}${a.note ? `<small>${a.note}</small>` : ''}</dd></div>
      </dl>`;
      detail.scrollTop = 0;
    }
    tiles.forEach((tile, index) => tile.onclick = () => {
      select(index);
      if (readNotice(`ach:${ACH[index].id}`)) updateUnreadDot(tile, false);
    });
    select(0);
    $('aok').onclick = () => { hide(); if (isTitle()) { backToTitle(); $('hAch')?.focus(); } };
    tiles[0].focus({ preventScroll: true });
  }

  const skinPortraits = new Map();
  function skinPortrait(hero, skinId, rigId) {
    const key = rigId ? 'rig:' + rigId : skinId || hero;
    if (skinPortraits.has(key)) return skinPortraits.get(key);

    const parts = rigId ? RIGS_DEF[rigId] : skinId ? heroSkinParts(hero, SKINS[skinId]) : RIGS_DEF['hero_' + hero];
    const portrait = new THREE.Scene();
    const model = new THREE.Group();
    const materials = new Map();
    for (const [shape, color, position, scale, rotation, effect, outlined, map] of parts) {
      const glow = effect.includes('glow');
      const materialKey = map ?? color + (glow ? 0x1000000 : 0);
      if (!materials.has(materialKey)) {
        const material = map ? new THREE.MeshBasicMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide })
          : glow ? new THREE.MeshBasicMaterial({ color }) : toonOf(color);
        materials.set(materialKey, material);
      }
      const part = new THREE.Mesh(GEO[shape], materials.get(materialKey));
      part.position.fromArray(position);
      part.scale.fromArray(scale);
      if (rotation) part.rotation.fromArray(rotation);
      if (map) part.rotation.y = Math.atan2(1.6, 5);
      if (outlined) {
        const outline = new THREE.Mesh(part.geometry, outlineMat);
        outline.scale.setScalar(1.15);
        part.add(outline);
      }
      model.add(part);
    }
    if (rigId) { model.scale.setScalar(0.62); model.position.y = 0.1; }
    portrait.add(model, new THREE.AmbientLight(0xfff4e6, 1.35));
    const light = new THREE.DirectionalLight(0xfff0d8, 1.7);
    light.position.set(-3, 6, 5);
    portrait.add(light);
    const view = new THREE.OrthographicCamera(-1.3, 1.3, 1.3, -1.3, 0.1, 20);
    view.position.set(1.6, 2, 5);
    view.lookAt(0, 1.04, 0);

    const size = 256;
    const target = new THREE.WebGLRenderTarget(size, size);
    const previousTarget = renderer.getRenderTarget();
    const previousColor = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    const pixels = new Uint8Array(size * size * 4);
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.render(portrait, view);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(previousColor, previousAlpha);
      target.dispose();
      materials.forEach((material) => material.dispose());
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    const image = context.createImageData(size, size);
    const srgb = Uint8ClampedArray.from({ length: 256 }, (_, channel) => {
      const value = channel / 255;
      return 255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);
    });
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = ((size - 1 - y) * size + x) * 4;
        const to = (y * size + x) * 4;
        image.data.set([srgb[pixels[from]], srgb[pixels[from + 1]], srgb[pixels[from + 2]], pixels[from + 3]], to);
      }
    }
    context.putImageData(image, 0, 0);
    const url = canvas.toDataURL();
    skinPortraits.set(key, url);
    return url;
  }

  let cdxTab = 'heroes';
  function heroStats(hero) {
    const maxHp = Math.max(...CLS_IDS.map((id) => CLASSES[id].hp));
    const speedFill = (PLAYER_SPEED - 4.6) / 1.2;
    const weapon = WEAPONS[hero.start];
    return `<div class="hstats" style="--c:${TAGS[hero.tag].c}">
    <div><span>生命</span><div class="mini"><i style="width:${hero.hp / maxHp * 100}%"></i></div><b>${hero.hp}</b></div>
    <div><span>移速</span><div class="mini"><i style="width:${speedFill * 100}%"></i></div><b>${PLAYER_SPEED.toFixed(1)}</b></div>
    <div class="wp"><span>武器</span>${illustratedBadge('skills', hero.start, weapon.c)}<span>${weapon.name}</span></div>
  </div>`;
  }
  const howGet = (kind, id) => { const a = achFor(kind, id); return DEF0[kind] && DEF0[kind].includes(id) ? '一开始就有' : a ? `达成成就「${a.n}」：${a.d}` : `用 ${PRICE[kind]} 积分兑换`; };
  const tagOf = (kind, id) => achFor(kind, id) ? '成就' : `${PRICE[kind]} 积分`;
  function itemLevelBonus(kind, id) {
    const item = FRAGMENT_POOLS[kind][id];
    if (item.pointsRate || item.pointsFlat || item.pointsWin) {
      const extra = itemExtraLevels(kind, id);
      if (!extra) return '';
      const bonus = item.pointsRate ? `+${extra}% 结算积分` : `+${extra} 积分`;
      return `${kind === 'relics' ? '每件' : ''}${item.pointsWin ? '通关时' : ''}额外提供 ${bonus}`;
    }
    if (kind === 'relics') {
      const damage = relicLevelDamage(id);
      return damage ? `每件额外提供 +${Number((damage * 100).toFixed(1))}% 基础伤害` : '';
    }
    if (kind === 'arts') {
      const hp = artLevelHp(id);
      return hp ? `拾取时额外提供 +${hp} 生命上限` : '';
    }
    return '';
  }
  function fragmentProgress(kind, id) {
    const level = itemLevel(kind, id);
    const count = fragmentCount(kind, id);
    const complete = fragmentComplete(kind, level);
    const next = level ? `升到 Lv ${level + 1}` : '解锁';
    const bonus = itemLevelBonus(kind, id);
    return `<div class="fragment-progress">${kind !== 'skills' && level ? `<b>Lv ${level} / ${ITEM_MAX_LEVEL}</b>` : ''}
    ${complete ? `<span>${kind === 'skills' ? '已解锁' : '已满级'} · 再抽到返 ${FRAGMENT_REFUND} 积分 / 碎片</span>` : `<span>${next} · ${count} / ${fragmentCost(kind, level)} 碎片</span><progress aria-label="${next}所需碎片" value="${count}" max="${fragmentCost(kind, level)}"></progress>`}
    ${bonus ? `<small>局内${bonus}</small>` : ''}</div>`;
  }
  function codexItems(tab, drawPool) {
    if (tab === 'gacha') {
      const prizeIds = [...(!drawPool || drawPool === 'skills' ? G_ULT : []), ...(!drawPool || drawPool === 'skins' ? G_SKINS : [])];
      const prizes = prizeIds.map((id) => { const ult = id.startsWith('ult_'), q = gItem({ id }), r = ult ? 2 : SKINS[id].r, w = ult && WEAPONS[id.slice(4)];
      return { id, name: q.name, c: RC[r], ic: ult ? q.ic : SKINS[id].h, iconCategory: ult ? 'alternateUltimates' : 'heroes', open: ult ? meta.ults.includes(id.slice(4)) : meta.skins.includes(id), tag: RN[r], desc: ult
        ? `传说 · ${w.name}的第二种终极形态：${ALT[id.slice(4)].desc}。<b>怎么获得：</b>只能在大鹅抽卡里抽到。抽到以后，这个技能升到 Lv 10 时可以在原来的「${w.evo.name}」和它之间二选一。`
        : `${RN[r]}皮肤 · ${CLASSES[SKINS[id].h].name}。${SKINS[id].aura ? '换一套配色，头顶光环，脚下一圈光。' : '换一套配色。'}<b>怎么获得：</b>只能在大鹅抽卡里抽到。抽到后在准备页选这位同学时换上。` }; });
      const heroes = !drawPool || drawPool === 'heroes' ? drawableHeroes.map((id) => ({
        id: `hero_${id}`, name: CLASSES[id].name, c: RC[1], ic: id, iconCategory: 'heroes',
        open: isOpen(id), tag: RN[1], desc: `${CLASSES[id].desc}。抽到后直接解锁，在准备页可以选这位同学。`,
      })) : [];
      const fragments = !drawPool || drawPool === 'skills' ? Object.entries(FRAGMENT_POOLS).flatMap(([kind, pool]) => Object.keys(pool).filter((id) => fragmentDrops(kind, id)).map((id) => ({
        id: fragmentKey(kind, id), name: `${fragmentName(kind, id)}碎片`, c: pool[id].c ?? RC[1], ic: id,
        iconCategory: kind, open: fragmentOwned(kind, id), progress: fragmentProgress(kind, id),
        desc: `${FRAGMENT_LABEL[kind]}碎片。普通掉落 4 枚，稀有掉落 8 枚。`,
      }))) : [];
      return [...prizes, ...heroes, ...fragments];
    }
    if (tab === 'ach') return ACH.map((a) => ({ id: a.id, name: a.n, c: '#ffaa1e', ic: a.ic, open: meta.ach.includes(a.id), mon: true, desc: `${a.d}${a.note ? '，' + a.note : ''}。奖励：${achReward(a)}。${meta.ach.includes(a.id) ? '已达成。' : ''}` }));
    if (tab === 'heroes') return CLS_IDS.map((id) => { const c = CLASSES[id]; const sk = Object.keys(SKINS).filter((k) => SKINS[k].h === id).map((k) => `${SKINS[k].n}（${SKINS[k].study ? `限定，${skinHow(k)}` : RN[SKINS[k].r]}）`).join('、'); return { id, name: c.name, short: c.short, c: TAGS[c.tag].c, ic: c.start, open: isOpen(id), kind: achFor('heroes', id) ? null : 'heroes', tag: tagOf('heroes', id), hint: howGet('heroes', id), desc: `${TAGS[c.tag].name} · ${c.desc}。加入后这个技能也会进入技能池。<b>怎么获得：</b>${howGet('heroes', id)}。皮肤：${sk}。` }; });
    if (tab === 'skills') return Object.entries(WEAPONS).map(([id, weapon]) => {
      const open = skillOpen(id);
      const item = { id, name: weapon.name, c: weapon.c, ic: id, open, progress: fragmentProgress('skills', id) };
      if (!open) return item;
      const alt = ALT[id];
      const altDesc = alt && (altOwned(id)
        ? `<b>第二种终极形态「${alt.name}」</b>：${alt.desc}。Lv 10 时二选一。`
        : `第二种终极形态「${alt.name}」可通过大鹅抽卡解锁。`);
      return { ...item, desc: `${TAGS[weapon.tag].name}。${weapon.desc}。每升一级：${SKILL_GAIN_LABELS[LVUP[id]]} +${skillUpgradeAmounts(id).join('%／+')}%。Lv 4 和 Lv 8 各注入一次元素，Lv 10 变成终极形态「${weapon.evo.name}」：${weapon.evo.desc}。${altDesc || ''}特殊升级（完成地图任务开宝箱拿）：${SP[id].map((x) => x[1]).join('、')}。` };
    });
    if (tab === 'arts' || tab === 'relics') return Object.entries(FRAGMENT_POOLS[tab]).map(([id, item]) => {
      const level = itemLevel(tab, id);
      const achievement = achFor(tab, id);
      const pickup = tab === 'arts' ? '对局里在金色光柱下三选一。' : '对局里通过怪物掉落或精英宝箱三选一。同一件可以叠加。';
      return {
        id, name: item.name, c: item.c ?? TAGS[item.tag]?.c ?? '#b8433a', open: level > 0,
        level, progress: item.study && !level ? '' : fragmentProgress(tab, id), tag: item.study ? `连学 ${item.study} 天` : `${fragmentCount(tab, id)} / ${FRAGMENT_UNLOCK} 碎片`,
        desc: `${item.desc}。${pickup}${item.study ? `<b>怎么获得：</b>限定饰品，连续学习 ${item.study} 天解锁（每天至少提交一道题）。` : ''}${achievement && !level ? `达成成就「${achievement.n}」也能解锁。` : ''}`,
      };
    });
    return MON_ORDER.map((id) => { const m = MON_INFO[id] || MON_MORE[id], seen = meta.seen.includes(id); return { id, name: seen ? m[0] : '？？？', c: seen ? MON_C[id] : '#a89a92', ic: seen ? m[0][0] : '?', open: seen, mon: true, desc: seen ? m[1] + '。' : '还没遇到过，对局里见到一次就会记下来。' }; });
  }
  function sendSkillDemo(frame, skill, form) {
    const origin = location.origin === 'null' ? '*' : location.origin;
    frame.contentWindow?.postMessage({ type: 'sandbox-brawl:skill-demo', skill, form }, origin);
  }

  function codexNoticeKey(category, id) {
    if (category !== 'gacha') return `${category}:${id}`;
    return id.includes(':') ? id : gachaNoticeKey(id);
  }
  function codexItemUnread(category, item) {
    if (isUnread(codexNoticeKey(category, item.id))) return true;
    if (category === 'skills') return item.open && isUnread(`ults:${item.id}`);
    if (category === 'heroes') return meta.skins.some((id) => SKINS[id]?.h === item.id && isUnread(`skins:${id}`));
    return false;
  }
  function codexTabUnread(category) {
    if (category === 'gacha') return hasUnreadDraw();
    if (category === 'skills' && meta.ults.some((id) => skillOpen(id) && isUnread(`ults:${id}`))) return true;
    return hasUnread(category) || (category === 'heroes' && hasUnread('skins'));
  }

  function showCodex(tab = cdxTab, sel, drawPool) {
    if (isTitle()) titleEl.hidden = true;
    const tabs = { heroes: '同学', skills: '技能', arts: '遗物', relics: '饰品', gacha: drawPool ? `${GACHA_POOLS[drawPool]}奖池` : '抽卡奖池', ach: '成就', mons: '怪物' };
    show(`<div class="chead"><h2>图鉴</h2><span class="pts">积分 <b>${meta.pts}</b></span></div>
    <div class="codex-columns">
      <section class="codex-selection" aria-label="图鉴选择">
        <div class="ctabs">${Object.entries(tabs).map(([key, name]) => `<button data-t="${key}" aria-pressed="false">${name}</button>`).join('')}<span></span></div>
        <div class="cgrid"></div>
      </section>
      <section class="cdetail" aria-label="图鉴预览" tabindex="0">
        <div class="codex-art"></div>
      </section>
    </div>
    <div class="actions"><button class="primary" id="cok">关闭</button></div>`, 'frame codex');
    const tabButtons = panel.querySelectorAll('[data-t]');
    const grid = panel.querySelector('.cgrid');
    const detail = panel.querySelector('.cdetail');
    const art = detail.querySelector('.codex-art');
    let previewFrame = null;
    let previewSkill = null;
    let previewForm = 'base';

    function readCodexNotice(key, item, tile, button = tile) {
      if (!readNotice(key)) return;
      if (button !== tile) updateUnreadDot(button, false);
      updateUnreadDot(tile, codexItemUnread(cdxTab, item));
      tabButtons.forEach((tabButton) => updateUnreadDot(tabButton, codexTabUnread(tabButton.dataset.t)));
    }

    function select(item, tile) {
      const previous = grid.querySelector('.ctile.sel');
      if (previous === tile) return;
      previous?.classList.remove('sel');
      previous?.setAttribute('aria-pressed', 'false');
      tile.classList.add('sel');
      tile.setAttribute('aria-pressed', 'true');

      const price = PRICE[item.kind];
      const nameOnly = cdxTab === 'skills' && !item.open;
      const canPreviewSkill = cdxTab === 'skills' && item.open;
      const animateSkill = canPreviewSkill && !REDUCED;
      previewForm = 'base';
      art.hidden = nameOnly;
      art.classList.toggle('locked', !item.open);
      art.style.setProperty('--preview-color', item.c);
      if (animateSkill) {
        previewSkill = item.id;
        if (!previewFrame) {
          previewFrame = document.createElement('iframe');
          previewFrame.className = 'codex-skill-preview';
          previewFrame.src = './index.html?skill-demo';
          previewFrame.tabIndex = -1;
          const frame = previewFrame;
          frame.onload = () => {
            if (frame === previewFrame && frame.isConnected) sendSkillDemo(frame, previewSkill, previewForm);
          };
          art.replaceChildren(previewFrame);
        } else {
          sendSkillDemo(previewFrame, previewSkill, previewForm);
        }
        previewFrame.title = `${item.name}技能动画`;
      } else {
        previewFrame = null;
        previewSkill = null;
        art.innerHTML = nameOnly ? '' : codexIcon(item, cdxTab);
      }
      while (art.nextElementSibling) art.nextElementSibling.remove();
      art.insertAdjacentHTML('afterend', `<h3>${item.name}${item.open && !item.mon ? '<em>已拥有</em>' : ''}</h3>`);
      detail.scrollTop = 0;
      if (item.progress) detail.insertAdjacentHTML('beforeend', item.progress);
      if (nameOnly) return;
      detail.insertAdjacentHTML('beforeend', `
      ${cdxTab === 'heroes' ? heroStats(CLASSES[item.id]) : ''}
      <p>${item.desc}</p>${!item.open && price ? `<button class="primary" id="cbuy" ${meta.pts < price ? 'disabled' : ''}>${meta.pts < price ? `还差 ${price - meta.pts} 积分` : `兑换 · ${price} 积分`}</button>${meta.pts < price ? practiceLink(price - meta.pts) : ''}` : !item.open && item.hint ? `<p><b>${item.hint}</b></p>` : ''}`);
      if (canPreviewSkill) {
        const weapon = WEAPONS[item.id];
        const forms = { base: { name: '基础形态', desc: item.desc }, evo: weapon.evo };
        if (ALT[item.id]) forms.alt = ALT[item.id];
        const description = detail.querySelector('p');
        const controls = document.createElement('div');
        controls.className = 'skins codex-skins codex-forms';
        controls.setAttribute('role', 'group');
        controls.setAttribute('aria-label', '预览技能形态');
        controls.innerHTML = Object.entries(forms).map(([key, form]) => {
          const isBase = key === 'base';
          const icon = illustration(SKILL_FORM_ICONS[key], item.id);
          const locked = key === 'alt' && !altOwned(item.id);
          return `<button type="button" class="sk${isBase ? ' on' : ''}" data-form="${key}" aria-pressed="${isBase}"${locked ? ' disabled' : ''}${unreadDot(key === 'alt' && isUnread(`ults:${item.id}`))}>${icon}<span>${form.name}</span></button>`;
        }).join('');
        detail.append(controls);
        const buttons = controls.querySelectorAll('button');
        buttons.forEach((button) => button.onclick = () => {
          const key = button.dataset.form;
          if (key === 'alt') readCodexNotice(`ults:${item.id}`, item, tile, button);
          if (previewForm === key) return;
          previewForm = key;
          const form = forms[key];
          buttons.forEach((candidate) => {
            const active = candidate === button;
            candidate.classList.toggle('on', active);
            candidate.setAttribute('aria-pressed', String(active));
          });
          description.innerHTML = key === 'base' ? form.desc : `<b>终极形态 · ${form.name}</b>。${form.desc}。`;
          if (previewFrame) {
            previewFrame.title = `${key === 'base' ? item.name : form.name}技能动画`;
            sendSkillDemo(previewFrame, item.id, key);
          } else if (key !== 'base') {
            art.innerHTML = `<span class="crelic">${illustration(SKILL_FORM_ICONS[key], item.id)}</span>`;
          } else {
            art.innerHTML = codexIcon(item, cdxTab);
          }
        });
      }
      if (cdxTab === 'heroes') {
        const choices = ['', ...Object.keys(SKINS).filter((id) => SKINS[id].h === item.id)];
        const controls = document.createElement('div');
        controls.className = 'skins codex-skins';
        controls.setAttribute('role', 'group');
        controls.setAttribute('aria-label', '预览皮肤');
        controls.innerHTML = choices.map((id) => {
          const skin = SKINS[id];
          const locked = skin && !meta.skins.includes(id);
          return `<button type="button" class="sk" data-skin="${id}" aria-pressed="false"${locked ? ' disabled' : ''}${unreadDot(isUnread(`skins:${id}`))}>${skin?.n || '默认'}</button>`;
        }).join('');
        detail.append(controls);
        const buttons = controls.querySelectorAll('button');
        const preview = (button) => {
          if (button.classList.contains('on')) return;
          const skinId = button.dataset.skin;
          const name = SKINS[skinId]?.n || '默认';
          art.innerHTML = `<img class="codex-skin-model" src="${skinPortrait(item.id, skinId)}" alt="${item.name} · ${name}">`;
          buttons.forEach((candidate) => {
            const active = candidate === button;
            candidate.classList.toggle('on', active);
            candidate.setAttribute('aria-pressed', String(active));
          });
        };
        buttons.forEach((button) => button.onclick = () => {
          preview(button);
          readCodexNotice(`skins:${button.dataset.skin}`, item, tile, button);
        });
        preview(buttons[0]);
      }
      const buyButton = $('cbuy');
      if (buyButton) buyButton.onclick = () => {
        if (!buy(item.kind, item.id)) return;
        const scroll = grid.scrollTop;
        panel.querySelector('.pts b').textContent = meta.pts;
        renderCategory(cdxTab, item.id).focus({ preventScroll: true });
        grid.scrollTop = scroll;
      };
    }

    function renderCategory(category, selectedId) {
      cdxTab = category;
      const items = codexItems(category, drawPool);
      tabButtons.forEach((button) => {
        const active = button.dataset.t === category;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
        updateUnreadDot(button, codexTabUnread(button.dataset.t));
      });
      panel.querySelector('.ctabs span').textContent = `${items.filter((item) => item.open).length} / ${items.length}`;
      grid.innerHTML = items.map((item) => `<button class="ctile ${item.open ? '' : 'lock'}" data-id="${item.id}" aria-label="${item.name}${(category === 'arts' || category === 'relics') && !item.open ? '，未解锁' : ''}" aria-pressed="false"${unreadDot(codexItemUnread(category, item))}>${codexIcon(item, category)}<span>${item.short || item.name}</span>${item.level ? `<small>Lv ${item.level}</small>` : !item.open && item.tag ? `<small>${item.tag}</small>` : ''}</button>`).join('');
      grid.scrollTop = 0;
      const tiles = grid.querySelectorAll('.ctile');
      tiles.forEach((tile, index) => tile.onclick = () => {
        const item = items[index];
        select(item, tile);
        readCodexNotice(codexNoticeKey(category, item.id), item, tile);
      });
      const index = Math.max(0, items.findIndex((item) => item.id === selectedId));
      select(items[index], tiles[index]);
      return tiles[index];
    }

    tabButtons.forEach((button) => button.onclick = () => {
      if (button.dataset.t !== cdxTab) renderCategory(button.dataset.t);
    });
    renderCategory(tab, sel);
    $('cok').onclick = () => { hide(); if (isTitle()) backToTitle(); };
  }

  function showHow() {
    const row = (c, k, a, b) => `<div>${ico(c, k)}<span><b>${a}</b>${b}</span></div>`;
    show(`<h2>怎么玩</h2><div class="how">
    ${row('#4aa8ff', 'move', '只管走位', '键盘 WASD，手机按住拖动。武器会自己打')}
    ${row('#ff6b6b', 'sweep', '升级三选一', '4、8、12 级各拿一个新技能；技能每级只加一样，4 级和 8 级注入元素，10 级变终极形态；完成地图任务能拿特殊升级')}
    ${row('#3fc98a', 'flag', '每 30 秒一个新事件', '新怪物、小任务、地图遗物轮着来，10:00 Boss 出场')}
    ${row('#a98bff', 'move', '四个教室一条走廊', '从走廊的门进出教室，怪也得走门。地图上的八个传送门会轮流出怪')}
    ${row('#ffab2e', 'charm', '去找遗物', '金色光柱下面有遗物，三选一，效果很强')}
    ${row('#ffaa1e', 'crown', '成就和抽卡', '大鹅抽卡有技能升级、人物和皮肤三个奖池。集齐碎片会自动解锁武器、饰品或遗物，饰品和遗物还能继续升级。')}
    ${row('#ffab2e', 'flag', '解锁难度和模式', '标准模式通关简单后开放中等，通关中等后开放困难，通关困难后开放无尽模式。')}
  </div><div class="actions"><button class="primary" id="ok">知道了</button></div>`);
    $('ok').onclick = hide; $('ok').focus();
  }

  let gachaPool = 'skills';
  const gachaPull = (n, pool = gachaPool) => progress.drawRewards(n, pool);
  let theater;
  const gch = { on: false, res: [], t: 0, struck: false, revealed: false, feature: null, n: 1 };
  function openGacha(n) {
    if (!n && freeDrawReady()) gachaPool = FREE_DRAW_POOL;
    wipe(() => { setStep('gacha'); renderGacha(); if (n) gachaStart(n); });
  }
  function gachaPoolDetails() {
    if (gachaPool === 'heroes') {
      const remaining = remainingGachaHeroes().length;
      return remaining ? `抽到直接解锁 · 不重复 · 还剩 ${remaining} 位同学` : '人物池里的同学已全部解锁';
    }
    const attempts = GACHA.pity - (meta.stat.pity || 0);
    const pity = `${GACHA.pity} 抽传说保底 · 技能升级与皮肤共用进度 · 最多再抽 ${attempts} 次`;
    if (gachaPool === 'skins') return `稀有皮肤 95% · 传说皮肤 5%<br>${pity}`;
    return `武器、饰品、遗物碎片 · 第二终极形态 5%<br>稀有碎片 30% · 十连至少一张稀有或以上<br>${pity}`;
  }
  function renderGacha() {
    const free = usesFreeDraw(gachaPool, 1);
    titleEl.className = 'gacha'; titleEl.hidden = false;
    titleEl.innerHTML = `<div class="gTop"><button id="gBack" ${gch.on ? 'hidden' : ''}>返回</button><span class="pill">${gachaPreview ? '试抽积分' : '积分'} ${meta.pts}</span></div>
    <div class="gTitle">大鹅抽卡</div>
    ${gch.on ? '<div id="gReveal" class="gReveal" aria-live="polite"></div>' : ''}
    <div class="gBot">${gch.on ? '<button id="gSkip">跳过动画</button>' : `
      <div class="gPools" role="group" aria-label="抽卡奖池">${Object.entries(GACHA_POOLS).map(([id, name]) =>
          `<button type="button" data-pool="${id}" aria-pressed="${id === gachaPool}"${unreadDot(hasUnreadDraw(id) || usesFreeDraw(id, 1))}>${name}</button>`).join('')}</div>
      <div class="row">
        ${free ? '<button class="big free" id="g1" data-unread aria-description="今天做对了题，送一次">免费单抽</button>' : `<button class="${gachaPool === 'heroes' ? 'primary ' : ''}big" id="g1" ${canGachaDraw(gachaPool, 1) ? '' : 'disabled'}>单抽 · ${gachaCost(gachaPool, 1)}</button>`}
        ${gachaPool === 'heroes' ? '' : `<button class="primary big" id="g10" ${canGachaDraw(gachaPool, 10) ? '' : 'disabled'}>十连 · ${gachaCost(gachaPool, 10)}</button>`}
        <button id="gPool"${unreadDot(hasUnreadDraw(gachaPool))}>看奖池</button>
      </div>${!free && !gachaPreview && !canGachaDraw(gachaPool, 1) && gachaPool !== 'heroes' ? practiceLink(gachaCost(gachaPool, 1) - meta.pts) : ''}<small class="gPoolDetails">${gachaPoolDetails()}</small>`}</div>`;
    theater ??= createGachaTheater();
    titleEl.prepend(theater.canvas);
    if (!gch.on) { gch.t = 0; gch.revealed = false; }
    theater.draw(gch.t, getTime(), REDUCED, false, RC[0]);
    if (gch.on) { $('gSkip').onclick = finishGacha; return; }
    for (const button of titleEl.querySelectorAll('[data-pool]')) button.onclick = () => {
      if (button.dataset.pool === gachaPool) return;
      gachaPool = button.dataset.pool;
      renderGacha();
      titleEl.querySelector('[data-pool][aria-pressed="true"]').focus({ preventScroll: true });
    };
    $('gBack').onclick = () => wipe(() => { setStep('home'); renderHome(); });
    $('g1').onclick = () => gachaStart(1);
    if ($('g10')) $('g10').onclick = () => gachaStart(10);
    $('gPool').onclick = () => showCodex('gacha', undefined, gachaPool);
  }
  function gachaStart(n) {
    if (gch.on) return;
    const rewards = gachaPull(n);
    if (rewards) animateGacha(rewards);
  }
  function animateGacha(rewards) {
    // Keep the original draw order for settlement. Spotlight the most interesting card once.
    const priority = (q) => q.tier + (q.level > q.from || (!q.kind && !q.dup) ? 3 : 0);
    const feature = rewards.reduce((best, q) => priority(q) > priority(best) ? q : best);
    Object.assign(gch, {
      on: true, res: rewards, n: rewards.length, feature, t: 0, struck: false, revealed: false,
    });
    renderGacha();
    $('gSkip').focus({ preventScroll: true });
  }
  function gachaIcon(reward, item, color) {
    if (reward.kind) return illustratedBadge(reward.kind, reward.id, color);
    if (gachaHero(reward)) return illustratedBadge('heroes', item.ic, color);
    if (reward.id.startsWith('ult_')) return illustratedBadge('alternateUltimates', item.ic, color);
    return illustratedBadge('heroes', SKINS[reward.id].h, color);
  }
  function gachaArtwork(q) {
    if (q.kind) {
      const art = illustration(q.kind, q.id);
      return `<div class="grPieces">${['nw', 'ne', 'sw', 'se'].map((corner) =>
        `<i class="grPiece ${corner}">${art}</i>`).join('')}</div>`;
    }
    const hero = gachaHero(q);
    if (hero) return `<img class="grHero" src="${skinPortrait(hero, '')}" alt="">`;
    if (SKINS[q.id]) {
      const src = q.id === 'brawler_r' ? './gacha-art/winter-uniform.webp' : skinPortrait(SKINS[q.id].h, q.id);
      return `<img class="grPrint" src="${src}" alt=""><img class="grModel" src="${src}" alt="">`;
    }
    if (q.id === 'ult_pencil') {
      return '<div class="grPaper p1"></div><div class="grPaper p2"></div><div class="grPaper p3"></div><img class="grPencil" src="./gacha-art/mechanical-pencil.webp" alt="">';
    }
    return `<div class="grBurst"></div>${illustration('alternateUltimates', q.id.slice(4))}`;
  }
  function revealGachaCard() {
    const q = gch.feature, item = gItem(q);
    const family = q.kind ? 'fragment' : gachaHero(q) ? 'classmate' : SKINS[q.id] ? 'skin' : 'ultimate';
    const name = q.kind ? fragmentName(q.kind, q.id) + '碎片' : item.name;
    const tier = ['common', 'rare', 'legendary'][q.tier];
    const detail = q.kind ? gachaResultStatus(q)
      : q.dup ? `重复 · 返 ${q.back} 积分`
      : family === 'classmate' ? '新同学' : `新 · ${item.sub}`;
    let progress = '';
    if (q.kind) {
      const ratio = fragmentComplete(q.kind, q.level) ? 1 : q.remaining / fragmentCost(q.kind, q.level);
      progress = `<i class="grProgress" style="--fill:${ratio * 100}%"></i>`;
    }
    const rail = gch.n > 1 ? `<div class="grRail">${gch.res.map((entry, i) =>
      `<i style="--i:${i};--edge:${RC[entry.tier]}">${gachaIcon(entry, gItem(entry), RC[entry.tier])}</i>`).join('')}</div>` : '';
    $('gReveal').innerHTML = `<div class="grLight"></div><div class="grBack" aria-hidden="true">✦</div><div class="grCard ${tier} ${family}" style="--edge:${RC[q.tier]}">
    <span class="grTier">${RN[q.tier]}</span><div class="grWindow ${q.level > q.from ? 'grUnlocked' : ''}">${gachaArtwork(q)}</div>
    <div class="grLabel"><strong>${name}</strong>${q.kind ? `<b>×${q.amount}</b>` : ''}</div>
    <div class="grDetail">${detail}</div>${progress}</div>${rail}`;
    gch.revealed = true;
  }
  function updateGacha(dt) {
    if (!theater || !theater.ready) return;
    const previous = gch.t;
    if (gch.on) gch.t += dt;
    const point = theater.draw(gch.t, getTime(), REDUCED, !gch.on && gch.revealed, RC[gch.feature?.tier ?? 0]);
    if (!gch.on) return;
    const sweep = Math.floor(spinTurns(gch.t) + .5) > Math.floor(spinTurns(previous) + .5);
    if (sweep || (previous < CAST_TIME && gch.t >= CAST_TIME)) gameAudio.whip('air');
    if (!gch.struck && gch.t >= CONTACT_TIME) {
      gch.struck = true;
      gameAudio.whip('snap');
      gameAudio.reveal(gch.feature.tier);
      if (point) {
        $('gReveal').style.setProperty('--launch-x', point.x + 'px');
        $('gReveal').style.setProperty('--launch-y', point.y + 'px');
      }
    }
    if (!gch.revealed && gch.t >= CARD_TIME) revealGachaCard();
    if (gch.t >= CARD_TIME + [1.85, 2.35, 2.8][gch.feature.tier]) finishGacha();
  }
  function finishGacha() {
    if (!gch.on) return;
    gch.on = false;
    if (gch.n === 1) {
      if (!gch.revealed) revealGachaCard();
      $('gReveal').classList.add('grSettled');
      const q = gch.feature;
      const hint = q.kind || q.dup ? '' : gachaHero(q) ? '已解锁，可在准备页选择这位同学'
        : SKINS[q.id] ? '在准备页可换上这套皮肤' : '对局中技能达到 Lv 10 时可选择';
      titleEl.querySelector('.gBot').innerHTML = `${hint ? `<small>${hint}</small>` : ''}${gachaActions()}`;
      bindGachaActions();
    } else {
      $('gReveal').remove();
      showGachaResults();
    }
  }
  function gachaResultStatus(reward) {
    const refund = reward.back ? `<em>返 ${reward.back} 积分</em>` : '';
    if (!reward.kind) return reward.dup ? refund : '<em class="new">新</em>';
    const { kind, from, level, remaining } = reward;
    const change = level > from
      ? `<em class="new">${from === 0 ? '已解锁' : `Lv ${from} → ${level}`}</em>`
      : '';
    const progress = fragmentComplete(kind, level)
      ? `<small>${kind === 'skills' ? '已解锁' : `Lv ${ITEM_MAX_LEVEL} 已满级`}</small>`
      : `<small>${level ? `升 Lv ${level + 1}` : '解锁'} · ${remaining} / ${fragmentCost(kind, level)} 碎片</small>`;
    return change + progress + refund;
  }
  function showGachaResults() {
    const res = gch.res;
    const best = res.filter((q) => !q.kind && !q.dup && SKINS[q.id]).sort((a, b) => b.tier - a.tier)[0];
    $('gSkip').hidden = true;
    show(`${res.some((q) => q.tier === 2) ? confetti(30) : ''}<h2>抽到了</h2>
    <div class="gcards ${res.length === 1 ? 'one' : ''}">${res.map((q, i) => { const it = gItem(q); return `<div class="gcard t${q.tier}" style="--i:${i};--c:${RC[q.tier]}"${unreadDot(newDrawItem(q))}><span class="rr">${RN[q.tier]}</span>${gachaIcon(q, it, RC[q.tier])}<b>${it.name}</b><small>${it.sub}</small>${gachaResultStatus(q)}</div>`; }).join('')}</div>
    ${res.some((q) => !q.kind && q.id.startsWith('ult_') && !q.dup) ? '<p>抽到的终极形态可在对局中技能升到 Lv 10 后选择。</p>' : ''}${best ? '<p>皮肤在准备页选同学时换上。</p>' : ''}
    ${gachaActions()}`, 'frame gres');
    bindGachaActions();
  }
  function gachaActions() {
    const canRepeat = canGachaDraw(gachaPool, gch.n);
    return `<div class="actions"><button class="primary" id="gOk">收下</button><button id="gAgain" ${canRepeat ? '' : 'disabled'}>再来${gch.n === 10 ? '十连' : '一次'}</button></div>`;
  }
  function bindGachaActions() {
    $('gOk').onclick = () => { hide(); renderGacha(); };
    $('gAgain').onclick = () => {
      hide();
      gachaStart(gch.n);
    };
    $('gOk').focus({ preventScroll: true });
  }

  return {
    renderHome, showAch, skinPortrait, heroStats, itemLevelBonus, showCodex,
    gch, openGacha, renderGacha, gachaStart, gachaPull, updateGacha,
  };
}

export { createGameMenu };
