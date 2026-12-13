import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { selectionFrames, selectionCode } = await jiti.import(
  '../../apps/native/src/components/chat-rich/selection-sort.ts',
);
const { splitSegments, citedEvidence } = await jiti.import(
  '../../apps/native/src/components/chat-rich/chat-segments.ts',
);
const { searchTerms } = await jiti.import('../../apps/native/src/ai/context.ts');
const { nativeChatRequestSchema } = await jiti.import('../../features/native-ai/server/schema.ts');
const { buildNativeChatSystemPrompt } = await jiti.import(
  '../../features/native-ai/server/prompt.ts',
);

const array = (frame) => frame.items.map((item) => item.value);

test('one tap per comparison or placement, matching the Python operations', () => {
  const values = [5, 3, 8, 1, 4];
  const frames = selectionFrames({ values, order: 'min' });
  assert.equal(frames.length, 15);
  assert.deepEqual(
    frames.slice(0, 6).map((frame) => frame.line),
    [3, 6, 5, 6, 5, 8],
  );
  assert.deepEqual(
    frames.slice(0, 5).map((frame) => frame.candidate),
    [0, 1, 1, 3, 3],
  );
  for (const frame of frames.slice(0, 5)) assert.deepEqual(array(frame), values);
  assert.deepEqual(array(frames[5]), [1, 3, 8, 5, 4]);
  assert.equal(frames[5].swaps, 1);
  assert.equal(frames[9].line, 7);
  assert.equal(frames[9].swaps, 1);
  assert.equal(frames.at(-1).swaps, 2);
  assert.equal(frames.at(-1).comparisons, 10);
  assert.equal(selectionFrames({ values: [5, 3, 8, 1, 2], order: 'min' }).at(-1).swaps, 3);
});

test('both selection directions preserve ties, IDs and all fixed positions', () => {
  for (const order of ['min', 'max']) {
    const code = selectionCode(order);
    assert.match(code, order === 'min' ? /a\[j\] < a\[min_index\]/ : /a\[j\] > a\[max_index\]/);
    for (const values of [
      [0, 0],
      [1, 2, 3],
      [3, 2, 1],
      [4, -2, 4, 7, 0, -2],
      [-999, 999, 0, 2, 3, 4, 5, 6],
    ]) {
      const sorted = [...values].sort((a, b) => a - b);
      const frames = selectionFrames({ values, order });
      const result = frames.at(-1);
      assert.deepEqual(array(result), sorted);
      assert.equal(result.comparisons, (values.length * (values.length - 1)) / 2);
      if (values.every((value, i) => value === sorted[i])) assert.equal(result.swaps, 0);
      assert.deepEqual(array(frames[0]), values);
      for (const frame of frames) {
        assert.equal(frame.items.length, new Set(frame.items.map((item) => item.id)).size);
        frame.items.forEach(({ id, value }) => assert.equal(value, values[id]));
        if (frame.phase !== 'place') continue;
        const fixed = (items) =>
          order === 'min' ? items.slice(0, frame.pass) : items.slice(-frame.pass);
        assert.deepEqual(fixed(array(frame)), fixed(sorted));
      }
    }
  }
});

test('streamed blocks accept only small integer arrays, leave other fences untouched', () => {
  const block = (value, tag = 'selection-sort') => '```' + tag + '\n' + value;
  const sample = block('[0,-1,2,2]');
  assert.deepEqual(splitSegments(sample), splitSegments(sample + '\n```'));
  assert.deepEqual(splitSegments(sample)[0].example, { order: 'min', values: [0, -1, 2, 2] });
  assert.equal(splitSegments(block('[7,4]', 'selection-sort-max'))[0].example.order, 'max');
  for (const value of [
    '[]',
    '[1]',
    '[1,2',
    '[01,2]',
    '[1.5,4]',
    '[1,9999]',
    '[1,2,3,4,5,6,7,8,9]',
    '[1,2]\n<script>',
    '[1,alert(1)]',
    '["4",2]',
  ]) {
    const [segment] = splitSegments(block(value));
    assert.equal(segment.kind, 'code');
    assert.equal(segment.code, value);
  }
  assert.equal(splitSegments(block('[1,3]', 'python'))[0].kind, 'code');
  assert.equal(splitSegments('````python\n' + sample + '\n```\n````')[0].kind, 'code');
});

test('upgrade a legacy trace only after matching each full pass, keeping original notes', () => {
  const trace =
    '```trace Selection Sort 排序过程\n[ | 5, 3, 8, 1, 2] | 初始\n[1 | 3, 8, 5, 2] | 第一轮\n[1, 2 | 8, 5, 3] | 第二轮\n[1, 2, 3 | 5, 8] | 第三轮\n[1, 2, 3, 5 | 8] | 第四轮\n[1, 2, 3, 5, 8] | 完成\n```';
  const [segment] = splitSegments(trace);
  assert.deepEqual(segment.example.values, [5, 3, 8, 1, 2]);
  assert.match(segment.lines[1], /第一轮/);
  for (const incompatible of [
    trace.replace('8, 5, 3', '5, 8, 3'),
    trace.replace('Selection Sort', 'Bubble Sort'),
    trace.slice(0, -3),
  ]) {
    assert.equal(splitSegments(incompatible)[0].example, null);
  }
});

test('only cited notes and memories appear in sources, numbering stays independent', () => {
  const evidence = ['memory', 'notebook', 'memory', 'notebook', 'problem_bank'].map(
    (sourceType, i) => ({ sourceType, sourceId: String(i) }),
  );
  const text = '见 [^2] 和 [^m1]。\n```python\n# [^1] [^m2]\n```';
  assert.deepEqual(citedEvidence(text, evidence), [evidence[0], evidence[3], evidence[4]]);
});

test('course and general chats opt in, hints, old clients and unrelated topics keep their own guidance', () => {
  const payload = {
    requestId: 'fixture',
    surface: 'desktop',
    scope: 'course',
    supportsSelectionSort: true,
    course: { name: 'UTSG CSC108' },
    messages: [{ role: 'user', text: '能给我讲一下 selcetion sort 吗' }],
    context: { notes: [], memories: [], calendar: [], attempts: [], problems: [] },
  };
  const prompt = (changes) =>
    buildNativeChatSystemPrompt(nativeChatRequestSchema.parse({ ...payload, ...changes }));
  for (const topic of ['selcetion sort', 'selection_sort', 'Selection Sort', '选择排序']) {
    assert.ok(searchTerms(topic).includes('选择排序'));
    assert.ok(searchTerms(topic).includes('selection sort'));
    assert.match(prompt({ messages: [{ role: 'user', text: topic }] }), /```selection-sort/);
  }
  assert.match(prompt({ scope: 'general' }), /```selection-sort/);
  for (const changes of [
    { supportsSelectionSort: undefined },
    { course: { name: 'CPSC 110' } },
    { messages: [{ role: 'user', text: '讲一下二分查找' }] },
    {
      context: {
        ...payload.context,
        problemCoach: { move: 'hint', problem: '选择排序', problemId: 'p', title: 'Q1' },
      },
    },
  ]) {
    assert.doesNotMatch(prompt(changes), /```selection-sort/);
  }
});
