import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { practiceDocument, isWordQuestion } = load(
  '../../apps/native/src/components/chat-rich/word-question.ts',
);
const { readBankWordAnswer, readWordAnswer } = load(
  '../../apps/native/src/components/chat-rich/word-answer.ts',
);
const { paragraphDocument, wordDocument } = load('../../apps/native/src/ai/workspace-word.ts');
const { equation } = load('../../apps/native/src/components/word-insert.ts');

// Add just the browser conveniences missing from xmldom in this Node test process.
Object.assign(globalThis, { DOMParser, XMLSerializer });
Document.prototype.querySelector = function (name) {
  return this.getElementsByTagName(name)[0] ?? null;
};
Element.prototype.append = function (...nodes) {
  for (const node of nodes) this.appendChild(node);
};
Element.prototype.prepend = function (node) {
  this.insertBefore(node, this.firstChild);
};
Element.prototype.remove = function () {
  this.parentNode.removeChild(this);
};

const prompt = {
  course: 'MAT102',
  title: 'Final <A> & review',
  number: 3,
  points: 5,
  language: 'en-US',
  question: 'Given **positive** $x$ and $y$.\n$$x^2 + y^2 = 1$$',
  part: { label: 'b', prompt: 'Find $xy$.' },
};
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const val = (node, name = 'val') => node.getAttributeNS(word, name);
const byName = (node, name) => [...node.getElementsByTagNameNS(word, name)];
async function save({ doc, zip }) {
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'blob' });
}

test('the whole exam prompt is one locked control before an empty editable paragraph', async () => {
  const { source, promptParagraphs } = await practiceDocument({ text: '' }, prompt);
  const { body } = await wordDocument(source);
  const [question, answer, section] = body.children;
  assert.equal(body.children.length, 3);
  assert.ok(isWordQuestion(question));
  assert.equal(val(byName(question, 'lock')[0]), 'sdtContentLocked');
  assert.equal(promptParagraphs, byName(question, 'p').length);
  assert.equal(question.getElementsByTagNameNS('*', 'oMath').length, 4);
  assert.match(
    question.textContent,
    /MAT102.*Final <A> & review.*\[5 marks\].*3\..*positive.*\(b\).*Find.*Answer/,
  );
  assert.doesNotMatch(question.textContent, /\*\*|\$/);
  assert.equal(byName(question, 'bottom').length, 1);
  assert.equal(answer.localName, 'p');
  assert.equal(byName(answer, 'lock').length, 0);
  assert.equal(section.localName, 'sectPr');
  assert.equal(val(byName(section, 'pgSz')[0], 'w'), '12240');
  assert.equal(val(byName(section, 'pgSz')[0], 'h'), '15840');
  assert.equal(val(byName(section, 'pgMar')[0], 'left'), '1440');
  assert.equal(val(byName(section, 'pgMar')[0], 'top'), '1120');
  assert.equal(await readBankWordAnswer(source), '');
  assert.deepEqual(await readWordAnswer(source), { text: '', images: [] });
});

test('reopening an older draft replaces only the prompt and page setup, retaining native answers', async () => {
  const legacy = await paragraphDocument('First line\nSecond line ', undefined, 'answer');
  const math = new DOMParser().parseFromString(equation('\\frac{1}{2}').omml, 'application/xml');
  legacy.body.children[1].append(legacy.doc.importNode(math.documentElement, true));
  const old = await save(legacy);
  const answer = 'First line\nSecond line $\\frac{1}{2}$';
  assert.equal((await readWordAnswer(old)).text, answer);
  const first = await practiceDocument({ word: old, text: 'stale' }, prompt);
  const { source } = await practiceDocument(
    { word: first.source, text: 'stale' },
    { course: 'MAT102', title: '期末试卷', number: 3, points: 5, question: '给定 $x$。' },
  );
  const { body } = await wordDocument(source);
  assert.equal(byName(body, 'sdt').length, 1);
  assert.equal(byName(body, 'pgSz').length, 1);
  assert.equal(byName(body, 'pgMar').length, 1);
  assert.match(body.textContent, /期末试卷.*\[5 分\].*给定.*作答/);
  assert.doesNotMatch(body.textContent, /review|positive|Find|stale/);
  assert.equal(await readBankWordAnswer(source), answer);
  assert.equal((await readWordAnswer(source)).text, answer);
});

test('bank preserves long answers, while chat keeps its submission budget', async () => {
  const text = '推导'.repeat(2000);
  const { source } = await practiceDocument({ text }, prompt);
  assert.equal(await readBankWordAnswer(source), text);
  await assert.rejects(readWordAnswer(source), /3600/);
});

test('narrow panes reflow the sheet, keep the mark tab inside and restore Letter on desktop', async () => {
  const text = 'Keep my answer';
  let draft = { text };
  for (const available of [390, 320, 699, 700, 1024]) {
    const { source, promptParagraphs } = await practiceDocument(draft, prompt, available);
    const { body } = await wordDocument(source);
    const [question] = body.children;
    const width = Number(val(byName(body, 'pgSz')[0], 'w'));
    const margin = byName(body, 'pgMar')[0];
    const left = Number(val(margin, 'left'));
    const right = Number(val(margin, 'right'));
    const tab = byName(question, 'tab').find((node) => val(node) === 'right');
    assert.equal(Number(val(tab, 'pos')), width - left - right - 20);
    assert.equal(promptParagraphs, byName(question, 'p').length);
    assert.equal(val(byName(question, 'lock')[0]), 'sdtContentLocked');
    assert.equal(val(byName(question, 'sz')[0]), '24');
    assert.equal(await readBankWordAnswer(source), text);
    if (available < 700) {
      assert.equal(width / 15, available - 24);
      assert.equal(left, right);
      assert.ok(left < width * 0.06);
      assert.equal(byName(question, 'br').length, 1);
      assert.match(question.textContent, /MAT102.*\[5 marks\].*Final/);
    } else {
      assert.deepEqual([width, left, right], [12240, 1440, 1440]);
      assert.equal(byName(question, 'br').length, 0);
      assert.match(question.textContent, /MAT102.*Final.*\[5 marks\]/);
    }
    draft = { word: source, text: '' };
  }
});

test('reopening after deletion restores an empty paragraph outside the protected region', async () => {
  const { source } = await practiceDocument({ text: 'removed' }, prompt);
  const original = await wordDocument(source);
  original.body.children[1].remove();
  const reopened = await practiceDocument({ word: await save(original), text: '' }, prompt);
  const { body } = await wordDocument(reopened.source);
  assert.deepEqual(
    Array.from(body.children, (node) => node.localName),
    ['sdt', 'p', 'sectPr'],
  );
  assert.equal(await readBankWordAnswer(reopened.source), '');
});

test('bank rejects embedded images, but skips pictures in locked or deleted content', async () => {
  const { source } = await practiceDocument({ text: 'answer' }, prompt);
  const file = await wordDocument(source);
  const { body, element: w } = file;
  const deleted = w('del');
  deleted.append(w('drawing'));
  body.children[1].append(deleted);
  byName(body.children[0], 'p')[0].append(w('drawing'));
  assert.equal(await readBankWordAnswer(await save(file)), 'answer');
  for (const kind of ['drawing', 'pict', 'object']) {
    const picture = w(kind);
    body.children[1].append(picture);
    await assert.rejects(readBankWordAnswer(await save(file)), /拍照/);
    picture.remove();
  }
});

test('an export without its question marker cannot send the prompt for grading', async () => {
  const { source } = await practiceDocument({ text: 'answer' }, prompt);
  const file = await wordDocument(source);
  byName(file.body, 'tag')[0].remove();
  await assert.rejects(readBankWordAnswer(await save(file)), /题面/);
});
