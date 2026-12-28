import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import JSZip from 'jszip';
import katex from 'katex';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { lessonLatex } = load('../../apps/native/src/components/lesson-math.ts');
const { toLatex } = load('../../apps/native/src/components/word-equation-edit.ts');
const { paragraphText } = load('../../apps/native/src/data/teaching-paper.ts');
const { styledPromptRuns } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const handout = (name) => load('../../apps/native/src/components/handout/' + name + '.ts');
const {
  symbolEdits,
  replaceSymbols,
  handoutFigures,
  scanSignatures,
  matchesScanParagraph,
  figureCrops,
} = handout('handout-symbols');
const { symbolLessons } = handout('symbol-sources');
const { logicAnswers } = handout('logic-symbols');
const { repairLogic } = load('../../apps/native/src/data/handout-logic-repairs.ts');
const { promptImages } = load('../../apps/native/src/data/handout-prompt-images.ts');
const { promptStart } = load('../../apps/native/src/data/handout-prompt-map.ts');
const math = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const parse = (s) => new DOMParser().parseFromString(s, 'application/xml');
const formula = (xml) =>
  parse('<m:oMath xmlns:m="' + math + '" xmlns:w="urn:word">' + xml + '</m:oMath>').documentElement;
const run = (s) => '<m:r><m:t>' + s + '</m:t></m:r>';
const cell = (s) => '<m:e>' + s + '</m:e>';
const render = (tex) =>
  katex.renderToString(tex, {
    throwOnError: true,
    trust: false,
    maxExpand: 300,
    maxSize: 10,
    strict: 'ignore',
  });

test('lesson math preserves negation, set separators, double-struck letters and prime marks', () => {
  const set = formula(
    '<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val="}"/></m:dPr>' +
      cell(run('x')) +
      cell(run('~P(x)')) +
      '</m:d>' +
      '<m:r><m:rPr><m:scr m:val="double-struck"/></m:rPr><m:t>∈R</m:t></m:r>',
  );
  assert.equal(lessonLatex(set), '\\left\\{x\\mid \\sim P(x)\\right\\}∈\\mathbb{R}');
  assert.throws(() => toLatex(set));
  const prime = formula('<m:sSup>' + cell(run('f')) + '<m:sup>' + run('′′') + '</m:sup></m:sSup>');
  assert.equal(lessonLatex(prime), "{f}''");
});

test('Word revisions cannot restore a deleted script or erase the new one', () => {
  const old =
    '<m:sSup><m:sSupPr><m:ctrlPr><w:del/></m:ctrlPr></m:sSupPr>' +
    cell(run('2')) +
    '<m:sup>' +
    run('-1') +
    '</m:sup></m:sSup>';
  const latest = '<m:r><w:ins><m:t>2</m:t></w:ins><w:lastRenderedPageBreak/></m:r>';
  assert.equal(paragraphText(formula(old)), '');
  assert.equal(paragraphText(formula(old + latest)), '$2$');
  assert.throws(() => toLatex(formula(latest)));
});

test('empty alignment cells, delimiters, cases and boxed limits typeset without editor tokens', () => {
  const matrix =
    '<m:m><m:mr>' +
    cell(run('x')) +
    cell(run('x≥0')) +
    '</m:mr><m:mr>' +
    cell('') +
    cell(run('x&lt;0')) +
    '</m:mr></m:m>';
  const cases = lessonLatex(formula(run('f(x)={') + matrix));
  assert.match(cases, /\\begin\{cases\}/);
  assert.doesNotMatch(cases, /placeholder/);
  render(cases);
  const abs =
    '<m:d><m:dPr><m:begChr m:val="∣"/><m:endChr m:val="∣"/></m:dPr>' + cell(run('x')) + '</m:d>';
  const box = lessonLatex(formula('<m:borderBox>' + cell(abs) + '</m:borderBox>'));
  assert.equal(box, '\\boxed{\\left|x\\right|}');
  render(box);
});

test('corrections keep adjacent table formulas apart and respect edited source text', () => {
  const edits = symbolEdits['PHL245-01']['0D2ACCDA'];
  assert.equal(
    replaceSymbols('$P$$∼P$$P\\to ∼P$$T$$F$$F$$F$$T$$T$', edits),
    '$P$$∼P$$P\\land ∼P$$T$$F$$F$$F$$T$$F$',
  );
  assert.equal(replaceSymbols('edited', symbolEdits['MAT102-08']['75B28A28']), 'edited');
  assert.equal(logicAnswers['7B89BB79'].answerText, 'D');
  assert.doesNotMatch(logicAnswers['26DD150F'].answerText, /≠|\\ne\b/);
});

test('PHL245 uses a normal circled dot for the second sentence in both notation styles', () => {
  const edits = symbolEdits['PHL245-01'];
  const rule = 'If $⊡$ and $⨀\\space $ then $(⊡\\to ⨀)$';
  assert.equal(replaceSymbols(rule, edits['31128ED2']), 'If $⊡$ and $⊙\\space $ then $(⊡\\to ⊙)$');
  for (const [id, source, expected] of [
    ['11DE8661', '(⊡→⨀)', '(⊡\\to ⊙)'],
    ['20D5E9D1', '⊡→⨀', '⊡\\to ⊙'],
  ]) {
    const tex = replaceSymbols(lessonLatex(formula(run(source))), edits[id]);
    assert.equal(tex, expected);
    const html = katex.renderToString(tex, { displayMode: true, output: 'html' });
    assert.match(html, /class="mord">⊙</);
    assert.doesNotMatch(html, /large-op|⨀/);
  }
  assert.equal(lessonLatex(formula(run('⨀'))), '⨀');
});

test('a hard break inside Word math preserves four clickable judgments', () => {
  const end = paragraphText(formula('<m:r><m:t>x</m:t><w:br/></m:r>'));
  assert.equal(end, '$x$\n');
  const block = [
    'Determine whether each of the quantified statements is true or false.',
    '1. $∀x\\space ∈N,{x}^{2}≥0$\n2. $∃x∈R,x=\\sqrt{1},$\n3. $∀x∈Q,∀y∈Q,x+y∈Q,$',
    '4. $∃x∈N,∃y∈N,x/y∈N.$',
  ].map((text, i) => ({ id: i === 0 ? '7381A813' : String(i), text }));
  const exercise = { mapped: true, start: 0, end: 3, answerText: '四项都为真。' };
  repairLogic(block, exercise, 'MAT102');
  assert.equal(exercise.choiceStatements.length, 4);
  assert.match(exercise.choiceStatements[1], /\\sqrt\{1\}/);
});

test('every replacement scan has a source signature and renderable math', () => {
  for (const [lesson, entries] of Object.entries(handoutFigures)) {
    for (const [id, text] of Object.entries(entries)) {
      for (const hash of scanSignatures(lesson, id)) assert.match(hash, /^[a-f0-9]{24}$/);
      const markers = text.split('@@figure@@').length - 1;
      if (markers) assert.equal(figureCrops(lesson, id).length, markers, lesson + ' ' + id);
      for (const token of styledPromptRuns(text)) {
        if (token.type === 'math') render(token.value);
        else assert.doesNotMatch(token.value, /\\(?:frac|sqrt|begin|int|sum)\b|\$\$/);
      }
    }
  }
});

// Original handouts stay on the teacher's machine. Include every installed
// lecture in local runs, while keeping the fixtures above usable in CI.
const directory = new URL('../../apps/native/.local-handouts/', import.meta.url);
const catalog = new URL('catalog.json', directory);
const knownPrompts = new Set(Object.values(promptImages));
// Non-text question art, slides already cropped by repairCalculus and the
// interactive PHL245 truth table. A new scan should trigger review even
// when nobody has transcribed the same image in another course.
const reviewedFigures = new Set([
  '20eeddd81b5530f7bbc758ac',
  '73f41d71ba920f500004982d', // CSC108 automata
  'a041731d80241944a0f8ad0c',
  '27eefbac6014fcb588cef279',
  'e334be8b2f7d02db6959d00e',
  'f22f45953ebf6074944b3ab1', // MAT102 diagrams
  'e3622631464da0ce4ed67576',
  'e27e62bff024031e89b61671',
  '3f989974ff01f7f36d0e973e',
  'd09b562986c3815254588daf',
  'fd03e45e9005103a06c2e044',
  '2697ea1b7704dd757cb8e385',
  'f4ee717e7bcaf3c3e05d7b57', // MAT135 graphs and graph-based activities
  'a611c2b9bd11b217027fd38b', // PHL245-02
]);

// Search the whole body, including prompts just outside a mapped Word table.
// Word can crop a different part of the same source image for the answer.
async function checkScans(zip, id, rows, map) {
  const rels = parse(await zip.file('word/_rels/document.xml.rels').async('string'));
  const paths = new Map(
    [...rels.documentElement.children].map((rel) => [
      rel.getAttribute('Id'),
      rel.getAttribute('Target'),
    ]),
  );
  const source = rows.map((row, i) => ({
    id: map.anchors[i],
    tableAnchor: row.localName === 'tbl' ? map.anchors[i] : undefined,
  }));
  const figures = handoutFigures[id] ?? {};
  const found = new Map();
  for (const [i, row] of rows.entries()) {
    for (const image of row.getElementsByTagNameNS('*', 'blip')) {
      const path = paths.get(image.getAttribute('r:embed'));
      if (!path) continue;
      const bytes = await zip.file('word/' + path).async('uint8array');
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
      const anchor = map.anchors[i];
      const label = id + ' ' + anchor;
      if (figures[anchor]) found.set(anchor, [...(found.get(anchor) ?? []), hash]);
      if (map.exercises.some(({ answer }) => answer && answer[0] <= i && i < answer[1])) continue;
      const inQuestion = map.exercises.some(
        ({ start, end, grid }) =>
          (start <= i && i < end) || (grid && start === i + 1 && end === start + 1),
      );
      if (!knownPrompts.has(hash)) {
        if (inQuestion && !figures[anchor])
          assert.ok(reviewedFigures.has(hash), label + ' unreviewed scan');
        continue;
      }
      assert.equal(promptImages[anchor], hash, label);
      assert.ok(
        map.exercises.some(
          (exercise, j) =>
            promptStart(exercise, source, map.exercises[j - 1]) <= i && i < exercise.end,
        ),
        label + ' outside question range',
      );
    }
  }
  for (const anchor of Object.keys(figures)) {
    const row = rows[map.anchors.indexOf(anchor)];
    assert.ok(matchesScanParagraph(id, anchor, paragraphText(row), row), id + ' ' + anchor);
    assert.ok(!matchesScanParagraph(id, anchor, 'Edited in Word', row));
    assert.deepEqual(found.get(anchor), scanSignatures(id, anchor), id + ' ' + anchor);
  }
}

test(
  'installed lectures have valid formulas and matching correction anchors',
  { skip: !existsSync(catalog) },
  async (t) => {
    const list = JSON.parse(await readFile(catalog, 'utf8'));
    let count = 0;
    for (const { id } of list) {
      const zip = await JSZip.loadAsync(await readFile(new URL(id + '.docx', directory)));
      const read = async (path) => parse(await zip.file(path).async('string'));
      const doc = await read('word/document.xml');
      const map = JSON.parse((await read('customXml/speedup.xml')).documentElement.textContent);
      const rows = [...doc.getElementsByTagNameNS('*', 'body')[0].children].filter((e) =>
        ['p', 'tbl'].includes(e.localName),
      );
      assert.equal(rows.length, map.anchors.length, id);
      await checkScans(zip, id, rows, map);
      const changes = symbolEdits[id] ?? {};
      if (Object.keys(changes).length || handoutFigures[id])
        assert.equal(symbolLessons[map.anchors[map.exercises[0].start]], id);
      for (const row of rows) {
        for (const eq of row.getElementsByTagNameNS(math, 'oMath')) {
          const tex = lessonLatex(eq);
          if (tex.trim()) {
            render(tex);
            count++;
          }
        }
      }
      for (const [anchor, edits] of Object.entries(changes)) {
        const i = map.anchors.indexOf(anchor);
        assert.ok(i >= 0, id + ' ' + anchor);
        const before = paragraphText(rows[i]).trim();
        const after = replaceSymbols(before, edits);
        assert.notEqual(after, before, id + ' ' + anchor);
        for (const m of after.matchAll(/\$([^$]+)\$/g)) render(m[1]);
      }
    }
    t.diagnostic(list.length + ' lectures, ' + count + ' non-empty Word equations');
  },
);
