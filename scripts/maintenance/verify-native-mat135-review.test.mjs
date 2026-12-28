import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import JSZip from 'jszip';
import katex from 'katex';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { prepareMat135Review, mat135ReviewSlides, mat135SolutionSlides } = load(
  '../../apps/native/src/components/handout/mat135-review.ts',
);
const { styledPromptRuns } = load(
  '../../apps/native/src/components/chat-rich/word-prompt-blocks.ts',
);
const { handoutProblems, lessonExercises } = load('../../apps/native/src/data/handout-exam.ts');
const { matchesScan } = load('../../apps/native/src/data/handout-prompt-map.ts');

test('MAT135 review equations are renderable after the same tokenization used on paper', () => {
  for (const slide of [
    ...Object.values(mat135ReviewSlides),
    ...Object.values(mat135SolutionSlides),
  ]) {
    const sections = (slide.text ?? slide.note ?? '').split('@@figure@@');
    if (sections.length > 1) assert.equal(slide.crops.length, sections.length - 1);
    for (const section of sections)
      for (const token of styledPromptRuns(section.trim())) {
        if (token.type === 'math') katex.renderToString(token.value, { throwOnError: true });
        else assert.doesNotMatch(token.value, /\$|\\(?:frac|begin|end)\b/);
      }
  }
});

const folder = new URL('../../apps/native/.local-handouts/', import.meta.url);
const local = { skip: !existsSync(new URL('catalog.json', folder)) };
async function lecture(id) {
  const zip = await JSZip.loadAsync(await readFile(new URL('MAT135-' + id + '.docx', folder)));
  const read = async (file) =>
    new DOMParser().parseFromString(await zip.file(file).async('string'), 'application/xml');
  const map = JSON.parse((await read('customXml/speedup.xml')).documentElement.textContent);
  const rels = (await read('word/_rels/document.xml.rels')).documentElement.children;
  const paths = new Map([...rels].map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const body = (await read('word/document.xml')).getElementsByTagNameNS('*', 'body')[0];
  const nodes = [...body.children].filter((e) => ['p', 'tbl'].includes(e.localName));
  const rows = await Promise.all(
    nodes.map(async (node, i) => {
      const ref = node.getElementsByTagNameNS('*', 'blip')[0]?.getAttribute('r:embed');
      const image = ref && (await zip.file('word/' + paths.get(ref)).async('base64'));
      return {
        id: map.anchors[i],
        text: node.textContent.trim(),
        pictures: image ? ['data:image/png;base64,' + image] : [],
        picture: !!image,
        table: node.localName === 'tbl',
        style: '',
        list: false,
      };
    }),
  );
  return { rows, exercises: lessonExercises(rows, [], 'MAT135', map.exercises) };
}

test(
  'installed MAT135 review crops are bound to the original paragraph, source and diagram bounds',
  local,
  async () => {
    const pending = new Set([
      ...Object.keys(mat135ReviewSlides),
      ...Object.keys(mat135SolutionSlides),
    ]);
    for (const lesson of ['m-01', 'm-02', 'm-03', 'm-04', 'm-06', 'm-07', 'sg-08', 'sg-10']) {
      const { rows, exercises } = await lecture(lesson);
      for (const [i, { id, pictures }] of rows.entries()) {
        if (!pending.delete(id)) continue;
        const slide = mat135ReviewSlides[id] ?? mat135SolutionSlides[id];
        assert.ok(await matchesScan(pictures[0], slide.hash), id);
        if (slide.previous) assert.equal(rows[i - 1].id, slide.previous);
        else
          assert.equal(
            rows[exercises.find((ex) => ex.answer?.[1] === i + 1).start].id,
            slide.exercise,
          );
        const png = Buffer.from(pictures[0].split(',')[1], 'base64');
        for (const [x, y, w, h] of slide.crops ?? (slide.rect ? [slide.rect] : [])) {
          assert.ok(
            x >= 0 &&
              y >= 0 &&
              w > 0 &&
              h > 0 &&
              x + w <= png.readUInt32BE(16) &&
              y + h <= png.readUInt32BE(20),
            id,
          );
        }
      }
    }
    assert.deepEqual([...pending], []);
  },
);

test(
  'UTSG 09 puts the two worked examples with their own solutions and never moves a replacement image',
  local,
  async () => {
    const { rows, exercises } = await lecture('sg-09');
    const get = () => handoutProblems(rows, exercises, 'MAT135').problems;
    const before = get();
    const edited = structuredClone(rows);
    for (const i of [3, 9])
      edited[exercises[i].answer[1] - 1].pictures = ['data:image/png;base64,AQ=='];
    const originalExercises = structuredClone(exercises);
    await prepareMat135Review(exercises, edited, []);
    assert.deepEqual(exercises, originalExercises);
    await prepareMat135Review(exercises, rows, []);
    const after = get();
    assert.deepEqual(
      after.map((p) => p.id),
      before.map((p) => p.id),
    );
    for (const i of [3, 9]) {
      const images = (p) =>
        p.publicContent.assets.images.filter((im) => im.role === 'explanation').map((im) => im.src);
      assert.equal(images(before[i]).length, 1);
      assert.deepEqual(images(after[i - 1]), images(before[i]));
      assert.deepEqual(images(after[i]), []);
      assert.match(after[i - 1].grading.referenceAnswer, /原讲义：/);
      assert.doesNotMatch(after[i].grading.referenceAnswer, /原讲义：/);
    }
  },
);
