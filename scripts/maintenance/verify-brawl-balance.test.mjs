import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { WEAPONS } from '../../apps/native/public/games/sandbox-brawl/combat-catalog.js';
import { DIFFS, TIMELINE, LVUP } from '../../apps/native/public/games/sandbox-brawl/game-rules.js';
import {
  calculateRunPoints,
  today,
  PRACTICE_POINTS_PER_PROBLEM,
} from '../../apps/native/public/games/sandbox-brawl/game-progress.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const game = read('apps/native/public/games/sandbox-brawl/game.js');
const between = (start, end) => {
  const from = game.indexOf(start);
  assert.ok(from >= 0, `${start} is missing`);
  return game.slice(from, game.indexOf(end, from));
};

function runPointsFor({ kills = 0, seconds = 0, win = false, difficulty = 'easy', study = {} }) {
  const daily = study.runDay === 'today' ? { ...study, runDay: today() } : study;
  return calculateRunPoints(
    { kills, relics: {}, arts: {} },
    seconds,
    DIFFS[difficulty],
    win,
    daily,
  );
}

test('harder runs pay more and a run is worth fewer than ten medium problems on easy', () => {
  const run = { kills: 2850, seconds: 600, win: true };
  const easy = runPointsFor(run);
  const medium = Number(
    read('lib/server/brawl-practice-points.ts').match(/REWARDS = \{.*medium: (\d+)/)[1],
  );
  assert.equal(easy, 78);
  assert.ok(easy < medium * 10);
  assert.equal(runPointsFor({ ...run, difficulty: 'normal' }), 117);
  assert.equal(runPointsFor({ ...run, difficulty: 'hard' }), 156);
});

test('run points stop at the daily limit and start again the next day', () => {
  const run = { kills: 2850, seconds: 600, win: true };
  assert.equal(runPointsFor({ ...run, study: { runDay: 'today', runPoints: 150 } }), 50);
  assert.equal(runPointsFor({ ...run, study: { runDay: 'today', runPoints: 200 } }), 0);
  assert.equal(runPointsFor({ ...run, study: { runDay: '2020-01-01', runPoints: 200 } }), 78);
});

test('the game and the practice page convert points to problems at the server rate', () => {
  const medium = read('lib/server/brawl-practice-points.ts').match(/medium: (\d+)/)[1];
  assert.equal(String(PRACTICE_POINTS_PER_PROBLEM), medium);
  assert.equal(
    read('apps/native/src/lib/practice-game-notify.ts').match(/GAME_POINTS_PER_PROBLEM = (\d+)/)[1],
    medium,
  );
});

test('from level 5 every upgrade offers an owned skill until all of them are full', () => {
  const source = between('const SKILL_CARD_LV', 'function weaponOptions');
  const deal = new Function(
    'levels, level',
    `const player = { weapons: levels, wup: {}, st: {} }, A = () => false;
     for (const id in levels) player.wup[id] = { lv: levels[id] - 1 };
     const evoReady = () => [], duoReady = () => [], rollTier = () => 0, shuffle = (list) => list;
     const WEAPONS = new Proxy({}, { get: () => ({ ups: ['lv'] }) }), UPS = { lv: { max: 9 } };
     const wLevel = (id) => levels[id];
     const STATS = Object.fromEntries('abcdefghijk'.split('').map((id) => [id, {}]));
     ${source}
     return upgradeOptions(level);`,
  );
  let highest = 0;
  for (let i = 0; i < 2000; i++) {
    const cards = deal({ pencil: 7, mop: 1 }, 9);
    assert.equal(cards.length, 3);
    assert.equal(new Set(cards.map((card) => card.kind + card.id)).size, 3);
    assert.ok(cards.some((card) => card.kind === 'u'));
    if (cards.some((card) => card.id === 'pencil')) highest++;
  }
  assert.ok(highest > 1600, `the most trained skill appeared ${highest} times`);
  assert.ok(deal({ pencil: 10 }, 20).every((card) => card.kind === 's'));
});

test('every timed task can finish before the boss arrives, even with four players', () => {
  const LONGEST_TASK = 120;
  const tasks = TIMELINE.flatMap((event, slot) => (event?.[0] === 'task' ? [slot * 30] : []));
  assert.equal(tasks.length, 4);
  tasks.forEach((at, index) => assert.ok(at + LONGEST_TASK <= (tasks[index + 1] ?? 600)));
});

test('every skill has an upgrade stat that the game applies', () => {
  for (const id of Object.keys(WEAPONS)) assert.ok(['dmg', 'rate'].includes(LVUP[id]), id);
});

test('progress keeps achievement locks, refunds growth and grants one daily draw', async () => {
  const { createProgressActions, freeDrawReady, growthLevel, meta, PRICE } =
    await import('../../apps/native/public/games/sandbox-brawl/game-progress.js');
  const saves = [];
  const checks = [];
  let kills = 0;
  const progress = createProgressActions({
    saveMeta: () => saves.push(structuredClone(meta)),
    liveKills: () => kills,
    checkAch: (inRun) => checks.push(inRun),
  });
  kills = 12;
  assert.deepEqual(progress.ACH.find((ach) => ach.id === 'k5000').goal(), [12, 5000]);

  meta.pts = PRICE.heroes;
  assert.equal(progress.achFor('heroes', 'monitor').id, 'hard');
  assert.equal(progress.buy('heroes', 'monitor'), false);
  assert.equal(saves.length, 0);
  assert.ok(progress.buyGrowth('maxHp'));
  assert.equal(growthLevel('maxHp'), 1);
  const cost = PRICE.heroes - meta.pts;
  assert.ok(cost > 0);
  assert.equal(progress.resetGrowth(), cost);
  assert.equal(saves.at(-1).pts, PRICE.heroes);

  const day = { day: '2026-11-17', best: 7, passedToday: true };
  assert.deepEqual(
    progress.applyStudy(day).map((reward) => reward.id),
    ['attendance', 'scholar_s'],
  );
  assert.ok(freeDrawReady());
  assert.equal(progress.drawRewards(1, 'skills').length, 1);
  assert.equal(saves.at(-1).study.freeDay, day.day);
  assert.equal(saves.at(-1).stat.pulls, 1);
  assert.deepEqual(checks, [false]);
  assert.equal(progress.applyStudy(day), null);
  assert.equal(freeDrawReady(), false);
});
