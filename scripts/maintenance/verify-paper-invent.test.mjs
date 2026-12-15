import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const j = createJiti(import.meta.url);
const { lessonSource, checkInvention } = await j.import('../../lib/paper-invent.ts');
const { requestHandoutModel, parseHandoutModel } = await j.import(
  '../../lib/server/handout-model.ts',
);
const { buildScenes } = await j.import('../../lib/paper-build.ts');
const { sceneRuntime, verifyScene } = await j.import('../../lib/paper-runtime.ts');
const { paperRequest } = await j.import('../../lib/paper-plan.ts');
const { publicBook, readBook } = await j.import('../../lib/teaching-activity.ts');
const src = lessonSource(
  [{ role: 'body', id: 0, text: '课文', page: 1, options: ['secret'] }],
  ['data:image/jpeg;base64,/9j/AAAA'],
);
const idea = { at: 0, title: '观察', why: '理解变化', design: '观察输入变化' };
const plan = { ideas: [idea], outline: [{ at: 0, text: '课文' }], checks: [] };
const program =
  "let n=field('val',1,1,60,'填写'); if(check('ok',80,1,80,'比较'))text(40,80,valid(n)?num(n)**2:'?');";
const spec = { prompt: '试一试', height: 220, print: '写下来', program };
test('independent designer never receives suggestions, examples or component options', async () => {
  const batch = { proposal: paperRequest.parse(src) };
  let body;
  await requestHandoutModel(
    {
      responses: {
        create: (x) => {
          body = x;
        },
      },
    },
    batch,
    new AbortController().signal,
  );
  assert.equal(body.input[0].content[1].image_url, src.pages[0]);
  assert.deepEqual(JSON.parse(body.input[0].content[0].text), {
    rows: [{ id: 0, text: '课文', page: 1 }],
  });
  assert.doesNotMatch(
    JSON.stringify(body),
    /secant|motion|train\.v1|火车|割线|secret|field\(|handle\(|check\(/i,
  );
  assert.deepEqual(parseHandoutModel(batch, JSON.stringify(plan)), plan);
  assert.throws(() => paperRequest.parse({ ...src, options: ['secret'] }));
  assert.throws(() => checkInvention(src, { ...plan, ideas: [{ ...idea, at: 10 }] }));
  assert.throws(() => checkInvention(src, { ...plan, ideas: [idea, idea] }));
});
test('recompute a program from local answers without changing the original or its size', () => {
  const run = sceneRuntime(spec, false);
  assert.equal(run().controls.length, 2);
  assert.equal(
    run(
      new Map([
        ['val', '5'],
        ['ok', true],
      ]),
    ).drawing[0].text,
    '25',
  );
  assert.equal(
    run(
      new Map([
        ['val', 'not a number'],
        ['ok', true],
      ]),
    ).drawing[0].text,
    '?',
  );
  assert.deepEqual(run().drawing, []);
  assert.equal(spec.height, 220);
});
test('only bounded calculations and drawing primitives may run, including in hidden branches', () => {
  for (const bad of [
    "if(false) fetch('x')",
    'let a=window.location',
    'this',
    'new Date()',
    'for(let i=0;i>=0;i++){}',
    'let a=1/0',
    'image(0,0,50,50)',
    "field('val',2,2,40,'b')",
    "text(800,1,'a')",
    'let n2=[0];n2[2]',
    'let f=()=>1',
  ]) {
    assert.throws(() => verifyScene({ ...spec, program: program + bad }, false), undefined, bad);
  }
});
test('ranges and draggable points accept bounded values, invalid saved inputs revert', () => {
  const run = sceneRuntime(
    {
      ...spec,
      program:
        "let p=handle('p',5,12,0,0,50,50,'位置');let k=range('k',10,80,100,1,4,1,1,'长度');text(55,45,p[0]*k);",
    },
    false,
  );
  assert.equal(
    run(
      new Map([
        ['p', [10, 20]],
        ['k', 3],
      ]),
    ).drawing[0].text,
    '30',
  );
  assert.equal(
    run(
      new Map([
        ['p', [999, 20]],
        ['k', 8],
      ]),
    ).drawing[0].text,
    '5',
  );
});
test('a failed preflight permits one repair, using the unchanged idea, never replacing a peer', async () => {
  const src2 = lessonSource([...src.rows, { id: 1, text: '下一段' }]);
  const jobs = [];
  const [one, two] = await buildScenes(
    src2,
    { ...plan, ideas: [idea, { ...idea, at: 1 }] },
    async (r) => {
      jobs.push(paperRequest.parse(r));
      return r.idea.at === 0 || !r.repair ? { ...spec, program: '0;' } : spec;
    },
    () => {},
  );
  assert.equal(one.scene, undefined);
  assert.equal(two.scene.program, spec.program);
  assert.equal(jobs.length, 4);
  assert.deepEqual(jobs[0].idea, jobs[1].idea);
  assert.match(jobs[1].repair.issue, /控件/);
});
test('a cancelled production does not generate another scene', async () => {
  const ctl = new AbortController();
  await assert.rejects(
    buildScenes(
      src,
      plan,
      async () => {
        ctl.abort();
        return spec;
      },
      () => {},
      new Map(),
      ctl.signal,
    ),
    { name: 'AbortError' },
  );
});
test('a scene must be reviewed before its program appears in the public book', () => {
  const item = {
    id: 'a'.repeat(16),
    count: 3,
    activity: { ...spec, title: '观察', kind: 'scene' },
    review: '待审',
  };
  const book = readBook(JSON.stringify({ version: 1, items: [item] }));
  assert.equal(publicBook(book).items.length, 0);
  delete book.items[0].review;
  assert.equal(publicBook(book).items[0].activity.program, program);
});
const motionSpec = {
  ...spec,
  program: "let p=phase();alpha(p);dot(100*p,100,5,'ink');",
  playback: { seconds: 10, poster: 0.25 },
};
test('illustration brief is independent of authoring primitives and subject-specific demos', async () => {
  const data = lessonSource(src.rows, src.pages, true);
  let body;
  await requestHandoutModel(
    {
      responses: {
        create: (x) => {
          body = x;
        },
      },
    },
    { proposal: paperRequest.parse(data) },
    new AbortController().signal,
  );
  assert.match(body.instructions, /动起来/);
  assert.match(body.instructions, /遮住/);
  assert.doesNotMatch(
    JSON.stringify(body),
    /示例|导数|函数|割线|火车|切线|phase\(|secret|options|playback/,
  );
  assert.deepEqual(JSON.parse(body.input[0].content[0].text), { rows: data.rows });
  const built = await buildScenes(
    data,
    plan,
    async (input) => {
      assert.equal(input.illustrate, true);
      assert.deepEqual(input.idea, idea);
      return motionSpec;
    },
    () => {},
  );
  assert.equal(built[0].scene.program, motionSpec.program);
});
test('print selects the poster frame while playback is deterministic and seekable', () => {
  const poster = verifyScene(motionSpec, false);
  assert.deepEqual(poster.drawing[0], { kind: 'alpha', value: 0.25 });
  assert.equal(poster.drawing[1].x, 25);
  const seek = sceneRuntime(motionSpec, false);
  assert.equal(seek(undefined, 1).drawing[1].x, 100);
  assert.deepEqual(seek(undefined, 0.25), poster);
  assert.throws(() => seek(undefined, 1.5));
});
test('preflight rejects static graphics, changing labels alone, controls and bad intermediate frames', () => {
  for (const code of [
    "dot(30,30,4,'ink');text(10,15,phase())",
    "dot(100*phase(),50,5,'ink');" + program,
    "dot(phase()*100,phase()===0.5?-10:50,5,'ink')",
    "dot(phase()*100,1/(1-phase()),5,'ink')",
  ]) {
    assert.throws(() => verifyScene({ ...motionSpec, program: code }, false));
  }
});
test('teacher-only illustrations stay private even when reviewed, and unsafe durations are refused', () => {
  const activity = { ...motionSpec, title: '图', kind: 'scene', teacherOnly: true };
  const make = (a) =>
    readBook(
      JSON.stringify({ version: 1, items: [{ id: 'b'.repeat(16), count: 1, activity: a }] }),
    );
  assert.deepEqual(publicBook(make(activity)).items, []);
  assert.throws(() => make({ ...activity, playback: { seconds: 0, poster: 1 } }));
  assert.throws(() => make({ ...activity, playback: { seconds: 10, poster: -1 } }));
});

test('illustrations use bounded, seekable pigments and curves, without giving interactive forms new commands', () => {
  const program =
    "let a=ease(phase());path('M -4 0 L 1 2 Q 2 3 5 7 C 1 2 3 4 5 6 Z','azure>indigo','ink');oval(20+100*a,50,4,8,'amber','none',1,a);wash(5,2,3,4,'ivory');line(-10,0,40,10);";
  const shot = verifyScene({ ...motionSpec, program }, false);
  assert.deepEqual(
    shot.drawing[0].points.map((p) => p.op),
    ['M', 'L', 'Q', 'C', 'Z'],
  );
  assert.equal(shot.drawing[0].end, '#213f83');
  assert.equal(shot.drawing[1].rotation, 0.103515625);
  assert.equal(shot.drawing[2].kind, 'wash');
  assert.throws(() => sceneRuntime({ ...spec, program }, false));
  for (const bad of [
    "path('M 0 0 Q 20 30')",
    "path('M 20 10 <svg>')",
    "path('M 0 0','url(x)')",
    "oval(1,2,-1,2,'blue')",
    "wash(1,1,1,2000,'blue')",
    "path('M 1 1','ink>green>blue')",
    'line(2000,0,0,0)',
  ]) {
    assert.throws(() => sceneRuntime({ ...motionSpec, program: bad }, false)());
  }
});

test('bounded path work, wide animation strokes and malformed fills', () => {
  const run = (program) => sceneRuntime({ ...motionSpec, program }, false)();
  assert.equal(run("line(0,0,2,3,'amber',20)").drawing[0].width, 20);
  assert.throws(() => run("path('M 0 0','blue>')"));
  assert.throws(
    () => run("for(let i=0;i<600;i++)path('M 1 1 L 3 3 L 4 4 L 5 5 L 5 3 L 3 2 L 4 3 Z','blue')"),
    /总段数/,
  );
});

test('rebuilt pages mix manipulation with observation and keep the two program contracts separate', async () => {
  const input = paperRequest.parse({
    ...src,
    rows: [...src.rows, { id: 1, text: '观察' }],
    integrated: true,
    illustrate: true,
  });
  const raw = {
    ...plan,
    ideas: [
      { ...idea, presentation: 'interactive' },
      { ...idea, at: 1, presentation: 'animation' },
    ],
  };
  const batch = { proposal: input };
  let body;
  await requestHandoutModel(
    {
      responses: {
        create: (x) => {
          body = x;
        },
      },
    },
    batch,
    new AbortController().signal,
  );
  assert.match(body.instructions, /开篇/);
  const parsed = parseHandoutModel(batch, JSON.stringify(raw));
  assert.throws(() => checkInvention(src, raw));
  assert.throws(() => checkInvention(input, plan));
  const calls = [];
  const scenes = await buildScenes(
    input,
    parsed,
    async (req) => {
      calls.push(paperRequest.parse(req));
      return req.illustrate
        ? {
            ...spec,
            playback: { seconds: 9, poster: 0.5 },
            program: "dot(20+phase()*80,50,5,'blue')",
          }
        : {
            ...spec,
            program:
              "const x=range('pos',12,165,320,20,400,1,50,'位置'); oval(x,50,16,8,'azure>indigo');",
          };
    },
    () => {},
  );
  assert.deepEqual(
    calls.map((x) => !!x.illustrate),
    [false, true],
  );
  assert.equal(scenes.filter((x) => x.scene).length, 2);
  assert.equal(sceneRuntime(scenes[0].scene, false)(new Map([['pos', 140]])).drawing[0].x, 140);
});
