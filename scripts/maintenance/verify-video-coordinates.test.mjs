import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const { directVideo, validateVideoPlan } = await createJiti(import.meta.url).import(
  '../../lib/server/chat-video-plan.ts',
);

function lesson() {
  const dots = [0, 1].map((track) => ({ track, fromX: 1, toX: 2, label: '', color: 'jade' }));
  const tracks = [
    [
      { x: -1, y: -1 },
      { x: 3, y: 7 },
    ],
    [
      { x: 0, y: 1 },
      { x: 2, y: 1 },
    ],
  ].map((points, i) => ({ label: '参考线', color: i ? 'blue' : 'jade', points, smooth: false }));
  const shots = Array.from({ length: 6 }, () => ({
    heading: '比较高度',
    voice: '再向右走一个单位。',
    equation: 'y=2x+1',
    visible: 2,
    connect: true,
    dots: structuredClone(dots),
  }));
  return {
    title: '比较高度',
    xLabel: 'x',
    yLabel: 'y',
    left: -1,
    right: 3,
    bottom: -1,
    top: 7,
    tracks,
    shots,
  };
}

test('different length tracks keep a vertical segment aligned for the whole movement', () => {
  const plan = validateVideoPlan(lesson());
  const dots = plan.shots[0].dots;
  assert.deepEqual(
    dots.map((d) => [d.from, d.to]),
    [
      [0.5, 0.75],
      [0.5, 1],
    ],
  );
  for (const t of [0, 0.125, 0.5, 0.75, 1]) {
    const x = dots.map((d) => {
      const [{ x: a }, { x: b }] = plan.tracks[d.track].points;
      return a + (b - a) * (d.from + (d.to - d.from) * t);
    });
    assert.deepEqual(x, [1 + t, 1 + t]);
  }
  assert.deepEqual(validateVideoPlan(plan), plan);
});

test('invalid, hidden, mixed and off-track markers are rejected before narration', () => {
  for (const change of [
    { fromX: -1 },
    { toX: 2.001 },
    { track: 2 },
    { from: 0, to: 1 },
    { toX: NaN },
  ]) {
    const plan = lesson();
    Object.assign(plan.shots[1].dots[1], change);
    assert.throws(() => validateVideoPlan(plan));
  }
  const plan = lesson();
  plan.shots[1].visible = 1;
  assert.throws(() => validateVideoPlan(plan));
});

test('the storyboard requests physical coordinates rather than per-track fractions', async () => {
  let sent;
  await directVideo(
    {
      responses: {
        create: (args) => {
          sent = args;
        },
      },
    },
    { question: '举例', reply: '对比两条线' },
    new AbortController().signal,
  );
  const dot = sent.text.format.schema.properties.shots.items.properties.dots.items;
  assert.ok(dot.required.includes('fromX') && dot.required.includes('toX'));
  assert.equal(dot.properties.from, undefined);
  assert.equal(dot.additionalProperties, false);
  assert.match(sent.instructions, /实际起止横坐标/);
  assert.match(sent.instructions, /单步变化和累计变化分开/);
  assert.match(sent.instructions, /交点的坐标/);
});
