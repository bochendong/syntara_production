import { monsterIllustration } from './monster-art.js?v=painted-motion';
import { FRAGMENT_POOLS } from './game-progress.js';
import { CLASSES } from './classmates.js';
import { studentIcon } from './student-chibi.js?v=ghost-grey';

const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ================= 界面 ================= */
const hud = { lv: 1, points: 0 };
const ov = $('ov'), panel = $('panel'), titleEl = $('title');
const bump = (el, c) => { if (!el) return; el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
function show(html, cls = '') { panel.className = 'panel ' + (cls || 'frame'); panel.innerHTML = html; ov.hidden = false; panel.style.animation = 'none'; void panel.offsetWidth; panel.style.animation = ''; }
function hide() { panel.querySelector('.codex-skill-preview')?.remove(); ov.hidden = true; }
const wipeEl = $('wipe');
function wipe(fn) { if (REDUCED) return fn(); wipeEl.classList.add('close'); setTimeout(() => { fn(); requestAnimationFrame(() => requestAnimationFrame(() => wipeEl.classList.remove('close'))); }, 420); }
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const confetti = (n = 36) => `<div class="confetti">${Array.from({ length: n }, (_, i) => `<i style="left:${(i * 37 % 100)}%;background:${['#ffc93c', '#ff6b6b', '#4aa8ff', '#3fc98a', '#a98bff', '#fff'][i % 6]};animation-duration:${2.2 + (i * 13 % 10) / 5}s;animation-delay:${-(i * 7 % 30) / 10}s"></i>`).join('')}</div>`;
const unreadDot = (unread) => unread ? ' data-unread aria-description="有新内容"' : '';
function updateUnreadDot(element, unread) {
  element.toggleAttribute('data-unread', unread);
  if (unread) element.setAttribute('aria-description', '有新内容');
  else element.removeAttribute('aria-description');
}

// 线条小图标：武器、属性、杂项都画成一套
const IC = {
  sweep: '<path d="M4 17 17 4l3 3L7 20z"/><path d="M8 13l1.5 1.5M11 10l1.5 1.5M14 7l1.5 1.5"/>',
  spin: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 3v5h-5"/><path d="M9 15l6-6"/>',
  mop: '<path d="M15 3 11 12"/><path d="M6 12h10l2 8H4z"/><path d="M9 16v4M13 16v4"/>',
  pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
  plane: '<path d="M3 11 21 3l-6 18-3-8z"/><path d="M12 13 21 3"/>',
  slipper: '<path d="M5 14c0-5 3-10 7-10s7 5 7 10c0 3-3 6-7 6s-7-3-7-6z"/><path d="M6.5 11c3.5-2.5 7.5-2.5 11 0"/>',
  stapler: '<path d="M3 17h18v3H3z"/><path d="M4 17 6 9l14 3v5"/><path d="M6 9l11-3 3 6"/>',
  shotgun: '<rect x="4" y="8" width="16" height="9" rx="2" transform="rotate(-20 12 12)"/><path d="M9.5 7.5l3 9"/>',
  bolt: '<path d="M13 2 5 14h6l-1 8 9-13h-6z"/>',
  coffee: '<path d="M5 9h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 11h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 3v3M12 3v3"/>',
  sock: '<path d="M9 3h6v9l4 4a3 3 0 0 1-4 4l-6-5z"/><path d="M9 7h6"/>',
  rollcall: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M8 11l2 2 3-3M8 17h8"/>',
  minion: '<path d="M4 4h16v11l-5 5H4z"/><path d="M15 20v-5h5"/><path d="M9 9v2M14 9v2"/>',
  lamp: '<path d="M8 3h8l3 8H5z"/><path d="M12 11v8M8 21h8"/>',
  duck: '<path d="M9 9a4 4 0 1 1 7 2c3 0 5 2 5 5s-3 4-8 4-9-1-9-5c0-2 2-3 5-2"/><path d="M9 8H5l2 3"/>',
  s_dmg: '<path d="M20 4 9 15M20 4h-5M20 4v5M6 12l6 6M4 20l4-4"/>',
  s_crit: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  s_critDmg: '<path d="M12 2l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17l-5.9 3.2 1.3-6.6L2.5 9l6.6-.8z"/>',
  s_atkSpd: '<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z"/>',
  s_xp: '<path d="M12 3l2.6 5.6 6 .7-4.4 4.2 1.1 6L12 16.6 6.7 19.5l1.1-6L3.4 9.3l6-.7z"/>',
  s_luck: '<circle cx="8.5" cy="8.5" r="3.5"/><circle cx="15.5" cy="8.5" r="3.5"/><circle cx="8.5" cy="15.5" r="3.5"/><circle cx="15.5" cy="15.5" r="3.5"/>',
  s_dodge: '<path d="M3 8h10a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 18h7"/>',
  s_armor: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  s_regen: '<path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z"/><path d="M12 10v5M9.5 12.5h5"/>',
  s_speed: '<path d="M3 18v-7l5 1 3 3 7 1a3 3 0 0 1 3 2H3z"/><path d="M8 12l1-4"/>',
  s_maxHp: '<path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1"/><path d="M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
  charm: '<path d="M12 2v4"/><path d="M12 6l7 6-7 10-7-10z"/><path d="M5 12h14"/>',
  curse: '<path d="M12 21C6 17 4 13.5 4 9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5c0 4-2 7.5-8 11.5z"/><path d="M12 7l-2 4 4 2-2 4"/>',
  crown: '<path d="M3 18 5 7l5 5 2-7 2 7 5-5 2 11z"/>',
  sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  flag: '<path d="M5 21V4h13l-3 4 3 4H5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  chest: '<path d="M3 10a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v9H3z"/><path d="M3 12h18M12 10v4"/>',
  fire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
  ice: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3"/>',
  acid: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  watch: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  bubble: '<circle cx="12" cy="12" r="9"/><path d="M8 9a5 5 0 0 1 4-3"/>',
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
};
IC.star = IC.s_critDmg; IC.target = IC.s_crit; IC.elec = IC.bolt;
const ico = (c, key, s) => `<span class="ico" style="--c:${c}${s ? `;--s:${s}px` : ''}">${IC[key] ? `<svg viewBox="0 0 24 24">${IC[key]}</svg>` : key}</span>`;
const STAR = `<svg viewBox="0 0 24 24" fill="#ffc93c" stroke="#3a2228" stroke-width="2" stroke-linejoin="round"><path d="${IC.star.slice(9, -3)}"/></svg>`;

const ICON_DIRECTORIES = {
  ach: 'achievement-icons',
  heroes: 'classmate-icons',
  skills: 'skill-icons',
  arts: 'art-icons',
  relics: 'relic-icons',
  mons: 'monster-icons',
  stats: 'stat-icons',
  elements: 'element-icons',
  duos: 'duo-icons',
  ultimates: 'ultimate-icons',
  alternateUltimates: 'alternate-ultimate-icons',
};
const SKILL_FORM_ICONS = { base: 'skills', evo: 'ultimates', alt: 'alternateUltimates' };
function illustration(category, id) {
  if (category === 'mons') {
    const art = monsterIllustration(id);
    if (art) return art;
  }
  const item = FRAGMENT_POOLS[category]?.[id];
  const directory = ICON_DIRECTORIES[item?.iconCategory ?? category];
  const src = category === 'heroes' && CLASSES[id] ? studentIcon(CLASSES[id].look) : `./${directory}/${item?.icon ?? id}.webp`;
  return `<img class="item-illustration" src="${src}" width="48" height="48" alt="">`;
}
const illustratedBadge = (category, id, color, size) =>
  `<span class="ico illustrated" style="--c:${color}${size ? `;--s:${size}px` : ''}">${illustration(category, id)}</span>`;

function codexIcon(item, tab) {
  if (tab === 'skills' || tab === 'ach') return `<span class="crelic">${illustration(tab, item.id)}</span>`;
  if (tab === 'gacha') {
    return `<span class="crelic">${illustration(item.iconCategory, item.ic)}${item.open ? '' : ico('#a89a92', 'lock', 18)}</span>`;
  }
  if (ICON_DIRECTORIES[tab] && (!item.mon || item.open)) {
    return `<span class="crelic">${illustration(tab, item.id)}${item.open ? '' : ico('#a89a92', 'lock', 18)}</span>`;
  }
  return ico(item.open ? item.c : '#a89a92', item.open || item.mon ? item.ic : 'lock');
}

export {
  titleEl, unreadDot, ico, illustratedBadge, $, show, panel, illustration, hide, fmt,
  updateUnreadDot, REDUCED, codexIcon, SKILL_FORM_ICONS, wipe, confetti, bump, ov, hud,
};
