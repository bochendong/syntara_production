import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { createCanvas } from '@napi-rs/canvas';
import ts from 'typescript';
import { auditLecture } from '../course-ai-eval/lecture-audit.mjs';
import { replayLecture } from '../course-ai-eval/lecture-replay.mjs';

const root = new URL('../../', import.meta.url);
const load = createJiti(import.meta.url, { alias: { '@': fileURLToPath(root) } });
const parts = {};
for (const name of [
  'chat-video-model',
  'chat-video-plan',
  'chat-video-preview',
  'chat-video-render',
  'chat-video-usage',
  'chat-video-voice',
  'motion-canvas',
  'motion-studio',
  'video-math',
])
  parts['./' + name] = await load.import('../../lib/server/' + name + '.ts');
const { interpolate, encodeFilm, drawScene, trimNarrationTail } = parts['./chat-video-render'];
const { visibleVideoReply } = parts['./chat-video-plan'];
const { videoUsage } = parts['./chat-video-usage'];
const signal = new AbortController().signal;
const curve = {
  label: '曲线',
  color: 'blue',
  smooth: true,
  points: [
    { x: -1, y: 1 },
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ],
};
const shot = {
  heading: '看最低点',
  equation: '$f(x)=x^2$',
  voice: '看横坐标为零的点。',
  visible: 1,
  connect: false,
  dots: [{ track: 0, from: 0, to: 1, label: '', color: 'amber' }],
};
const graph = {
  title: '最低点',
  left: -1,
  right: 1,
  bottom: -1,
  top: 2,
  xLabel: '',
  yLabel: '',
  tracks: [curve],
  shots: Array(6).fill(shot),
};
const usage = {
  input_tokens: 1000,
  input_tokens_details: { cached_tokens: 100 },
  output_tokens: 500,
};

test('graph positions agree with quadratic examples and stay in range with uneven knots', () => {
  for (let n = -50; n <= 50; n++) {
    const x = n / 50;
    assert.ok(Math.abs(interpolate(curve, x) - x * x) < 1e-10);
  }
  const uneven = {
    ...curve,
    points: [
      { x: 0, y: 0 },
      { x: 0.01, y: 2 },
      { x: 10, y: 3 },
      { x: 14, y: 3 },
    ],
  };
  for (let n = 0; n < 100; n++) {
    const y = interpolate(uneven, 0.01 + (9.99 * n) / 100);
    assert.ok(y >= 2 && y <= 3);
    assert.ok(Math.abs(interpolate(uneven, 10 + (4 * n) / 100) - 3) < 1e-10);
  }
});

test('quick equations distinguish strict and negated boundary tests in the actual frame', () => {
  const c = createCanvas(1280, 720).getContext('2d');
  const render = (relation) => {
    const equation = '$0 ' + relation + ' 0$';
    drawScene(c, { ...graph, shots: [{ ...shot, equation }] }, 0, 0.5);
    return c.getImageData(66, 375, 255, 115).data;
  };
  assert.deepEqual(render('\\lt'), render('<'));
  assert.notDeepEqual(render('\\not<'), render('<'));
  assert.notDeepEqual(render('\\ngeq'), render('\\geq'));
  assert.throws(() => render('\\not\\input{b}'));
});

test('a final quick shot keeps the slope and intercept labels under the correct coefficients', () => {
  const { validateVideoPlan } = parts['./chat-video-plan'];
  const { previewVideo } = parts['./chat-video-preview'];
  const { graphPainter } = parts['./chat-video-render'];
  const step = {
    ...shot,
    voice: '向右一步，上升两格。',
    heading: '斜率与截距',
    equation: '$y=2x+1$',
  };
  const equation = '$y=\\underbrace{2}_{\\text{斜率}}x+\\underbrace{1}_{\\text{纵截距}}$';
  const plan = validateVideoPlan({
    ...graph,
    left: 0,
    right: 2,
    top: 6,
    tracks: [
      {
        ...curve,
        smooth: false,
        points: [
          { x: 0, y: 1 },
          { x: 2, y: 5 },
        ],
      },
    ],
    shots: [...Array(7).fill(step), { ...step, equation }],
  });
  const draw = graphPainter(plan);
  assert.ok(previewVideo(plan.shots.length, draw, signal));
  const ctx = createCanvas(1280, 720).getContext('2d');
  const labels = [];
  const ticks = [];
  const text = ctx.fillText.bind(ctx);
  ctx.fillText = (value, x, y, w) => {
    if (ctx.textAlign === 'right' && /^-?\d+$/.test(value)) ticks.push(value);
    if (value === '斜率' || value === '纵截距') {
      const { a, d, e, f } = ctx.getTransform();
      assert.ok(a > 0 && d > 0 && f > 430 && f < 490);
      labels.push({ value, left: e, right: e + a * w });
    }
    return text(value, x, y, w);
  };
  draw(ctx, 7, 0.75);
  assert.deepEqual(ticks, ['-1', '0', '1', '2', '3', '4', '5', '6']);
  assert.deepEqual(
    labels.map((l) => l.value),
    ['斜率', '纵截距'],
  );
  assert.ok(labels[0].left > 66 && labels[0].right < labels[1].left && labels[1].right < 530);
});

test('bounded math labels, long bars and boxes paint without opening unsupported commands', () => {
  const draw = parts['./video-math'].videoMath();
  const ctx = createCanvas(800, 400).getContext('2d');
  const paint = (eq) => draw(ctx, eq, 400, 200, 52, '#ffffff', 'center', 700, 200);
  for (const eq of [
    '\\overbrace{a+b+c+d+e+f}^{\\text{总量}}',
    '\\underbrace{3-1}_{\\text{高度差}}=2',
    '\\boxed{\\text{结论}}',
    '\\underline{B}',
    '\\overline{AB}',
    '\\text{左 2 个}',
  ]) {
    ctx.reset();
    paint(eq);
    assert.ok(
      ctx.getImageData(50, 100, 700, 200).data.some((x) => x),
      eq,
    );
  }
  for (const eq of [
    '\\text{' + '汉'.repeat(17) + '}',
    'x+\\text{中\u202e}',
    '\\boxed{\\href{file}{x}}',
    '\\underbrace{2}_{\\text{\\input{b}}}',
  ])
    assert.throws(() => paint(eq));
});

test('video input excludes complete and unfinished hidden answer cards, preserving code', () => {
  const code = '~~~python\nprint("test")\n~~~';
  assert.equal(visibleVideoReply('~~~quiz\r\nSECRET\r\n~~~\r\n' + code), code);
  assert.equal(visibleVideoReply('前文\n```` ACTIVITY\nSECRET\n```\nSECRET'), '前文');
  assert.equal(visibleVideoReply('```quiz\nSECRET'), '');
});

test('quick graph labels stay separate as three points converge at the origin and edges', () => {
  const ctx = createCanvas(1280, 720).getContext('2d');
  const boxes = [];
  const draw = ctx.fillText.bind(ctx);
  const names = ['左边的点', '右边的点', '对照点'];
  ctx.fillText = (label, x, y, max) => {
    if (names.includes(label)) {
      const width = Math.min(max, ctx.measureText(label).width);
      const left = ctx.textAlign === 'right' ? x - width : x;
      assert.ok(left > 608 && left + width < 1198 && y >= 184 && y < 519);
      for (const box of boxes)
        assert.ok(Math.abs(box.y - y) >= 32 || left > box.right || left + width < box.left);
      boxes.push({ left, right: left + width, y });
    }
    draw(label, x, y, max);
  };
  for (const to of [0, 0.5, 1]) {
    const dots = names.map((label, i) => ({ ...shot.dots[0], from: [0, 1, to][i], to, label }));
    const plan = {
      ...graph,
      top: 1,
      bottom: 0,
      shots: [{ ...shot, equation: '', dots, connect: true }],
    };
    for (const t of [0, 0.25, 0.5, 0.8, 0.99, 1]) {
      boxes.length = 0;
      drawScene(ctx, plan, 0, t);
      assert.equal(boxes.length, names.length);
    }
  }
});

test('a quick graph holds the target during the result, without hiding coincident points', () => {
  const c = createCanvas(1280, 720).getContext('2d');
  const markers = [
    { ...shot.dots[0], to: 0.5, color: 'jade' },
    { ...shot.dots[0], to: 0.5, color: 'red' },
  ];
  const plan = { ...graph, shots: [{ ...shot, dots: markers }] };
  const point = (t) => {
    drawScene(c, plan, 0, t);
    return c.getImageData(897, 399, 13, 1).data;
  };
  const half = point(0.5);
  assert.notDeepEqual(point(0.15), half);
  assert.deepEqual(point(0.94), half);
  assert.deepEqual([...half.slice(4 * 4, 4 * 4 + 3)], [255, 141, 132]);
  assert.deepEqual([...half.slice(4 * 11, 4 * 11 + 3)], [94, 230, 202]);
});

test('usage includes speech retries and cached rates, preserving missing counters as unknown', () => {
  const row = {
    input_tokens: 12,
    input_token_details: { cached_tokens: 4 },
    output_tokens: 50,
    output_token_details: { audio_tokens: 43 },
    text: 'secret',
  };
  const result = videoUsage(usage, 'gpt-realtime-2.1-mini', 2, [row, row]);
  assert.equal(result.attempts, 3);
  assert.equal(result.narration.audioOutputTokens, 86);
  assert.ok(!JSON.stringify(result).includes('secret'));
  assert.equal(result.narration.inputTokens, 24);
  const speechCost = (2 * (8 * 0.6 + 4 * 0.06 + 7 * 2.4 + 43 * 20)) / 1e6;
  assert.ok(Math.abs(result.storyboard.estimatedBaseUsd - 0.02724) < 1e-8);
  assert.ok(Math.abs(result.estimatedBaseUsd - (0.02724 + speechCost)) < 1e-8);
  const gap = videoUsage(null, 'gpt-realtime-2.1-mini', 2, [row]);
  assert.equal(gap.storyboard.estimatedBaseUsd, null);
  assert.equal(gap.narration.reported, 1);
  assert.equal(gap.narration.outputTokens, null);
  assert.equal(gap.estimatedBaseUsd, null);
  const chat = videoUsage(usage, 'gpt-audio-1.5', 1, [
    { prompt_tokens: 10, completion_tokens: 90, completion_tokens_details: { audio_tokens: 82 } },
  ]);
  assert.equal(chat.narration.audioOutputTokens, 82);
  assert.equal(chat.narration.inputTokens, 10);
  assert.equal(chat.estimatedBaseUsd, null);
});

// Exercise the real service with a fake SDK, quota, usage log and encoder availability.
// No credentials, network requests, database access or speech purchases.
function service(plan) {
  const calls = [];
  const logs = [];
  const modules = {
    ...parts,
    './credits': { assertUserHasCredits: async () => {} },
    './llm-usage': { recordLLMUsage: async (x) => logs.push(x) },
    './system-llm-config': {
      getSystemLLMRuntimeConfig: async () => ({ apiKey: 'test', providerId: 'openai' }),
    },
    './proxy-fetch': {},
    './chat-video-render': { ...parts['./chat-video-render'], requireVideoEncoder: async () => {} },
    './chat-video-voice': {
      ...parts['./chat-video-voice'],
      configuredVoiceModel: () => 'gpt-4o-mini-tts',
    },
    openai: {
      default: class {
        responses = {
          create: async (request) => {
            calls.push('plan');
            assert.ok(!request.input.includes('SECRET'));
            return { status: 'completed', output_text: JSON.stringify(plan), usage };
          },
        };
        audio = {
          speech: {
            create: async () => {
              calls.push('voice');
              // A calibration signal, not a narration quality test.
              const pcm = new Int16Array(18000);
              for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(3500 * Math.sin(0.1 * i));
              return { arrayBuffer: async () => pcm.buffer };
            },
          },
        };
      },
    },
  };
  const file = new URL('lib/server/chat-video.ts', root);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const api = {};
  new Function('require', 'exports', outputText)((name) => {
    assert.ok(Object.hasOwn(modules, name), 'Unexpected dependency ' + name);
    return modules[name];
  }, api);
  const run = (
    mode,
    reply = '计算这条曲线。\n```quiz\nSECRET\n```',
    user = 'test',
    abort = signal,
  ) => api.generateChatVideo({ mode, question: '函数最低点？', reply }, user, 'course', abort);
  return { run, calls, logs };
}

test('duplicate, excess and cancelled renders cannot spend another request', async () => {
  const { run, calls, logs } = service(graph);
  const controller = new AbortController();
  const first = run('quick', undefined, 'first', controller.signal);
  const duplicate = run('motion', undefined, 'first');
  const second = run('motion', undefined, 'second', controller.signal);
  const third = run('quick', undefined, 'third');
  controller.abort();
  await Promise.all([
    assert.rejects(first, { name: 'AbortError' }),
    assert.rejects(second, { name: 'AbortError' }),
    assert.rejects(duplicate, /已有视频/),
    assert.rejects(third, /已有视频/),
  ]);
  await assert.rejects(run('quick', undefined, 'first', AbortSignal.abort()), {
    name: 'AbortError',
  });
  assert.deepEqual(calls, []);
  assert.deepEqual(logs, []);
});

test('reject invisible animation and bad late formulas before requesting narration', async () => {
  const still = {
    title: '静止',
    objective: '观察最低点',
    concept: '四个静态镜头',
    shots: Array.from({ length: 4 }, (_, i) => ({
      voice: '这是第' + i + '个镜头。',
      evidence: '最低点是零',
    })),
    program:
      "c.fillStyle='#000'; c.fillRect(0,0,1280,720); c.fillStyle='#fff'; c.fillRect(i*220,100,80,80); c.fillRect(t*100,620,40,20);",
  };
  const bad = {
    ...graph,
    shots: [...graph.shots.slice(1), { ...shot, equation: '$\\unsupported{x}$' }],
  };
  for (const [mode, plan, error] of [
    ['motion', still, /可见/],
    [
      'motion',
      { ...still, program: still.program.replace('i*220', 'Math.floor(i+t)*220') },
      /可见/,
    ],
    ['quick', bad, /公式/],
  ]) {
    const { run, calls } = service(plan);
    await assert.rejects(run(mode, '```quiz\nSECRET'), /先让助教/);
    assert.deepEqual(calls, []);
    await assert.rejects(run(mode), (e) => {
      assert.match(e.message, error);
      assert.equal(e.usage.attempts, 1);
      assert.equal(e.usage.storyboard.outputTokens, 500);
      assert.equal(e.usage.narration.attempts, 0);
      return true;
    });
    assert.deepEqual(calls, ['plan']);
  }
});

test('reject silent, flat and single-click recordings and fake MP4 headers', async () => {
  const click = Buffer.alloc(48000);
  click.writeInt16LE(32000, 12000);
  for (const pcm of [Buffer.alloc(48000), Buffer.alloc(48000, 8), click]) {
    await assert.rejects(
      encodeFilm({ shots: [{}] }, [pcm], signal, 0, () => {}),
      /旁白/,
    );
  }
  assert.throws(() => auditLecture({ dataBase64: 'AAAA' }), /invalid-video/);
  assert.throws(() => auditLecture({ data: {} }), /missing-video/);
});

test('moving readouts cannot obscure a title, while a short fade is allowed', async () => {
  const { prepareMotion } = parts['./motion-studio'];
  const make = (x, ink = '#fff') =>
    prepareMotion(
      JSON.stringify({
        title: '边界',
        objective: '观察零度的判断',
        concept: '比较温度和零',
        shots: Array(4).fill({ voice: '先换成负十度。', evidence: '输入温度' }),
        program:
          "c.fillStyle='#123'; c.fillRect(0,0,1280,720); c.fillStyle='#fff';" +
          "c.textAlign='center'; c.textBaseline='middle'; c.font='bold 32px monospace';" +
          "c.runs([['temp = -10','#ffffff']]," +
          x +
          ',230,224);' +
          "c.font='bold 30px sans-serif'; c.fillStyle='" +
          ink +
          "'; c.fillText('题目要求',338,245); c.fillStyle='#fff'; c.fillRect(100+t*200,70,25,25);",
      }),
      signal,
    );
  await assert.rejects(make('250'), /遮挡/);
  await make('640');
  await make('t===0.5?250:640');
  await make('250', 'rgba(245,244,211,0.1)');
  await make('250', '#fefa1430');
});

async function labelFrames(program) {
  const film = {
    title: '变量变化',
    objective: '追踪变量的变化',
    concept: '依次更新保存的数值',
    shots: Array(4).fill({ voice: '请观察变量的变化。', evidence: '变量更新' }),
    program:
      "c.fillStyle='black';c.fillRect(0,0,1280,720);c.fillStyle='white';" +
      "c.fillRect(45+t*270,30,40,35);c.textAlign='center';c.textBaseline='middle';" +
      program,
  };
  const { draw } = await parts['./motion-studio'].prepareMotion(JSON.stringify(film), signal);
  const original = await parts['./motion-canvas'].motionPainter(film, signal);
  const c = createCanvas(1280, 720).getContext('2d');
  return (t, raw = false, y = 200) => {
    (raw ? original : draw)(c, 0, t);
    const data = c.getImageData(100, y, 870, 100).data;
    const peak = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4)
      for (let j = 0; j < 3; j++) peak[j] = Math.max(peak[j], data[i + j]);
    return { data, peak };
  };
}

test('crossfades keep both complete code states and never blend the two readings', async () => {
  const frame = await labelFrames(`
    c.font='bold 46px monospace';
    c.globalAlpha=1-t;c.runs([['value = ','#ff0000'],['17','#ff0000']],430,250,500);
    c.globalAlpha=t;c.runs([['value = 20','#00ff00']],430,250,500);
    c.fillStyle='#0000ff';c.fillText('step',770,250);
  `);
  for (const t of [0, 1]) assert.deepEqual(frame(t).data, frame(t, true).data);
  for (const t of [0.2, 0.4, 0.5, 0.6, 0.8]) {
    const [red, green, blue] = frame(t).peak;
    const raw = frame(t, true).peak;
    assert.ok(raw[0] > 0 && raw[1] > 0);
    assert.equal(Math.min(red, green), 0);
    if (t < 0.5) assert.ok(red > 0);
    if (t > 0.5) assert.ok(green > 0);
    assert.equal(blue, raw[2]);
  }
});

test('independent fades, translucent decoration and repeated digits keep their original pixels', async () => {
  const frame = await labelFrames(`
    c.font='32px sans-serif';
    c.globalAlpha=1-t;c.fillStyle='#00ff00';c.fillText('first',230,250);
    c.globalAlpha=t;c.fillText('second',725,250);
    c.globalAlpha=0.4;c.fillText('before',860,250);
    c.globalAlpha=0.6;c.fillText('after',860,250);
    c.globalAlpha=1;c.fillText('标签',420,250);
    c.font='bold 55px monospace';c.fillStyle='#ff0000';
    for(const y of [145,250,355]) c.fillText('7',476,y);
  `);
  for (const t of [0.11, 0.22, 0.36, 0.5, 0.78])
    assert.deepEqual(frame(t).data, frame(t, true).data);
});

test('a moving numeral clears a held annotation without losing the number or final label', async () => {
  const frame = await labelFrames(`
    c.font='32px sans-serif';c.fillStyle='#00ff00';c.fillText('容器',460,250);
    c.font='bold 56px monospace';c.fillStyle='#ff0000';
    c.save();c.translate(500,90+320*Math.min(1,t/.44));c.fillText('8',0,0);c.restore();
  `);
  for (const t of [0, 0.5, 0.78, 1]) assert.deepEqual(frame(t).data, frame(t, true).data);
  const [red, green] = frame(0.22).peak;
  assert.ok(frame(0.22, true).peak[1] > 200);
  assert.ok(red > 200);
  assert.equal(green, 0);
});

test('a preempted WASM frame recovers once using only remaining CPU, with a clip limit', async (t) => {
  const { motionPainter } = parts['./motion-canvas'];
  const canvas = createCanvas(64, 64).getContext('2d');
  const film = {
    shots: [{}],
    program:
      "if(globalThis.drawn)throw Error('shared state');globalThis.drawn=true;" +
      "c.fillStyle='#44ffaa';for(let j=0;j<300;j++)c.fillRect(0,0,32,32);",
  };
  const controller = new AbortController();
  const render = await motionPainter(film, controller.signal);
  const repeat = await motionPainter(film, controller.signal);
  // Simulate a host scheduling pause on the first interrupt poll. The actual
  // guest, interrupt handler, canvas and validation all run as in production.
  let calls = 0;
  let cpu = 10000;
  let delay = 0;
  let cancel = false;
  t.mock.method(performance, 'now', () => {
    calls++;
    if (cancel && calls === 2) controller.abort();
    if (calls === 1) return 0;
    return calls < 4 ? 80 : 80 + delay;
  });
  t.mock.method(process, 'cpuUsage', () => ({ user: cpu, system: 0 }));
  for (let n = 0; n < 12; n++) {
    calls = 0;
    render(canvas, 0, n / 12);
    assert.ok(calls >= 4);
    assert.deepEqual([...canvas.getImageData(1, 1, 1, 1).data], [68, 255, 170, 255]);
  }
  calls = 0;
  assert.throws(() => render(canvas, 0, 1), /超时/);
  assert.equal(calls, 2);
  // With 10 ms consumed by the first guest, another 61 ms must fail.
  delay = 61;
  calls = 0;
  assert.throws(() => repeat(canvas, 0, 0), /超时/);
  assert.equal(calls, 4);
  calls = 0;
  cpu = 40000;
  assert.throws(() => repeat(canvas, 0, 0), /超时/);
  assert.equal(calls, 2);
  cancel = true;
  cpu = 0;
  calls = 0;
  assert.throws(() => repeat(canvas, 0, 0), { name: 'AbortError' });
  assert.equal(calls, 2);
});

const ffmpeg = process.env.SYNTARA_FFMPEG_PATH || 'ffmpeg';
const installed = spawnSync(ffmpeg, ['-version']).status === 0;
test(
  'parallel encodes retain complete, independent frames across FFmpeg backpressure',
  { skip: installed ? false : 'requires FFmpeg with libx264 and AAC' },
  async () => {
    const shots = Array(4).fill({});
    const pcm = new Int16Array(12000);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(3000 * Math.sin(0.15 * i));
    const voices = shots.map(() => Buffer.from(pcm.buffer));
    const encode = (offset, signal) => {
      let n = offset;
      return encodeFilm({ title: '校准', shots }, voices, signal, 0, (ctx) => {
        ctx.fillStyle = ['#ff0000', '#00ff00', '#0000ff'][n++ % 3];
        ctx.fillRect(0, 0, 1280, 720);
      });
    };
    await assert.rejects(encode(0, AbortSignal.abort()), { name: 'AbortError' });
    const clips = await Promise.all([encode(0, signal), encode(1, signal)]);
    for (const [offset, clip] of clips.entries()) {
      // Look at each region, not a single pixel. A partial pipe write can
      // contain the top of one frame and the bottom of the next one.
      const raw = spawnSync(
        ffmpeg,
        [
          '-v',
          'error',
          '-nostdin',
          '-protocol_whitelist',
          'pipe',
          '-f',
          'mov',
          '-i',
          'pipe:0',
          '-map',
          '0:v:0',
          '-vf',
          'scale=16:9:flags=area',
          '-pix_fmt',
          'rgb24',
          '-f',
          'rawvideo',
          'pipe:1',
        ],
        { input: Buffer.from(clip.dataBase64, 'base64'), timeout: 30000 },
      );
      assert.equal(raw.status, 0, raw.stderr.toString());
      const pixels = 16 * 9;
      assert.equal(raw.stdout.length, 88 * pixels * 3);
      for (let frame = 0; frame < 88; frame++) {
        const channel = (frame + offset) % 3;
        for (let i = 0; i < pixels; i++)
          assert.ok(
            raw.stdout[(frame * pixels + i) * 3 + channel] > 220,
            'unexpected color at frame ' + frame,
          );
      }
    }
  },
);

test(
  'real MP4 round trip audits timing, captions, motion, AAC and measured speech calls',
  { skip: installed ? false : 'requires FFmpeg with libx264 and AAC' },
  async () => {
    const { run, calls, logs } = service(graph);
    const data = await run('quick');
    assert.equal(calls.length, 7);
    assert.equal(data.usage.attempts, 7);
    assert.equal(data.usage.narration.reported, 0);
    assert.equal(data.usage.narration.inputTokens, null);
    assert.equal(logs[1].responseContent.attempts, 6);
    const result = auditLecture({ data });
    assert.deepEqual(result.issues, []);
    assert.equal(result.technicalPass, true);
    assert.equal(result.requiresContentReview, true);
    assert.equal(result.shots.length, 6);
    assert.equal(result.shots[0].start, 2);
    assert.equal(result.video.frames, data.seconds * 24);
    const bad = auditLecture({ ...data, timeline: [], seconds: 100 });
    assert.deepEqual(bad.issues, ['declared-duration-mismatch', 'invalid-shot-timing']);
    const bytes = Buffer.from(data.dataBase64, 'base64');
    assert.throws(() => auditLecture(bytes.subarray(0, Math.floor(bytes.length / 2))), /decode/);
    const dir = mkdtempSync(join(tmpdir(), 'syntara-test-replay-'));
    try {
      const source = JSON.stringify(graph);
      writeFileSync(join(dir, 'plan.json'), JSON.stringify({ mode: 'quick', source }));
      const pcm = new Int16Array(18000);
      for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(3500 * Math.sin(0.1 * i));
      graph.shots.forEach((_, i) => writeFileSync(join(dir, i + '.pcm'), pcm));
      const replay = await replayLecture(dir);
      assert.deepEqual(replay.timeline, data.timeline);
      assert.deepEqual(auditLecture(replay).issues, []);
      const white = await encodeFilm(
        graph,
        graph.shots.map(() => Buffer.from(pcm.buffer)),
        signal,
        0,
        (ctx) => {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, 1280, 720);
        },
      );
      const failed = auditLecture(white);
      assert.equal(failed.technicalPass, false);
      for (const issue of [
        'blank-content',
        'missing-caption-band',
        'no-sustained-motion',
        'static-shots',
      ])
        assert.ok(failed.issues.includes(issue));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test('trim only trailing speech padding and retain pauses, word endings and the minimum duration', () => {
  const pcm = Buffer.alloc(48000 * 3);
  pcm.writeInt16LE(2600, 0);
  pcm.writeInt16LE(-64, 48000 * 2 - 2);
  // Background noise under the peak cutoff, not digital silence.
  for (let i = 48000 * 2; i < pcm.length; i += 2) pcm.writeInt16LE(i % 4 ? 63 : -63, i);
  const saved = Buffer.from(pcm);
  const clipped = trimNarrationTail(pcm);
  assert.equal(clipped.length, 48000 * 2 + 160 * 48);
  assert.deepEqual(clipped, saved.subarray(0, clipped.length));
  assert.deepEqual(pcm, saved);
  pcm.writeInt16LE(64, pcm.length - 150 * 48);
  assert.equal(trimNarrationTail(pcm), pcm);
  const short = Buffer.alloc(48000);
  short.writeInt16LE(2000, 1000);
  assert.equal(trimNarrationTail(short).length, 24000);
  // An entirely silent input still reaches the existing rejection gate.
  const silent = Buffer.alloc(48000);
  assert.equal(trimNarrationTail(silent), silent);
});

test('graph titles keep equality signs, short words and Unicode code points on the same line', () => {
  const { videoHeadingLines } = parts['./chat-video-render'];
  const title = '纵截距看 x = 0 时的 y';
  assert(videoHeadingLines(title).some((line) => line.includes('x = 0')));
  assert(videoHeadingLines('为什么 print 换行了').some((line) => line.includes('print')));
  for (const s of [
    title,
    '只移动一点',
    '看起点，核对第二个点',
    '这是第六个𝑥轴刻度标记的含义',
    '例'.repeat(32),
  ]) {
    const lines = videoHeadingLines(s);
    assert(lines.length <= 4);
    assert(lines.every((line) => line && Array.from(line).length <= 10 && line.isWellFormed()));
    assert.equal(lines.join('').replace(/\s/g, ''), s.replace(/\s/g, ''));
  }
});
