import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { buildEco101Preview } = load('../../apps/native/src/qa/eco101-preview.ts');
const { hasBilingualProblem, localizeProblem } = load(
  '../../apps/native/src/lib/problem-language.ts',
);
const { answerDiagram } = load('../../apps/native/src/data/answer-diagram.ts');
const { writtenGrid, writtenGridText, writtenGridCells } = load(
  '../../apps/native/src/components/problem-bank/written-grid.ts',
);
const { wordFieldsFor } = load('../../apps/native/src/components/problem-bank/word-fields.ts');
const { wordSolutionTable, wordSolutionContent } = load(
  '../../apps/native/src/components/problem-bank/word-solution-data.ts',
);
const { wordPromptInline } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);

function paper(lang) {
  const previous = globalThis.document;
  try {
    globalThis.document = {
      createElement(name) {
        assert.equal(name, 'canvas');
        return createCanvas(1, 1);
      },
    };
    return buildEco101Preview({ createdAt: 1_800_000_000_000 }, lang);
  } finally {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  }
}
const preview = paper();
const english = preview.locales['en-US'],
  chinese = preview.locales['zh-CN'];

test('ECO101 opens in English with a native language switch on all four sheets and eight examples', () => {
  assert.equal(preview.language, 'en-US');
  const zh = paper('zh');
  assert.equal(zh.language, 'zh-CN');
  assert.equal(preview.problems.length, 4);
  for (const [index, base] of preview.problems.entries()) {
    const en = english.problems[index],
      cn = chinese.problems[index];
    assert.equal(en.id, cn.id);
    assert.ok(hasBilingualProblem(base));
    assert.ok(hasBilingualProblem(zh.problems[index]));
    assert.equal(localizeProblem(base, 'zh-CN').title, cn.title);
    assert.equal(localizeProblem(zh.problems[index], 'en-US').title, en.title);
    assert.equal(en.chapterName, 'ECO101 · Microeconomics');
    assert.equal(cn.chapterName, 'ECO101 · 微观经济学');
    const enHistory = english.history.get(en.id),
      cnHistory = chinese.history.get(cn.id);
    assert.equal(enHistory.length, 2);
    assert.deepEqual(
      enHistory.map((r) => [r.id, r.score, r.createdAt]),
      cnHistory.map((r) => [r.id, r.score, r.createdAt]),
    );
    assert.doesNotMatch(JSON.stringify([en, enHistory]), /\p{Script=Han}/u);
    assert.ok(cnHistory.every((r) => /\p{Script=Han}/u.test(r.result.feedback)));
    for (const [p, locale] of [
      [en, 'en-US'],
      [cn, 'zh-CN'],
    ]) {
      const solution = wordSolutionContent(p, locale);
      assert.ok(solution.explanation);
      assert.equal(JSON.stringify(p.publicContent).includes(solution.explanation), false);
    }
  }
});

test('both versions use the unmarked graph for drawing and the same equilibrium coordinates in review', async () => {
  const backgrounds = [];
  for (const edition of [english, chinese]) {
    const question = edition.problems[0];
    const [plain, solved] = question.publicContent.assets.images;
    assert.equal(answerDiagram(question.publicContent).background, plain.src);
    backgrounds.push(plain.src);
    assert.equal(edition.history.get(question.id)[0].answer.images[0].dataUrl, solved.src);
    const canvas = createCanvas(plain.width, plain.height);
    const ctx = canvas.getContext('2d');
    for (const image of [plain, solved]) {
      ctx.drawImage(await loadImage(image.src), 0, 0);
      const pixel = Array.from(ctx.getImageData(414, 248, 1, 1).data);
      assert.deepEqual(pixel, image === plain ? [35, 87, 172, 255] : [179, 44, 33, 255]);
    }
  }
  assert.notEqual(backgrounds[0], backgrounds[1]);
});

test('matrix notes, fill-in answers and choice keys survive changing the language in either direction', () => {
  for (const [a, b] of [
    [english, chinese],
    [chinese, english],
  ]) {
    const source = writtenGrid(a.problems[1].publicContent);
    const target = writtenGrid(b.problems[1].publicContent);
    const draft = {
      '1:c1': '12',
      '1:c2': '24',
      '2:c1': '0',
      '2:c2': '18',
      explanation: 'draft | 说明',
    };
    assert.deepEqual(writtenGridCells(target.table, writtenGridText(source.table, draft)), draft);
    for (const entry of a.history.get(a.problems[1].id)) {
      assert.deepEqual(
        writtenGridCells(target.table, entry.answer.text),
        writtenGridCells(source.table, entry.answer.text),
      );
    }
    const fill = a.problems[2],
      fields = wordFieldsFor(fill.publicContent);
    const saved = wordSolutionTable(fill, fields);
    assert.deepEqual(wordFieldsFor(b.problems[2].publicContent).fromCells(saved.cells), {
      price: '8',
      quantity: '20',
    });
    assert.deepEqual(
      a.problems[3].grading.correctOptionIds,
      b.problems[3].grading.correctOptionIds,
    );
    assert.deepEqual(a.problems[3].publicContent.options, b.problems[3].publicContent.options);
    for (const content of [source.prompt, a.problems[3].publicContent.stem]) {
      assert.ok(![...wordPromptInline(content)].some((part) => part.type === 'math'));
    }
  }
});
