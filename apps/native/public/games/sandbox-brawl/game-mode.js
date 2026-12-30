import { CLASSES } from './classmates.js';
import { rosterEncounter, rosterSkillForm } from './roster-match-config.js?v=workbench';
import { ROSTER_MONSTERS } from './roster-match-art.js';
import { $ } from './game-ui.js';
import { createGameAudio } from './game-audio.js?v=skill-sounds';
import { match } from './match-state.js';

const saveParams = new URLSearchParams(location.search);
const localPreview = location.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
const skillDemoMode = window.parent !== window && saveParams.has('skill-demo');
const rosterHero = saveParams.get('hero');
const rosterMonster = saveParams.get('monster');
const rosterPreviewPage = new URL('./roster-preview.html', location.href);
const rosterParent = document.referrer ? new URL(document.referrer) : null;
const rosterSpec = rosterParent?.origin === location.origin && rosterParent.pathname === rosterPreviewPage.pathname && window.parent !== window && saveParams.has('roster-match')
  ? Object.hasOwn(CLASSES, rosterHero) ? rosterEncounter(CLASSES[rosterHero])
    : Object.hasOwn(ROSTER_MONSTERS, rosterMonster) ? rosterEncounter(null, rosterMonster) : null
  : null;
const rosterMatchMode = !!rosterSpec;
const rosterTargetMode = rosterMatchMode && !rosterSpec.hero;
const isolatedDemo = skillDemoMode || rosterMatchMode;
if (rosterMatchMode) document.body.classList.add('roster-match');
if (rosterTargetMode) $('hurtFx').hidden = true;
const gachaPreview = localPreview && !isolatedDemo && saveParams.has('gacha-preview');
const staticMatchPreview = localPreview && !isolatedDemo && saveParams.has('static-match');
const pickupPreview = staticMatchPreview && saveParams.get('static-match') === 'pickups';

const rosterSession = rosterMatchMode ? {
  art: null, audible: false, playing: saveParams.get('paused') !== '1',
  redraw: false, rate: 1, closeUp: false, delayedFx: [],
  form: rosterSkillForm(rosterSpec.skill, saveParams.get('form')),
  opponent: null, restartAt: Infinity, nextAttack: 0, lastAttack: null, attack: null,
} : null;

function rosterNotify(event, detail = {}) {
  window.parent.postMessage({ type: 'sandbox-brawl:roster-event', event, ...detail }, location.origin);
}

const gameAudio = rosterMatchMode
  ? { play(name) { if (rosterSession?.audible) rosterNotify('sound', { name }); } }
  : createGameAudio();
if (!isolatedDemo && (!staticMatchPreview || pickupPreview)) {
  // 在点击的同步阶段解锁音频，包括会延迟开局的转场和联机大厅。
  document.addEventListener('click', (event) => {
    if (event.isTrusted) gameAudio.unlock();
    if (event.isTrusted && event.target.closest?.('button') && !event.target.closest('.ucard')) gameAudio.play('tap');
  }, { capture: true });
  document.addEventListener('visibilitychange', () => gameAudio.setHidden(document.hidden));
  addEventListener('pagehide', () => gameAudio.setHidden(true));
  addEventListener('pageshow', () => gameAudio.setHidden(document.hidden));
  const audioButton = $('audioBtn');
  audioButton.onclick = () => {
    const muted = gameAudio.toggleMute();
    audioButton.setAttribute('aria-pressed', String(muted));
    audioButton.title = muted ? '开启声音' : '静音';
  };
}
const sfx = (name, pitch) => { if (match.phase === 'play' || match.phase === 'dying') gameAudio.play(name, pitch); };

export {
  staticMatchPreview, rosterMatchMode, skillDemoMode, sfx, localPreview, gachaPreview,
  isolatedDemo, saveParams, pickupPreview, rosterSession, rosterNotify, rosterSpec,
  gameAudio, rosterHero, rosterTargetMode,
};
