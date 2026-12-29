import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { createJiti } from 'jiti';

const load = createJiti(import.meta.url);
const { wordDocument } = load('../../apps/native/src/ai/workspace-word.ts');
const { exportLesson, finishPaper } = load('../../apps/native/src/data/teaching-paper.ts');
const { publicBook, bookSchema } = load('../../lib/teaching-activity.ts');
const { choiceRanges, paragraphKey } = load('../../apps/native/src/data/choice-rows.ts');

GlobalFonts.registerFromPath(
  fileURLToPath(new URL('../../apps/native/src/assets/fonts/NotoSansSC-Bold.ttf', import.meta.url)),
  'Microsoft YaHei',
);
Object.assign(globalThis, {
  DOMParser,
  XMLSerializer,
  document: {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return createCanvas(1, 1);
    },
  },
});
Element.prototype.replaceChildren = function (...nodes) {
  while (this.firstChild) this.removeChild(this.firstChild);
  this.append(...nodes);
};
Document.prototype.querySelector = function (name) {
  return this.getElementsByTagName(name)[0] ?? null;
};
Element.prototype.append = function (...nodes) {
  for (const node of nodes) this.appendChild(node);
};
Element.prototype.prepend = function (node) {
  this.insertBefore(node, this.firstChild);
};
Element.prototype.replaceWith = function (node) {
  this.parentNode.replaceChild(node, this);
};

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const w14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const all = (node, name) => Array.from(node.getElementsByTagNameNS(w, name));
const descriptions = (body) =>
  Array.from(
    body.getElementsByTagNameNS(
      'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
      'docPr',
    ),
    (n) => n.getAttribute('descr'),
  );
const memory = {
  kind: 'memory',
  stem: 'A0000001',
  after: 'A0000003',
  starterCode: 'a = [3]\nif 1 < 2:\n    a.append("x&y")',
  memoryDiagram: {
    variables: [{ name: 'a', reference: { blankId: '3' } }],
    objects: [
      { id: { blankId: '1' }, pythonType: { blankId: '2' }, value: ['id2', { blankId: '4' }] },
      { id: 'id2', pythonType: 'int', value: '3' },
      { id: 'id3', pythonType: 'str', value: '"x&y"' },
    ],
    listCount: { blankId: '5' },
  },
  points: 5,
  fields: [
    { id: '5', points: 1, answer: '1' },
    { id: '1', points: 1, answer: 'id404', aliases: ['private-alias'] },
    { id: '2', points: 1, answer: 'list' },
    { id: '3', points: 1, answer: 'id404' },
    { id: '4', points: 1, answer: 'id3' },
  ],
};
const second = {
  kind: 'memory',
  stem: 'A0000008',
  after: 'A0000009',
  memoryDiagram: {
    variables: [],
    objects: [
      { id: 'id6', pythonType: 'list', value: [] },
      { id: 'id7', pythonType: 'str', value: { blankId: '9' } },
    ],
  },
  fields: [{ id: '9', points: 1, answer: 'private-scalar' }],
  points: 1,
};
const choice = {
  stem: 'A0000004',
  options: ['A0000005', 'A0000006'],
  after: 'A0000007',
  multiple: false,
  points: 1,
  answers: ['A0000005'],
};
const book = bookSchema.parse({
  version: 1,
  items: [],
  fills: [second, memory],
  choices: [choice],
});

async function source() {
  const paper = await wordDocument();
  const { element: el, body } = paper;
  const labels = [
    '执行下列程序后，补全内存模型。',
    '请用对象 ID 填写引用。',
    '',
    '选择题',
    '选项一',
    '选项二',
    '',
    '补全第二张图。',
    '',
  ];
  for (const [index, label] of labels.entries()) {
    const p = el('p');
    p.setAttributeNS(w14, 'w14:paraId', 'A000000' + (index + 1));
    if (!label) {
      const pr = el('pPr');
      pr.append(el('spacing', { before: '9600', after: '120' }));
      p.append(pr);
    } else {
      const r = el('r'),
        t = el('t');
      t.textContent = label;
      r.append(t);
      p.append(r);
    }
    body.append(p);
  }
  body.append(el('sectPr'));
  return finishPaper(paper, new File([], 'memory.docx'));
}

test('practice DOCX prints the public diagram at each anchor and never includes grading keys', async () => {
  const file = await source();
  const result = await exportLesson({ file, book }, 'practice');
  const { body, zip } = await wordDocument(result);
  for (const part of zip.file(/.*/))
    assert.doesNotMatch(await part.async('string'), /id404|private-alias|private-scalar/);
  const student = await wordDocument(
    await exportLesson({ file, book: publicBook(book) }, 'practice'),
  );
  assert.equal(body.toString(), student.body.toString());
  const controls = all(body, 'sdt');
  assert.equal(controls.length, 6);
  assert.equal(new Set(all(body, 'id').map((el) => el.getAttributeNS(w, 'val'))).size, 6);
  assert.equal(all(body, 'text').length, 5);
  assert.equal(all(body, 'dropDownList').length, 1);
  assert.ok(all(body, 'listItem').some((item) => item.getAttributeNS(w, 'value') === 'list'));
  for (const field of controls) {
    assert.ok(all(field, 'alias')[0].getAttributeNS(w, 'val'));
    assert.equal(all(field, 'sdtContent')[0].textContent, '________');
  }
  const nodes = [...body.children];
  const ranges = choiceRanges(nodes, [...book.choices, ...book.fills]);
  assert.deepEqual(
    ranges.map(({ q }) => q.stem),
    [memory.stem, choice.stem, second.stem],
  );
  const [first, middle, last] = ranges.map(({ start, end }) => nodes.slice(start, end));
  assert.deepEqual(
    first.slice(2, 5).map((p) => p.textContent),
    memory.starterCode.split('\n'),
  );
  assert.equal(all(body, 'tbl').length, 0);
  assert.equal(all(body, 'drawing').length, 2);
  assert.equal(first.filter((n) => all(n, 'drawing').length).length, 1);
  assert.equal(last.filter((n) => all(n, 'drawing').length).length, 1);
  const images = zip.file(/^word\/media\/diagram\d+\.png$/);
  assert.equal(images.length, 2);
  for (const part of images) {
    const data = await part.async('nodebuffer');
    assert.equal(data.readUInt32BE(), 0x89504e47);
    assert.equal(data.readUInt32BE(16), 1440);
    // Redacting answers must also leave the image pixels unchanged.
    assert.deepEqual(data, await student.zip.file(part.name).async('nodebuffer'));
  }
  const [firstGraph, lastGraph] = descriptions(body);
  assert.doesNotMatch(body.toString(), /\u2192/);
  assert.match(firstGraph, /^Call Stack\s+__main__\s+a = \?1\s+Objects/);
  assert.match(firstGraph, /\?2 \(\?3\) \[id2, \?4\]/);
  assert.match(firstGraph, /id3 \(str\) "x&y"/);
  assert.match(body.textContent, /不同列表的数量\s+________/);
  assert.match(lastGraph, /id6 \(list\) \[\]/);
  assert.match(lastGraph, /^Call Stack\s+__main__\s+Objects/);
  assert.match(lastGraph, /id7 \(str\) \?1/);
  assert.deepEqual(
    middle.map((p) => p.textContent),
    ['选择题', '选项一', '选项二'],
  );
  for (const q of [memory, choice, second]) {
    const spacing = all(
      nodes.find((p) => paragraphKey(p) === q.after),
      'spacing',
    )[0];
    assert.equal(spacing.getAttributeNS(w, 'before'), q === choice ? '9600' : '0');
    assert.equal(spacing.getAttributeNS(w, 'after'), '120');
  }
});

test('Word renders separate frames newest first, even for shadowed names and empty calls', async () => {
  const file = await source();
  const q = {
    ...memory,
    memoryDiagram: {
      ...memory.memoryDiagram,
      frames: ['__main__', 'wrapper', 'append_item'],
      variables: [
        { name: 'xs', reference: 'id2' },
        { name: 'xs', frame: 2, reference: { blankId: '3' } },
      ],
    },
  };
  const scoped = bookSchema.parse({ ...book, fills: [q] });
  const practice = await wordDocument(await exportLesson({ file, book: scoped }, 'practice'));
  const teacher = await wordDocument(await exportLesson({ file, book: scoped }, 'teacher'));
  const [prompt] = descriptions(practice.body);
  assert.match(
    prompt,
    /^Call Stack\s+append_item\s+xs = \?1\s+wrapper\s+__main__\s+xs = id2\s+Objects/,
  );
  assert.doesNotMatch(prompt, /id404/);
  assert.match(
    descriptions(teacher.body)[0],
    /append_item\s+xs = id404\s+wrapper\s+__main__\s+xs = id2/,
  );
  // All three frames keep their outlines, including the empty middle call.
  const [part] = practice.zip.file(/^word\/media\/diagram\d+\.png$/);
  const image = await loadImage(await part.async('nodebuffer'));
  const ctx = createCanvas(image.width, image.height).getContext('2d');
  ctx.drawImage(image, 0, 0);
  for (const y of [58, 178, 298]) {
    for (const offset of [0, 36, 98])
      assert.ok(ctx.getImageData(52, 2 * (y + offset), 1, 1).data[0] < 100);
  }
});

test('only the teacher export solves cells by blank ID. Reading keeps the original live anchors', async () => {
  const file = await source();
  const teacher = await wordDocument(await exportLesson({ file, book }, 'teacher'));
  const [first, last] = descriptions(teacher.body);
  assert.equal(all(teacher.body, 'sdt').length, 0);
  assert.match(first, /a = id404/);
  assert.match(first, /id404 \(list\) \[id2, id3\]/);
  assert.match(teacher.body.textContent, /不同列表的数量\s+1/);
  assert.match(last, /private-scalar/);
  assert.doesNotMatch(teacher.body.toString(), /private-alias|________|\u2192/);
  for (const copy of [file, await exportLesson({ file, book }, 'reading')]) {
    const { body } = await wordDocument(copy);
    assert.equal(all(body, 'tbl').length, 0);
    assert.equal(all(body, 'spacing')[0].getAttributeNS(w, 'before'), '9600');
  }
  const broken = { ...book, fills: [{ ...memory, after: 'DEADBEEF' }] };
  await assert.rejects(exportLesson({ file, book: broken }, 'practice'), /位置已变化/);
});

test('list indexes sit above contiguous squares, scalar borders are doubled and gutters stay white', async () => {
  const { memoryPictures } = load('../../apps/native/src/data/word-memory-graph.ts');
  const diagram = {
    frames: ['__main__', 'append_item'],
    variables: [
      { name: 'a', reference: 'id1' },
      { name: 'b', reference: { blankId: '1' } },
      { name: 'item', frame: 1, reference: 'id4' },
    ],
    objects: [
      { id: 'id1', pythonType: 'list', value: ['id2', { blankId: '2' }, 'id4'] },
      ...[2, 5, 7].map((n, i) => ({ id: 'id' + (i + 2), pythonType: 'int', value: String(n) })),
    ],
  };
  for (const answers of [
    { 1: '?1', 2: '?2' },
    { 1: 'id1', 2: 'id3' },
  ]) {
    const [graph] = await memoryPictures(
      diagram,
      (cell) => (typeof cell === 'string' ? cell : answers[cell.blankId]),
      450,
    );
    const image = await loadImage(Buffer.from(graph.picture.bytes));
    const ctx = createCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const edge = (x, y) => ctx.getImageData(2 * x, 2 * y, 1, 1).data[0] < 100;
    // Boundaries at precisely one square's width, with labels above each column.
    for (let i = 0; i < 3; i++) {
      const x = 396 + 56 * i;
      for (const y of [122, 178]) assert.ok(edge(x + 15, y));
      for (const side of [x, x + 56]) assert.ok(edge(side, 138));
      const number = ctx.getImageData(2 * (x + 19), 2 * 100, 36, 34).data;
      assert.ok(number.some((c) => c < 100));
    }
    for (const x of [261, 265, 413, 417, 565, 569]) assert.ok(edge(x, 278));
    assert.ok(edge(120, 118) && edge(208, 118));
    for (const x of [232, 244, 254]) {
      assert.ok(ctx.getImageData(2 * x, 0, 1, image.height).data.every((c) => c === 255));
    }
  }
  const [long] = await memoryPictures(
    { ...diagram, objects: [{ id: 'id1', pythonType: 'list', value: Array(24).fill('id1') }] },
    (cell) => (typeof cell === 'string' ? cell : '?1'),
    450,
  );
  assert.ok(long.description.includes('[' + Array(24).fill('id1').join(', ') + ']'));
});
