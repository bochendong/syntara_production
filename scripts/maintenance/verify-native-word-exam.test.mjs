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

test('inline practice retains the locked control before an empty editable paragraph', async () => {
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
  assert.equal(val(byName(section, 'pgSz')[0], 'w'), '11906');
  assert.equal(val(byName(section, 'pgSz')[0], 'h'), '16838');
  assert.equal(val(byName(section, 'pgMar')[0], 'left'), '1440');
  assert.equal(val(byName(section, 'pgMar')[0], 'top'), '1120');
  assert.equal(await readBankWordAnswer(source), '');
  assert.deepEqual(await readWordAnswer(source), { text: '', images: [] });
});

test('the locked question can wrap after the punctuation following inline math', async () => {
  const question = '估算 $h(3.1)$。只看图就能排除三个式子。';
  const { source } = await practiceDocument(
    { text: '原样。保留' },
    { ...prompt, question, part: undefined },
  );
  const { body } = await wordDocument(source);
  assert.match(body.children[0].textContent, /。 只看图/);
  assert.equal(await readBankWordAnswer(source), '原样。保留');
});

test('a dense bilingual prompt breaks at a sentence boundary outside the formulas', async () => {
  const question = '考虑 $f(x)$。在 $x=0$ 处用 $g(x)$ 近似 $f(x)$。图中虚线为近似函数。';
  const { source } = await practiceDocument({ text: '' }, { ...prompt, question, part: undefined });
  const { body } = await wordDocument(source);
  const paragraphs = byName(body.children[0], 'p');
  assert.equal(paragraphs.filter((p) => p.textContent.endsWith('。')).length, 3);
  assert.equal(body.children[0].getElementsByTagNameNS('*', 'oMath').length, 4);
});

test('book titles and emphasis across Word objects preserve the literal operators', async () => {
  const question =
    'In *The South African*, *Hint:* use a * b * c.\n**Explain why `n ** 2` and $x$ differ.** Leave 2 ** 3 ** 4 alone.';
  const { source } = await practiceDocument({ text: '' }, { ...prompt, question, part: undefined });
  const { body } = await wordDocument(source);
  const locked = body.children[0];
  const styled = (tag) => byName(locked, tag).map((el) => el.parentNode.parentNode.textContent);
  assert.deepEqual(styled('i'), ['The South African', 'Hint:']);
  for (const run of ['Explain why ', 'n ** 2', ' and ', ' differ.'])
    assert.ok(styled('b').includes(run));
  assert.equal(locked.getElementsByTagNameNS('*', 'oMath').length, 1);
  assert.match(locked.textContent, /use a \* b \* c\./);
  assert.match(locked.textContent, /differ\. Leave 2 \*\* 3 \*\* 4 alone\./);
});

test('wide series keep paired observations, row labels and all cell paragraphs inside the lock', async () => {
  const labels = Array.from({ length: 15 }, (_, i) => String(2000 + i));
  const amounts = labels.map((_, i) => String(14 - i));
  const question = [['Year', ...labels], Array(16).fill('---'), ['Temperature (°C)', ...amounts]]
    .map((row) => row.join(' | '))
    .join('\n');
  let draft = { text: 'My working' };
  for (let i = 0; i < 2; i++) {
    const { source, promptParagraphs } = await practiceDocument(draft, {
      ...prompt,
      question,
      pageHeader: true,
      answerBox: true,
    });
    const { body } = await wordDocument(source);
    const [locked, answer] = body.children;
    assert.ok(isWordQuestion(locked));
    assert.equal(promptParagraphs, byName(locked, 'p').length);
    assert.equal(answer.textContent, 'My working');
    assert.equal(await readBankWordAnswer(source), 'My working');
    const strips = byName(locked, 'tbl');
    assert.equal(strips.length, 3);
    for (const [j, strip] of strips.entries()) {
      const rows = byName(strip, 'tr').map((row) => byName(row, 'tc').map((c) => c.textContent));
      assert.deepEqual(rows, [
        ['Year', ...labels.slice(j * 5, j * 5 + 5)],
        ['Temperature (°C)', ...amounts.slice(j * 5, j * 5 + 5)],
      ]);
      assert.equal(byName(strip, 'ind').length, 0);
      const width = byName(strip, 'gridCol').reduce((s, c) => s + Number(val(c, 'w')), 0);
      assert.equal(width, Number(val(byName(strip, 'tblW')[0], 'w')));
    }
    draft = { word: source, text: '' };
  }
});

test('short options leave room beside a diagram without shrinking rich, long or multiline answers', async () => {
  const { compactChoiceCount } = load(
    '../../apps/native/src/components/problem-bank/word-exam-prompt.ts',
  );
  const choice = {
    type: 'choice',
    options: ['Graph A', 'Graph B', 'Graph C'].map((label) => ({ label })),
  };
  assert.equal(compactChoiceCount(choice), 3);
  for (const label of ['two\nlines', '$x^2$', 'wide option '.repeat(6)]) {
    assert.equal(compactChoiceCount({ ...choice, options: [{ label }] }), undefined);
  }
  const { source } = await practiceDocument(
    { text: '' },
    {
      ...prompt,
      reserveResponse: true,
      compactChoiceCount: compactChoiceCount(choice),
      totalMarks: 11,
      points: undefined,
    },
  );
  const { body } = await wordDocument(source);
  assert.match(body.textContent, /\[Total: 11 marks\]/);
  assert.ok(Number(val(byName(body, 'spacing').at(-1), 'line')) < 6000);
});

test('exam headers end at the rule and continuation pages start with only the part label', async () => {
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const exam = { ...prompt, pageHeader: true, answerBox: true, number: 14, continuation: true };
  let draft = { text: 'My answer' };
  for (const label of ['b', 'g']) {
    const { source, promptParagraphs } = await practiceDocument(draft, {
      ...exam,
      part: { ...prompt.part, label },
    });
    const { body, zip } = await wordDocument(source);
    const refs = byName(body, 'headerReference');
    assert.equal(refs.length, 1);
    assert.equal(val(refs[0], 'type'), 'default');
    const read = async (path) =>
      new DOMParser().parseFromString(await zip.file(path).async('string'), 'application/xml');
    const links = await read('word/_rels/document.xml.rels');
    const [link, ...others] = Array.from(links.documentElement.children).filter(
      (node) => node.getAttribute('Type') === rel + '/header',
    );
    assert.equal(others.length, 0);
    assert.equal(link.getAttribute('Id'), refs[0].getAttributeNS(rel, 'id'));
    const path = 'word/' + link.getAttribute('Target');
    const header = (await read(path)).documentElement;
    const types = await read('[Content_Types].xml');
    assert.equal(
      Array.from(types.documentElement.children).filter(
        (node) => node.getAttribute('PartName') === '/' + path,
      ).length,
      1,
    );
    assert.equal(header.localName, 'hdr');
    assert.match(header.textContent, /MAT102.*Final.*\[5 marks\]$/);
    assert.doesNotMatch(header.textContent, /14\.|positive|Find|Answer/);
    assert.equal(byName(header, 'p').length, 1);
    assert.equal(byName(header, 'bottom').length, 1);
    const margins = byName(body, 'pgMar')[0];
    assert.equal(val(margins, 'header'), '540');
    assert.equal(val(margins, 'top'), '1440');
    const locked = body.children[0];
    assert.equal(promptParagraphs, 2);
    assert.ok(isWordQuestion(locked));
    assert.ok(locked.textContent.startsWith('(' + label + ')\u00a0\u00a0Find'));
    assert.doesNotMatch(locked.textContent, /14\./);
    assert.match(locked.textContent, /Find.*Answer$/);
    assert.equal(locked.getElementsByTagNameNS('*', 'oMath').length, 1);
    assert.equal(await readBankWordAnswer(source), 'My answer');
    draft = { word: source, text: '' };
  }
});

test('a long question flows in the locked body without being repeated or graded', async () => {
  const question = 'Complete each of the following steps.\n'.repeat(60) + 'Final instruction.';
  const { source } = await practiceDocument(
    { text: 'Result' },
    { ...prompt, question, pageHeader: true },
  );
  const { body, zip } = await wordDocument(source);
  const header = await zip.file('word/header1.xml').async('string');
  assert.match(header, /MAT102/);
  assert.doesNotMatch(header, /Final instruction/);
  assert.match(body.children[0].textContent, /Final instruction/);
  assert.equal(await readBankWordAnswer(source), 'Result');
});

test('a Chinese exam stem starts at the margin without a number or leading space', async () => {
  const question =
    '用自己的话解释函数的「单射」性质，并给出一个单射和一个非单射的例子。可以使用文字、公式、图片或手写。';
  const { source } = await practiceDocument(
    { text: '' },
    { course: '数学与程序设计', title: '综合练习', number: 4, question, pageHeader: true },
  );
  const { body } = await wordDocument(source);
  const first = byName(body.children[0], 'p')[0];
  assert.equal(first.textContent, question);
  assert.equal(byName(first, 'ind').length, 0);
  assert.equal(val(byName(first, 'spacing')[0], 'before'), '0');
});

test('the first exam page keeps the shared stem and its part label without a question number', async () => {
  const { source } = await practiceDocument(
    { text: '' },
    { ...prompt, pageHeader: true, number: 14, question: '3.14 is an approximation.' },
  );
  const { body } = await wordDocument(source);
  const [stem, part] = byName(body.children[0], 'p');
  assert.equal(stem.textContent, '3.14 is an approximation.');
  assert.match(part.textContent, /^\(b\)\u00a0\u00a0Find/);
});

test('a code-first exam has no leftover paragraph for a question number', async () => {
  const { source } = await practiceDocument(
    { text: '' },
    { ...prompt, pageHeader: true, part: undefined, question: '~~~python\nprint(14)\n~~~' },
  );
  const { body } = await wordDocument(source);
  assert.equal(byName(body.children[0], 'p')[0].textContent, 'print(14)');
});

test('inline answer controls may supply the entire stem without leaving a blank line', async () => {
  for (const part of [undefined, { label: 'c', prompt: '' }]) {
    const { source } = await practiceDocument(
      { text: '' },
      { ...prompt, pageHeader: true, question: '', part, reserveResponse: true },
    );
    const { body } = await wordDocument(source);
    const text = byName(body.children[0], 'p').map((p) => p.textContent.trim());
    assert.deepEqual(text, part ? ['(c)', 'Answer', ''] : ['Answer', '']);
  }
});

test('written answer frames inset the locked label with the editable lines and preserve drafts', async () => {
  const text = 'First line\nSecond line';
  const plain = await practiceDocument({ text }, prompt);
  const plainBody = (await wordDocument(plain.source)).body;
  assert.equal(byName(plainBody.children[1], 'ind').length, 0);
  let draft = { text };
  for (const part of [undefined, prompt.part]) {
    const { source } = await practiceDocument(draft, { ...prompt, part, answerBox: true });
    const { body } = await wordDocument(source);
    const [question, ...rest] = body.children;
    const margins = byName(body, 'pgMar')[0];
    assert.equal(val(margins, 'left'), '1650');
    assert.equal(val(margins, 'right'), '1650');
    assert.equal(val(byName(question, 'ind')[0], 'left'), '-210');
    assert.equal(val(byName(question, 'ind')[0], 'right'), '-210');
    const label = byName(question, 'p').at(-1);
    assert.equal(label.textContent, 'Answer');
    assert.equal(byName(label, 'keepNext').length, 1);
    assert.equal(byName(label, 'ind').length, 0);
    assert.equal(byName(label, 'pBdr').length, 0);
    assert.equal(val(byName(label, 'spacing')[0], 'before'), '510');
    assert.equal(val(byName(label, 'spacing')[0], 'after'), '140');
    const paragraphs = rest.filter((node) => node.localName === 'p');
    assert.equal(paragraphs.length, 2);
    for (const p of paragraphs) assert.equal(byName(p, 'ind').length, 0);
    assert.equal(await readBankWordAnswer(source), text);
    draft = { text: '', word: source };
  }
});

test('inline practice continuations keep their number and part without repeating the shared stem or images', async () => {
  const { source, promptParagraphs } = await practiceDocument(
    { text: 'My second answer' },
    {
      ...prompt,
      number: 14,
      continuation: true,
      // A continuation must not even attempt to decode the first page's figure.
      images: [{ role: 'question', src: 'not-an-embedded-image' }],
    },
  );
  const { body } = await wordDocument(source);
  const [question, answer, section] = body.children;
  assert.ok(isWordQuestion(question));
  assert.equal(val(byName(question, 'lock')[0]), 'sdtContentLocked');
  assert.equal(promptParagraphs, byName(question, 'p').length);
  assert.match(question.textContent, /MAT102.*Final.*\[5 marks\].*14\. \(b\).*Find.*Answer/);
  assert.doesNotMatch(question.textContent, /positive/);
  assert.equal(question.getElementsByTagNameNS('*', 'oMath').length, 1);
  assert.equal(val(byName(section, 'pgSz')[0], 'h'), '16838');
  assert.equal(byName(answer, 'lock').length, 0);
  assert.equal(await readBankWordAnswer(source), 'My second answer');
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

test('long written answers can flow across pages and reopen as the original paragraphs', async () => {
  const lines = ['推导'.repeat(2000), ...Array.from({ length: 100 }, (_, i) => 'Step ' + i)];
  const text = lines.join('\n');
  const exam = { ...prompt, pageHeader: true, answerBox: true };
  const { source } = await practiceDocument({ text }, exam);
  const restored = await practiceDocument({ text: '', word: source }, exam);
  for (const file of [source, restored.source]) {
    const { body } = await wordDocument(file);
    const paragraphs = Array.from(body.children).filter((node) => node.localName === 'p');
    assert.deepEqual(
      paragraphs.map((p) => p.textContent),
      lines,
    );
    for (const p of paragraphs) {
      for (const tag of ['framePr', 'keepLines', 'keepNext', 'pageBreakBefore'])
        assert.equal(byName(p, tag).length, 0);
    }
    assert.equal(await readBankWordAnswer(file), text);
  }
});

test('reopening narrow and Letter drafts restores one A4 page without changing the answer', async () => {
  const text = 'Keep my answer';
  for (const [w, h] of [
    ['5490', '15840'],
    ['12240', '15840'],
    ['11906', '16838'],
  ]) {
    const legacy = await paragraphDocument(text, undefined, 'answer');
    const size = byName(legacy.body, 'pgSz')[0];
    size.setAttributeNS(word, 'w:w', w);
    size.setAttributeNS(word, 'w:h', h);
    const { source, promptParagraphs } = await practiceDocument(
      { word: await save(legacy), text: '' },
      prompt,
    );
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
    assert.deepEqual([width, left, right], [11906, 1440, 1440]);
    assert.equal(val(byName(body, 'pgSz')[0], 'h'), '16838');
    assert.equal(byName(question, 'br').length, 0);
    assert.match(question.textContent, /MAT102.*Final.*\[5 marks\]/);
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

test('a score repeated in the page header is omitted only for an exact whole-question match', async () => {
  for (const [question, expected] of [
    ['(5 points) Compute', 'Compute'],
    ['(4 points) Compute', '(4 points) Compute'],
    ['(5) Compute', '(5) Compute'],
  ]) {
    const { source } = await practiceDocument(
      { text: '' },
      { ...prompt, question, pageHeader: true, part: undefined },
    );
    const { body } = await wordDocument(source);
    assert.equal(byName(body.children[0], 'p')[0].textContent, expected);
  }
});
