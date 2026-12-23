import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import JSZip from 'jszip';
import {
  blankWordStyles,
  loadWordMathFonts,
  wordDefaults,
  resolveWordFont,
} from '../../apps/native/src/data/word-defaults.ts';

function checkDefaults(styles, family = 'Microsoft YaHei') {
  const defaults = styles.match(/<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/)?.[0];
  assert.ok(defaults);
  for (const key of ['ascii', 'hAnsi', 'eastAsia', 'cs'])
    assert.ok(defaults.includes('w:' + key + '="' + family + '"'));
  assert.doesNotMatch(defaults, /Theme=/i);
  assert.match(defaults, /<w:sz w:val="24"\/>/);
  assert.match(defaults, /<w:szCs w:val="24"\/>/);
}

test('generated notes and answer documents inherit Microsoft YaHei at 12 pt', () => {
  checkDefaults(wordDefaults);
});

test('bundled Word template changes only default run typography, preserving headings and page styles', async () => {
  const nativeRequire = createRequire(new URL('../../apps/native/package.json', import.meta.url));
  const { BlankDOCX } = nativeRequire('superdoc');
  const zip = await JSZip.loadAsync(await (await fetch(BlankDOCX)).arrayBuffer());
  const original = await zip.file('word/styles.xml').async('string');
  const updated = blankWordStyles(original);
  checkDefaults(updated);
  const rest = (xml) => xml.replace(/<w:rPrDefault>[\s\S]*?<\/w:rPrDefault>/, '');
  assert.equal(rest(updated), rest(original));
  assert.equal(blankWordStyles(updated), updated);
});

test('Word settles unused bundled math faces without touching other document fonts', async () => {
  const loads = [];
  function font(family, status = 'unloaded', fails = false) {
    return {
      family,
      status,
      async load() {
        loads.push(family);
        this.status = fails ? 'error' : 'loaded';
        if (fails) throw new Error('missing optional face');
        return this;
      },
    };
  }
  const faces = new Set([
    font('KaTeX_AMS'),
    font('"KaTeX_Main"', 'unloaded', true),
    font('KaTeX_Math', 'loading'),
    font('KaTeX_Size1', 'loaded'),
    font('KaTeX_Size2', 'error'),
    font('Noto Sans SC'),
    font('Custom_KaTeX_Font'),
  ]);
  await loadWordMathFonts(faces);
  await loadWordMathFonts(faces);
  assert.deepEqual(loads, ['KaTeX_AMS', '"KaTeX_Main"']);
});

function canvas(hasYaHei) {
  return {
    font: '',
    measureText() {
      const local = hasYaHei && this.font.includes('Microsoft YaHei');
      return { width: local ? 50 : this.font.endsWith('monospace') ? 60 : 40 };
    },
  };
}

test('choose local YaHei only when the font is actually measurable', () => {
  assert.equal(resolveWordFont(canvas(true)), 'Microsoft YaHei');
  assert.equal(resolveWordFont(canvas(false)), 'Noto Sans SC');
  assert.equal(resolveWordFont(null), 'Noto Sans SC');
  assert.equal(resolveWordFont({ measureText: () => ({ width: 0 }) }), 'Noto Sans SC');
});

test('without YaHei the blank template and generated documents specify Noto Sans SC at 12pt', async (t) => {
  const before = globalThis.document;
  t.after(() => {
    if (before === undefined) delete globalThis.document;
    else globalThis.document = before;
  });
  globalThis.document = { createElement: () => ({ getContext: () => canvas(false) }) };
  const missing = await import('../../apps/native/src/data/word-defaults.ts?missing');
  checkDefaults(missing.wordDefaults, 'Noto Sans SC');
  checkDefaults(missing.blankWordStyles(wordDefaults), 'Noto Sans SC');
  assert.equal(missing.wordFont, 'Noto Sans SC');
});

test('both bundled Noto Sans SC faces are embeddable TrueType fonts with the requested weights', async () => {
  for (const [style, weight] of [
    ['Regular', 400],
    ['Bold', 700],
  ]) {
    const path = new URL(
      '../../apps/native/src/assets/fonts/NotoSansSC-' + style + '.ttf',
      import.meta.url,
    );
    const file = await readFile(path);
    assert.equal(file.readUInt32BE(0), 0x10000);
    const tables = Array.from({ length: file.readUInt16BE(4) }, (_, i) => 12 + i * 16);
    const entry = tables.find((i) => file.toString('ascii', i, i + 4) === 'OS/2');
    assert.ok(entry);
    const offset = file.readUInt32BE(entry + 8);
    assert.equal(file.readUInt16BE(offset + 4), weight);
    assert.equal(file.readUInt16BE(offset + 8), 0);
    assert.ok(file.includes(Buffer.from('Noto Sans SC ' + style, 'utf16le').swap16()));
  }
});
