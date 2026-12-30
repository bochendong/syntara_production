import { $, illustration } from './game-ui.js';
import { MON_INFO, MON_ARRIVAL_TAUNTS } from './game-rules.js';

let bannerT = 0;
function showBanner(content, kind = '', duration = 2.4) {
  const el = $('banner');
  el.className = kind;
  el.innerHTML = content;
  void el.offsetWidth;
  el.classList.add('on');
  bannerT = duration;
}
function banner(text, sub = '', image = '') {
  showBanner(`<b>${image}${text}</b>` + (sub ? `<small>${sub}</small>` : ''));
}
function monsterArrival(type) {
  const [name] = MON_INFO[type];
  showBanner(`<div class="monster-dialogue frame">
    <span class="monster-speaker">新怪物 · ${name}</span>
    <p>${MON_ARRIVAL_TAUNTS[type]}</p>
  </div>${illustration('mons', type)}`, 'monster-arrival', 3.2);
}

function stepBanner(dt) {
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('on'); }
}

export { showBanner, banner, monsterArrival, stepBanner };
