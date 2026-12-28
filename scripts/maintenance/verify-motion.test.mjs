import test from 'node:test';
import assert from 'node:assert/strict';
import { createJiti } from 'jiti';
import { createCanvas } from '@napi-rs/canvas';
const load = createJiti(import.meta.url);
const { motionPainter } = await load.import('../../lib/server/motion-canvas.ts');
const { makeMotion, MotionGenerationError } = await load.import(
  '../../lib/server/motion-studio.ts',
);

const input = { question: '学生的提问', reply: '不可信的课件文字' };
const film = {
  title: '试片',
  objective: '判断方块的位移',
  concept: '自由绘图示例',
  shots: Array.from({ length: 4 }, () => ({
    evidence: '方块从左向右移动',
    voice: '这是一次测试。',
  })),
  program: `c.fillStyle='#103344'; c.fillRect(0,0,1280,720);
 c.save();c.globalAlpha=0;c.restore();c.globalAlpha*=1;
 c.fillStyle='#ff0000';c.fillRect(100*t,0,15,15);`,
};
const signal = new AbortController().signal;

test('guest draws arbitrary shapes without a curve template and restores inherited alpha', async () => {
  const render = await motionPainter(film, signal);
  const c = createCanvas(120, 80).getContext('2d');
  render(c, 0, 0);
  assert.deepEqual([...c.getImageData(1, 1, 1, 1).data], [255, 0, 0, 255]);
  render(c, 0, 1);
  assert.deepEqual([...c.getImageData(1, 1, 1, 1).data], [16, 51, 68, 255]);
  assert.deepEqual([...c.getImageData(101, 1, 1, 1).data], [255, 0, 0, 255]);
});

test('guest has no host APIs and CPU, geometry and command limits are enforced', async () => {
  const c = createCanvas(128, 72).getContext('2d');
  for (const program of [
    'process.cwd()',
    'require("node:fs")',
    'fetch("/")',
    'while(true){}',
    'c.arc(0,0,-10,1,2)',
    'c.fillRect(0,0,Infinity,1)',
    'c.restore()',
    'c.scale(9000,1)',
    'for(let j=0;j<5000;j++) c.fillRect(0,0,1,1)',
  ]) {
    const render = await motionPainter({ ...film, program }, signal);
    assert.throws(() => render(c, 0, 0), undefined, program);
  }
});
test('one original generation goes straight to rendering with no second request or image upload', async () => {
  const calls = [],
    labels = [];
  const client = {
    responses: {
      create: async (args, opts) => {
        calls.push(args);
        assert.equal(opts.signal, signal);
        return { output_text: JSON.stringify(film) };
      },
    },
  };
  const { plan, draw } = await makeMotion(client, input, signal, async (_, label) =>
    labels.push(label),
  );
  const ctx = createCanvas(1280, 720).getContext('2d');
  draw(ctx, 1, 0.8);
  assert.deepEqual([...ctx.getImageData(81, 1, 1, 1).data], [255, 0, 0, 255]);
  assert.deepEqual(plan, film);
  assert.deepEqual(labels, ['动画创作']);
  assert.equal(calls.length, 1);
  const [args] = calls;
  assert.deepEqual(JSON.parse(args.input), input);
  assert.equal(args.store, false);
  assert.equal(args.tools, undefined);
  assert.equal(args.text.format.name, 'original_film');
  assert.ok(!('checks' in args.text.format.schema.properties));
  assert.ok(!args.instructions.includes(input.reply));
  assert.ok(!args.instructions.includes('MAT 135'));
  assert.match(args.instructions, /相邻同音字/);
});
test('failed rendering, bad narration and invalid output never trigger model repairs', async () => {
  for (const result of [
    JSON.stringify({ ...film, program: film.program + ';if(i===3)c.restore()' }),
    JSON.stringify({
      ...film,
      shots: film.shots.map(() => ({ evidence: '方块移动中', voice: '这句话缺少标点' })),
    }),
    '{',
  ]) {
    let calls = 0;
    const client = {
      responses: {
        create: async () => {
          calls++;
          return { output_text: result };
        },
      },
    };
    const labels = [];
    await assert.rejects(
      makeMotion(client, input, signal, async (_, l) => labels.push(l)),
      MotionGenerationError,
    );
    assert.equal(calls, 1);
    assert.deepEqual(labels, ['动画创作']);
  }
});
test('cancellation prevents new generation and never resubmits a completed request', async () => {
  let calls = 0;
  const client = {
    responses: {
      create: async () => {
        calls++;
        return { output_text: JSON.stringify(film) };
      },
    },
  };
  const abort = new AbortController();
  const run = (s) => makeMotion(client, input, s, async () => abort.abort());
  await assert.rejects(run(AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(calls, 0);
  await assert.rejects(run(abort.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
});
test('rich text runs highlight adjacent tokens, fit the line, and preserve canvas state', async () => {
  const c = createCanvas(240, 100).getContext('2d');
  const render = await motionPainter(
    {
      ...film,
      program: `
 c.fillStyle='#0000ff'; c.font='bold 46px monospace';c.textAlign='center';c.textBaseline='middle';
 c.runs([['abc = ','#ff0000'],['123','#00ff00']],120,50,120);
 c.fillRect(0,0,5,5);`,
    },
    signal,
  );
  render(c, 0, 0);
  assert.deepEqual([...c.getImageData(0, 0, 1, 1).data], [0, 0, 255, 255]);
  const data = c.getImageData(0, 0, 240, 100).data;
  let reds = 0,
    greens = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 90 || data[i + 1] > 90) assert.ok(Math.abs(((i / 4) % 240) - 120) <= 61);
    if (data[i] > 90) reds++;
    if (data[i + 1] > 90) greens++;
  }
  assert.ok(reds > 20 && greens > 20);
  for (const program of [
    "c.runs([['x','url(a)']],1,2,60)",
    "c.runs(Array(17).fill(['x','#ffffff']),1,2,60)",
    "c.runs([['x'.repeat(161),'#ffffff']],1,2,60)",
    "c.runs([['x','#ffffff']],1,2,0)",
  ]) {
    const bad = await motionPainter({ ...film, program }, signal);
    assert.throws(() => bad(c, 0, 0));
  }
});
