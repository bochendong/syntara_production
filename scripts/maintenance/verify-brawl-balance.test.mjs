import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WEAPONS } from "../../apps/native/public/games/sandbox-brawl/combat-catalog.js";

const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const game = read("apps/native/public/games/sandbox-brawl/game.js");
const between = (start, end) => {
  const from = game.indexOf(start);
  assert.ok(from >= 0, `${start} is missing`);
  return game.slice(from, game.indexOf(end, from));
};

function runPointsFor({
  kills = 0,
  seconds = 0,
  win = false,
  difficulty = "easy",
  study = {},
}) {
  const source = between("const DAILY_RUN_POINTS", "const runPointsNote");
  const diffs = between("const DIFFS = {", "const MODES");
  return new Function(
    "player, T, meta, win, id",
    `${diffs}
     const DF = () => DIFFS[id], growthBonus = () => 0, RELICS = {}, ARTS = {};
     const itemExtraLevels = () => 0;
     ${source}
     if (meta.study.runDay === 'today') meta.study.runDay = today();
     return runPoints(win);`,
  )({ kills, relics: {}, arts: {} }, seconds, { study }, win, difficulty);
}

test("harder runs pay more and a run is worth fewer than ten medium problems on easy", () => {
  const run = { kills: 2850, seconds: 600, win: true };
  const easy = runPointsFor(run);
  const medium = Number(
    read("lib/server/brawl-practice-points.ts").match(
      /REWARDS = \{.*medium: (\d+)/,
    )[1],
  );
  assert.equal(easy, 78);
  assert.ok(easy < medium * 10);
  assert.equal(runPointsFor({ ...run, difficulty: "normal" }), 117);
  assert.equal(runPointsFor({ ...run, difficulty: "hard" }), 156);
});

test("run points stop at the daily limit and start again the next day", () => {
  const run = { kills: 2850, seconds: 600, win: true };
  assert.equal(
    runPointsFor({ ...run, study: { runDay: "today", runPoints: 150 } }),
    50,
  );
  assert.equal(
    runPointsFor({ ...run, study: { runDay: "today", runPoints: 200 } }),
    0,
  );
  assert.equal(
    runPointsFor({ ...run, study: { runDay: "2020-01-01", runPoints: 200 } }),
    78,
  );
});

test("the game and the practice page convert points to problems at the server rate", () => {
  const medium = read("lib/server/brawl-practice-points.ts").match(
    /medium: (\d+)/,
  )[1];
  assert.equal(game.match(/PRACTICE_POINTS_PER_PROBLEM = (\d+)/)[1], medium);
  assert.equal(
    read("apps/native/src/lib/practice-game-notify.ts").match(
      /GAME_POINTS_PER_PROBLEM = (\d+)/,
    )[1],
    medium,
  );
});

test("from level 5 every upgrade offers an owned skill until all of them are full", () => {
  const source = between("const SKILL_CARD_LV", "function weaponOptions");
  const deal = new Function(
    "levels, level",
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
    assert.ok(cards.some((card) => card.kind === "u"));
    if (cards.some((card) => card.id === "pencil")) highest++;
  }
  assert.ok(highest > 1600, `the most trained skill appeared ${highest} times`);
  assert.ok(deal({ pencil: 10 }, 20).every((card) => card.kind === "s"));
});

test("every timed task can finish before the boss arrives, even with four players", () => {
  const timeline = new Function(
    `${between("const TIMELINE = ", "const EV_NAME")} return TIMELINE;`,
  )();
  const LONGEST_TASK = 120;
  const tasks = timeline.flatMap((event, slot) =>
    event?.[0] === "task" ? [slot * 30] : [],
  );
  assert.equal(tasks.length, 4);
  tasks.forEach((at, index) =>
    assert.ok(at + LONGEST_TASK <= (tasks[index + 1] ?? 600)),
  );
});

test("every skill has an upgrade stat that the game applies", () => {
  const upgrades = new Function(
    `${between("const LVUP = ", "const SKILL_GAIN")} return LVUP;`,
  )();
  for (const id of Object.keys(WEAPONS))
    assert.ok(["dmg", "rate"].includes(upgrades[id]), id);
});
