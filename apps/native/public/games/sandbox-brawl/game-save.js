import { localPreview, gachaPreview, isolatedDemo, staticMatchPreview, saveParams } from './game-mode.js';
import { ARTS, RELICS, DIFFICULTIES } from './game-rules.js';
import { meta, createProgressActions, PRACTICE_POINTS_PER_PROBLEM, DEF0, unlockSavedWeapons, study, GACHA, STUDY_TZ } from './game-progress.js';
import { match } from './match-state.js';
import { showBanner, banner } from './game-banners.js';
import { BrawlSaveConflict, createBrawlSaveQueue } from './brawl-cloud.js';
import { show, $, titleEl, ov } from './game-ui.js';

function createGameSave({ liveKills, checkAch, showTitle, renderHome }) {
  const SAVE_PREFIX = localPreview ? 'syntara.brawl.preview' : 'syntara.brawl';
  let META_KEY = `${SAVE_PREFIX}.meta`;
  let BEST_KEY = `${SAVE_PREFIX}.best`;
  const expectedGameAccount = !gachaPreview && !isolatedDemo && !staticMatchPreview && location.pathname.startsWith('/native-web/games/sandbox-brawl/')
    ? saveParams.get('account') : null;
  const cloudGame = !!expectedGameAccount;
  let cloudSave = null;

  let legacyPreviewUnlocks = false;
  function loadMeta() {
    try {
    const saved = isolatedDemo ? null : JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (saved) {
      legacyPreviewUnlocks = localPreview && !saved.fragments
        && Object.keys(ARTS).filter((id) => !ARTS[id].icon).every((id) => saved.arts?.includes(id))
        && Object.keys(RELICS).filter((id) => !RELICS[id].icon).every((id) => saved.relics?.includes(id));
      for (const key in meta) {
        if (saved[key] == null) continue;
        if (legacyPreviewUnlocks && (key === 'arts' || key === 'relics')) continue;
        if (Array.isArray(meta[key])) {
          if (!Array.isArray(saved[key])) continue;
          if (key === 'unread') { meta.unread = [...new Set(saved.unread.filter((id) => typeof id === 'string'))]; continue; }
          meta[key] = key === 'top' ? saved[key] : [...new Set([...meta[key], ...saved[key]])];
        }
        else if (typeof meta[key] === 'object') Object.assign(meta[key], saved[key]);
        else if (key === 'practiceTransfer') meta[key] = typeof saved[key] === 'string' ? saved[key] : '';
        else meta[key] = +saved[key] || 0;
      }
      // Old saves only identify difficulty for confirmed hard-mode wins.
      if (!Array.isArray(saved.clearedDifficulties) && (meta.stat.hardWin > 0 || meta.ach.includes('hard')))
        meta.clearedDifficulties = [...DIFFICULTIES];
    }
    } catch (e) {}
  }
  if (!cloudGame && !staticMatchPreview && !gachaPreview) loadMeta();
  function cloudSnapshot() {
    const { practiceTransfer: _legacyTransfer, ...data } = meta;
    return structuredClone({ ...data, best: Math.floor(bestEndless) });
  }
  function saveMeta() {
    if (isolatedDemo || staticMatchPreview || gachaPreview) return;
    if (cloudSave) {
      try { cloudSave.enqueue(cloudSnapshot()); }
      catch (error) { showSaveError(error); }
    }
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {}
  }
  const progress = createProgressActions({ saveMeta, liveKills, checkAch });
  const { ACH, migrateGrowth, applyStudy } = progress;

  if (!cloudGame) migrateGrowth();

  // 老存档补上后来加进默认解锁的遗物和饰品
  for (const cat of ['arts', 'relics']) for (const id of DEF0[cat]) if (!meta[cat].includes(id)) meta[cat].push(id);
  if (legacyPreviewUnlocks) {
    for (const a of ACH) {
      if (a.get?.[0] === 'relics' && meta.ach.includes(a.id)) meta.relics.push(a.get[1]);
    }
    saveMeta();
  }

  if (!cloudGame) unlockSavedWeapons();

  let bestEndless = 0;
  function loadBestEndless() {
    try { if (!isolatedDemo) bestEndless = +localStorage.getItem(BEST_KEY) || 0; } catch (e) {}
  }
  if (!cloudGame) loadBestEndless();

  function recordEndlessTime() {
    if (match.mode === 'endless' && match.elapsed > bestEndless) { bestEndless = match.elapsed; try { localStorage.setItem(BEST_KEY, String(Math.floor(match.elapsed))); } catch (e) {} if (cloudSave) saveMeta(); }
  }

  function useGameAccount(account) {
    const accountKey = encodeURIComponent(account);
    META_KEY = `${SAVE_PREFIX}.meta:${accountKey}`;
    BEST_KEY = `${SAVE_PREFIX}.best:${accountKey}`;
  }

  /* ---------- 积分不够时直接回 App 做题；做题入账显示得大一点 ---------- */
  const practiceLinked = () => !!study && window.parent !== window;
  function practiceLink(missing) {
    if (!practiceLinked() || !(missing > 0)) return '';
    const problems = Math.max(1, Math.ceil(missing / PRACTICE_POINTS_PER_PROBLEM));
    return `<button type="button" class="practiceGo" data-practice>还差 ${missing} 积分 ≈ ${problems} 道题 · 去做题</button>`;
  }
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('[data-practice]')) return;
    window.parent.postMessage({ type: 'sandbox-brawl:open-practice' }, location.origin);
  });
  function practiceIncome(points) {
    const problems = Math.max(1, Math.round(points / PRACTICE_POINTS_PER_PROBLEM));
    const draws = Math.floor(meta.pts / GACHA.one);
    showBanner(`<div class="practiceIncome"><small>做题入账</small><b>+${points} 积分</b><span>大约做对 ${problems} 道题 · 现在有 ${meta.pts} 积分${draws ? `，能抽 ${draws} 次` : ''}</span></div>`, 'practice-income', 3.6);
  }
  function studyBanner(unlocked) {
    const top = unlocked[unlocked.length - 1];
    banner(`连续学习 ${top.days} 天`, `解锁${unlocked.map((reward) => `${reward.label}「${reward.name}」`).join('、')}`);
  }

  async function requestBrawlSave(payload) {
    const response = await fetch('/api/native/v1/games/brawl/save', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Syntara-User': expectedGameAccount },
      body: JSON.stringify({ ...payload, account: expectedGameAccount }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error('账号存档暂时无法连接');
    return (await response.json()).data;
  }

  let cloudErrorShown = false;
  let cloudRetry = null;
  function showSaveError(error) {
    if (error instanceof BrawlSaveConflict) {
      match.phase = 'sync';
      show(`<h2>另一个设备已有较新的进度</h2><p>本机这次的改动已留在当前设备。可以重新读取账号存档，继续游戏。</p>
      <div class="actions"><button class="primary" id="saveRetry">读取云端存档</button></div>`);
      $('saveRetry').onclick = () => {
        try { cloudSave.archive(); location.reload(); }
        catch { banner('无法备份本机存档', '请保留此页面后重试'); }
      };
      return;
    }
    if (!cloudErrorShown) {
      cloudErrorShown = true;
      banner('存档尚未同步', '恢复连接后会自动重试');
    }
    if (!cloudRetry) cloudRetry = setTimeout(() => {
      cloudRetry = null;
      cloudSave?.flush().then(() => { cloudErrorShown = false; }, showSaveError);
    }, 4000);
  }

  function useCloudData(data) {
    for (const key of Object.keys(meta)) {
      if (Object.hasOwn(data, key)) meta[key] = data[key];
    }
    for (const [key, ids] of Object.entries(DEF0))
      meta[key] = [...new Set([...ids, ...meta[key]])];
    meta.practiceTransfer = '';
    unlockSavedWeapons();
    bestEndless = data.best;
    localStorage.setItem(META_KEY, JSON.stringify(meta));
    localStorage.setItem(BEST_KEY, String(bestEndless));
  }

  async function lockGameSave(key) {
    if (!navigator.locks) return;
    await new Promise((resolve, reject) => {
      navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          reject(new Error('这个浏览器里已经打开了同一账号的游戏，请关掉另一页再试。'));
          return;
        }
        resolve();
        await new Promise((release) => addEventListener('pagehide', release, { once: true }));
      }).catch(reject);
    });
  }

  function legacySave(account, importedKey) {
    if (localStorage.getItem(importedKey)) return undefined;
    let previous = localStorage.getItem(META_KEY);
    if (!previous) {
      const ownerKey = SAVE_PREFIX + '.legacyAccount';
      const owner = localStorage.getItem(ownerKey);
      const oldSave = localStorage.getItem(SAVE_PREFIX + '.meta');
      if (oldSave && (!owner || owner === account)) {
        localStorage.setItem(ownerKey, account);
        localStorage.setItem(META_KEY, oldSave);
        const oldBest = localStorage.getItem(SAVE_PREFIX + '.best');
        if (oldBest) localStorage.setItem(BEST_KEY, oldBest);
        previous = oldSave;
      }
    }
    if (!previous) return undefined;
    loadMeta();
    migrateGrowth();
    loadBestEndless();
    let deviceId = localStorage.getItem(importedKey + ':device');
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      localStorage.setItem(importedKey + ':device', deviceId);
    }
    return { deviceId, transferId: meta.practiceTransfer || undefined, data: cloudSnapshot() };
  }

  async function startCloudGame() {
    useGameAccount(expectedGameAccount);
    const suffix = encodeURIComponent(expectedGameAccount);
    const queueKey = SAVE_PREFIX + '.cloud:' + suffix;
    const importedKey = queueKey + ':imported';
    await lockGameSave(queueKey);
    const legacy = legacySave(expectedGameAccount, importedKey);
    cloudSave = createBrawlSaveQueue({ request: requestBrawlSave, store: localStorage, key: queueKey, onError: showSaveError });
    await cloudSave.flush();
    const result = await requestBrawlSave({ action: 'open', legacy, timeZone: STUDY_TZ });
    cloudSave.open(result.revision);
    useCloudData(result.data);
    localStorage.setItem(importedKey, '1');
    const unlocked = applyStudy(result.study);
    showTitle();
    if (unlocked) studyBanner(unlocked);
    else if (result.practicePoints) practiceIncome(result.practicePoints);

    let refreshing = false;
    async function refresh() {
      if (document.hidden || refreshing || match.phase !== 'title' || match.titleStep !== 'home' || titleEl.hidden || !ov.hidden)
        return;
      refreshing = true;
      titleEl.inert = true;
      try {
        await cloudSave.flush();
        const updated = await requestBrawlSave({ action: 'open', timeZone: STUDY_TZ });
        cloudSave.open(updated.revision);
        useCloudData(updated.data);
        const unlocked = applyStudy(updated.study);
        renderHome();
        if (unlocked) studyBanner(unlocked);
        else if (updated.practicePoints) practiceIncome(updated.practicePoints);
      } catch (error) { showSaveError(error); }
      finally {
        titleEl.inert = false;
        refreshing = false;
      }
    }
    document.addEventListener('visibilitychange', () => { void refresh(); });
    addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
    addEventListener('online', () => {
      void cloudSave.flush().then(() => { cloudErrorShown = false; void refresh(); }, showSaveError);
    });
  }

  return {
    cloudGame, saveMeta, progress, practiceLink, showSaveError, startCloudGame, recordEndlessTime,
    get bestEndless() { return bestEndless; },
  };
}

export { createGameSave };
