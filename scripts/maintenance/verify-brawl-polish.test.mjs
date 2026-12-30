import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { SOUNDS, peakGain } from '../../apps/native/public/games/sandbox-brawl/brawl-sounds.js';
import { WEAPONS } from '../../apps/native/public/games/sandbox-brawl/combat-catalog.js';
import {
  MONSTER_PARTS,
  monsterPose,
  partWeights,
  strikeCurve,
} from '../../apps/native/public/games/sandbox-brawl/monster-motion.js';

const gameDir = new URL('../../apps/native/public/games/sandbox-brawl/', import.meta.url);
const game = readFileSync(new URL('game.js', gameDir), 'utf8');

test('every skill has its own sound, and every sound the game asks for exists', () => {
  for (const id of Object.keys(WEAPONS)) assert.ok(SOUNDS[id], `${id} is silent`);
  const scripts = readdirSync(gameDir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(new URL(name, gameDir), 'utf8'))
    .join('\n');
  const used = [...scripts.matchAll(/(?:sfx|gameAudio\.play)\('(\w+)'/g)].map((match) => match[1]);
  assert.ok(used.length > 30);
  for (const name of used) assert.ok(SOUNDS[name], `${name} is not defined`);
});

test('no effect is loud enough to clip by itself', () => {
  for (const [name, sound] of Object.entries(SOUNDS)) {
    assert.ok(peakGain(sound) < 1, `${name}: ${peakGain(sound)}`);
    // Exponential ramps throw on zero or negative values.
    for (const layer of sound.layers)
      assert.ok(layer.from > 0 && layer.to > 0 && layer.gain > 0 && layer.dur > 0);
  }
});

test('legs step in opposition and the body between them stays still', () => {
  const [top, middle] = MONSTER_PARTS.clock.legs;
  assert.ok(partWeights('clock', middle - 60, top + 40).leg < -0.9);
  assert.ok(partWeights('clock', middle + 60, top + 40).leg > 0.9);
  assert.equal(Math.abs(partWeights('clock', middle, top + 40).leg), 0);
  assert.equal(Math.abs(partWeights('clock', middle + 60, top - 60).leg), 0);
});

test('a boss draws back, strikes and settles when its attack counter changes', () => {
  assert.ok(strikeCurve(0.41) < -0.95);
  assert.ok(strikeCurve(0.53) > 0.9);
  assert.ok(Math.abs(strikeCurve(2)) < 0.01);
  const boss = { atkN: 0, hp: 100, maxHp: 100, ph: 0, moving: 0 };
  const rest = { ...monsterPose('dean', boss, 10) };
  boss.atkN = 1;
  monsterPose('dean', boss, 10);
  const windup = { ...monsterPose('dean', boss, 10.41) };
  const strike = { ...monsterPose('dean', boss, 10.54) };
  assert.ok(windup.bend > rest.bend + 0.08, 'leans away before the attack');
  assert.ok(strike.bend < rest.bend - 0.08, 'throws its weight forward');
});

test('a boss staggers once for each quarter of health and frozen monsters hold still', () => {
  const boss = { atkN: 0, hp: 100, maxHp: 100 };
  monsterPose('coach', boss, 1);
  boss.hp = 70;
  monsterPose('coach', boss, 1);
  assert.ok(monsterPose('coach', boss, 1.35).bend > 0.2);
  assert.ok(Math.abs(monsterPose('coach', boss, 4).bend) < 0.1);
  const frozen = { ph: 2, moving: 1, frz: 1, seed: 0.3 };
  const first = { ...monsterPose('cross', frozen, 1) };
  assert.deepEqual({ ...monsterPose('cross', frozen, 1.4) }, first);
});

test('the frame limiter holds 60 frames a second on faster screens', () => {
  const source = game.match(/const FRAME_MS = [\s\S]*?\nfunction frameDue[\s\S]*?\n}/)[0];
  const rate = (hertz) => {
    const frameDue = new Function(`${source}\nreturn frameDue;`)();
    let drawn = 0;
    for (let i = 0; i < hertz * 10; i++) if (frameDue(1000 + (i * 1000) / hertz)) drawn++;
    return drawn / 10;
  };
  assert.equal(rate(30), 30);
  assert.equal(rate(60), 60);
  for (const hertz of [75, 90, 120, 144])
    assert.ok(Math.abs(rate(hertz) - 60) <= 1, `${hertz} Hz draws ${rate(hertz)}`);
});
