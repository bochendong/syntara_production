import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { inkHex, inkSpectrum, readShortcuts, wordPalettes, wordInkDefaults } = await jiti.import(
  '../../apps/native/src/lib/word-ink-colors.ts',
);
const { parseInkTools } = await jiti.import('../../apps/native/src/lib/ink-tools.ts');

test('Word starts each tip on a visible shortcut without changing the practice palette', () => {
  const shared = parseInkTools(null, true);
  const { pen, pencil, highlighter } = wordInkDefaults(shared);
  assert.deepEqual(shared, parseInkTools(null, true));
  for (const [tool, tip] of Object.entries({ ball: pen, pencil, highlighter })) {
    assert.ok(readShortcuts(tool, null).includes(tip.color));
    assert.ok(wordPalettes[tool].shortcuts.every((color) => wordPalettes[tool].colors[color]));
  }
  assert.equal(new Set([pen.color, pencil.color, highlighter.color]).size, 3);
});

test('Word restores each nib independently and preserves previous custom colors', () => {
  const tools = parseInkTools(null, true);
  tools.pen.custom = tools.pen.color;
  tools.pencil.color = '#6091ab';
  tools.highlighter.color = '#79fbcd';
  assert.deepEqual(wordInkDefaults(tools), tools);
  assert.deepEqual(readShortcuts('ball', '["#ABCD00",null,"abcd00","wrong"]'), ['#abcd00']);
  assert.deepEqual(readShortcuts('pencil', 'bad'), wordPalettes.pencil.shortcuts);
  assert.ok(readShortcuts('highlighter', null, '#79fbcd').includes('#79fbcd'));
  assert.ok(!readShortcuts('pencil', null).includes('#79fbcd'));
});

test('the grid has 13 by 10 distinct RGB colors and HEX input rejects invalid values', () => {
  const grid = inkSpectrum();
  assert.equal(grid.length, 130);
  assert.equal(new Set(grid).size, 130);
  assert.ok(grid.every((hex) => inkHex(hex) === hex));
  assert.equal(inkHex(' 0A4Eff '), '#0a4eff');
  for (const value of ['#abc', '1234567', 'zz0000', '']) assert.equal(inkHex(value), undefined);
});
