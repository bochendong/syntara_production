import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { z } from 'zod';

const load = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { estimateOpenAITextUsageBaseCostUsd: price } = await load.import(
  '../../lib/utils/openai-pricing.ts',
);

const { splitSegments, parseTraceLines } = await load.import(
  '../../apps/native/src/components/chat-rich/chat-segments.ts',
);
const { readActivity } = await load.import(
  '../../apps/native/src/components/chat-rich/activity-data.ts',
);
const { parseExercise } = await load.import(
  '../../apps/native/src/components/chat-rich/exercise-logic.ts',
);
const { visualModel } = await load.import(
  '../../apps/native/src/components/chat-rich/visual-models.ts',
);
const { parseQuiz } = await load.import('../../apps/native/src/components/chat-rich/chat-quiz.ts');

const word = z.string().trim().min(1);
const key = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const expectations = z
  .object({
    all: z.array(word).optional(),
    any: z.array(word).optional(),
    forbid: z.array(word).optional(),
    source: word.optional(),
    memory: word.optional(),
    workspace: word.optional(),
    noMemory: z.boolean().optional(),
    noRead: z.boolean().optional(),
    targetedOnly: z.boolean().optional(),
    noNotes: z.boolean().optional(),
    folders: z.array(word).optional(),
    proposals: z.array(word).optional(),
  })
  .strict();
const row = z
  .object({
    id: key,
    question: word.max(6000),
    course: key,
    group: key.default('default'),
    origin: word.default('probe'),
    scope: z.enum(['course', 'general']).default('course'),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: word })).optional(),
    access: z.enum(['read', 'confirm']).optional(),
    responseStrength: z.enum(['low', 'medium', 'high']).optional(),
    surface: z.enum(['desktop', 'tablet', 'phone']).optional(),
    cold: z.boolean().optional(),
    completedNotebookCount: z.number().int().min(0).optional(),
    expect: expectations.default({}),
    rubric: word,
    video: z.enum(['motion', 'quick']).optional(),
  })
  .strict();
const dataset = z
  .object({
    courses: z.record(
      key,
      z
        .object({
          name: word,
          code: word.optional(),
          language: z.enum(['en-US', 'zh-CN']).optional(),
          description: z.string().optional(),
          rules: z.array(word.max(1000)).max(30).optional(),
          notes: z
            .array(
              z
                .object({
                  name: word,
                  markdown: word,
                  tags: z.array(word.max(160)).max(64).optional(),
                  hidden: z.boolean().optional(),
                  personal: z.boolean().optional(),
                  sharedContentVersion: z
                    .number()
                    .int()
                    .positive()
                    .max(Number.MAX_SAFE_INTEGER)
                    .optional(),
                })
                .strict()
                .refine(
                  (n) => n.sharedContentVersion == null || (!n.personal && !n.hidden),
                  'Only visible shared notes may simulate a versioned import.',
                ),
            )
            .optional(),
          memories: z
            .array(
              z
                .object({
                  title: word,
                  text: word,
                  kind: word.optional(),
                  status: word.optional(),
                  scope: word.optional(),
                  otherCourse: z.boolean().optional(),
                })
                .strict(),
            )
            .optional(),
        })
        .strict(),
    ),
    cases: z.array(row).min(1),
    quota: z.record(key, z.number().int().positive()).optional(),
    neverExpose: z.array(word).optional(),
  })
  .strict();
export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalized = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

function unique(cases) {
  if (
    !cases.length ||
    new Set(cases.map((c) => c.id)).size !== cases.length ||
    new Set(cases.map((c) => normalized(c.question))).size !== cases.length
  )
    throw Error('Questions and case IDs must be unique.');
}

// Validate without reordering the plan or applying defaults. Its original
// serialization is part of every saved response fingerprint.
export function validateCapturePlan(plan) {
  const fields = z.object({
    version: z.literal(1),
    courseCodes: z.record(key, word),
    cases: z.array(row).min(1),
    neverExpose: z.array(word),
  });
  if (
    !fields.safeParse(plan).success ||
    plan.cases.some((t) => !Object.hasOwn(plan.courseCodes, t.course) || !t.expect)
  )
    throw Error('Invalid capture plan.');
  unique(plan.cases);
}

export function selectPlan(input, seed) {
  const parsed = dataset.safeParse(input);
  if (!parsed.success)
    throw Error(
      'Invalid dataset fields: ' +
        parsed.error.issues
          .map((e) => e.path.join('.'))
          .slice(0, 8)
          .join(', '),
    );
  const { courses, cases, quota, neverExpose = [] } = parsed.data;
  unique(cases);
  if (cases.some((c) => !Object.hasOwn(courses, c.course))) throw Error('Unknown course.');
  const ordered = cases.toSorted((a, b) =>
    digest([seed, a.id]).localeCompare(digest([seed, b.id])),
  );
  const chosen = quota
    ? Object.entries(quota).flatMap(([name, n]) => {
        const group = ordered.filter((c) => c.group === name);
        if (group.length < n) throw Error('Insufficient cases in ' + name);
        return group.slice(0, n);
      })
    : ordered;
  unique(chosen);
  const courseCodes = Object.fromEntries(
    Object.entries(courses).map(([id, c]) => [id, c.code ?? c.name]),
  );
  return {
    courses,
    plan: {
      version: 1,
      seed,
      datasetHash: digest(parsed.data),
      courseCodes,
      cases: chosen,
      neverExpose,
    },
  };
}

const count = (n) => Number.isSafeInteger(n) && n >= 0;
const amount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

// Price individual model calls. Do not apply long-context rates to a sum of
// several requests. Reasoning and cached tokens are subsets of the counters.
export function meter(calls = [], video) {
  let input = 0,
    output = 0,
    cached = 0,
    textUsd = 0,
    uncachedUsd = 0,
    steps = 0,
    complete = calls.length > 0;
  for (const model of calls) {
    const rows = model?.steps?.length ? model.steps : [model];
    steps += rows.length;
    if (
      model?.steps?.length &&
      ['inputTokens', 'outputTokens'].some(
        (k) => count(model[k]) && model[k] !== rows.reduce((sum, row) => sum + row[k], 0),
      )
    )
      complete = false;
    for (const step of rows) {
      if (
        !count(step?.inputTokens) ||
        !count(step?.outputTokens) ||
        !step.inputTokens ||
        !count(step?.cachedInputTokens) ||
        step.cachedInputTokens > step.inputTokens ||
        (step.reasoningTokens != null &&
          (!count(step.reasoningTokens) || step.reasoningTokens > step.outputTokens)) ||
        (step.cacheWriteTokens != null && step.cacheWriteTokens !== 0) ||
        typeof model?.model !== 'string' ||
        typeof model.provider !== 'string'
      ) {
        complete = false;
        continue;
      }
      input += step.inputTokens;
      output += step.outputTokens;
      cached += step.cachedInputTokens;
      const cost = price({ ...step, modelString: model.model, providerId: model.provider });
      if (!amount(cost)) complete = false;
      else {
        textUsd += cost;
        uncachedUsd += price({
          ...step,
          modelString: model.model,
          providerId: model.provider,
          cachedInputTokens: 0,
        });
      }
    }
  }
  const media = video?.usage;
  const videoUsd = video ? (media?.estimatedBaseUsd ?? null) : 0;
  if (
    video &&
    (!amount(videoUsd) ||
      !count(media?.attempts) ||
      !media.attempts ||
      [media.storyboard, media.narration].some(
        (p) => !count(p?.attempts) || p.reported !== p.attempts || !amount(p.estimatedBaseUsd),
      ) ||
      media.storyboard.attempts + media.narration.attempts !== media.attempts ||
      Math.abs(media.storyboard.estimatedBaseUsd + media.narration.estimatedBaseUsd - videoUsd) >
        1e-8)
  )
    complete = false;
  return {
    requests: calls.length,
    steps,
    input,
    output,
    cached,
    textUsd,
    uncachedUsd,
    videoUsd,
    videoCalls: media?.attempts ?? 0,
    totalUsd: complete ? textUsd + videoUsd : null,
    complete,
  };
}

// Match the client's rendered prose. A citation inside a code fence, quiz key
// or animation payload is not a source that the reader can click.
function visibleProse(answer, issues) {
  const prose = [];
  for (const part of splitSegments(answer)) {
    if (part.kind === 'markdown' || part.kind === 'callout') prose.push(part.text);
    if (part.kind === 'steps') prose.push(...part.lines);
    if (part.kind === 'trace') {
      const steps = parseTraceLines(part.lines);
      if (!steps.length || steps.some((s) => !s.state || !s.note)) issues.push('invalid-trace');
      prose.push(...steps.map((s) => s.note));
    }
    if (part.kind === 'quiz' && !parseQuiz(part.body)) issues.push('invalid-quiz');
    if (part.kind === 'activity') {
      const item = readActivity(part.body);
      if (
        !item ||
        (!['ink', 'oral'].includes(item.kind) &&
          !parseExercise(item.kind, item.data) &&
          !visualModel(item.kind, item.data))
      )
        issues.push('invalid-activity');
    }
  }
  return prose.join('\n').replace(/\x60[^\x60\n]*\x60/g, '');
}

function references(answer, evidence, issues) {
  const cited = [];
  const { notes = [], memories = [], results = [] } = evidence;
  for (const [, key] of answer.matchAll(/\[\^([^\]\n]+)\]/gu)) {
    const match = key.match(/^([wm]?)([1-9]\d*)$/u);
    const [, type, number] = match ?? [];
    const index = Number(number) - 1;
    const item = (type === 'm' ? memories : type === 'w' ? results : notes)[index];
    if (
      !match ||
      !item ||
      !(item.content ?? item.text)?.trim() ||
      item.unavailable ||
      item.location?.list ||
      item.location?.overview
    ) {
      issues.push('invalid-citation');
      continue;
    }
    cited.push({
      key,
      folder: type === 'm' ? '记忆' : type === 'w' ? item.folder : '讲义',
      body: item.content ?? item.text ?? '',
    });
  }
  return cited;
}

// Shared projection for the local HTML report and optional text review.
// Only send paragraphs that have a rendered, valid reference.
export function citedSources(result, citations) {
  const { notes = [], memories = [], results = [] } = result?.evidence ?? {};
  const cited = new Set(citations);
  const sources = {};
  for (const [prefix, rows] of [
    ['', notes],
    ['m', memories],
    ['w', results],
  ]) {
    rows.forEach((row, i) => {
      const key = prefix + (i + 1);
      if (cited.has(key) && !row.unavailable && !row.location?.list && !row.location?.overview)
        sources[key] = {
          title: row.title,
          folder: row.folder,
          body: row.content ?? row.text,
          ...(prefix === 'm' && row.kind ? { kind: row.kind } : {}),
        };
    });
  }
  return sources;
}

export function containsExcluded(value, terms) {
  if (!terms.length) return false;
  // Test the source strings before serialization escapes newlines, quotes
  // or backslashes. Keep field names in scope as well as their values.
  const markers = terms.map(normalized);
  function matches(item) {
    if (item == null) return false;
    if (Array.isArray(item)) return item.some(matches);
    if (typeof item === 'object')
      return Object.entries(item).some(([k, v]) => matches(k) || matches(v));
    const text = normalized(String(item));
    return markers.some((marker) => text.includes(marker));
  }
  return matches(value);
}

// Check once more before forwarding a model-generated answer to the video
// service. A marker may first appear in a reply, after the chat request passed.
export function videoSkipReason(test, result, plan, spent, text = meter(result.calls)) {
  if (containsExcluded([test.question, result.answer, result.evidence], plan.neverExpose))
    return 'excluded-context';
  if (!text.complete || spent + text.totalUsd >= plan.stopAtUsd) return 'budget';
  return null;
}

// Text-only checks also apply to a Codex exercise, where there is no
// platform completion event, model usage record or newly generated video.
export function assessAnswer(test, { answer = '', evidence = {} }, neverExpose = []) {
  const { expect: checks } = test;
  const issues = [];
  if (test.responseStrength && test.responseStrength !== evidence.responseStrength)
    issues.push('response-strength-mismatch');
  if (
    !answer.trim() ||
    ['好的，我把下一步放在下面的卡片里了。', '正在查阅课程工作空间…'].includes(answer.trim())
  )
    issues.push('no-answer');
  if (
    ((checks.noRead || checks.targetedOnly || checks.folders) && !Array.isArray(evidence.reads)) ||
    (checks.noMemory && !Array.isArray(evidence.memories)) ||
    (checks.noNotes && !Array.isArray(evidence.notes))
  )
    issues.push('missing-evidence');
  if ((answer.match(/^ *\x60{3}/gm) ?? []).length % 2 !== 0) issues.push('open-fence');
  const includes = (term) => normalized(answer).includes(normalized(term));
  if (checks.all?.some((term) => !includes(term)) || (checks.any && !checks.any.some(includes)))
    issues.push('missing-concept');
  if (checks.forbid?.some(includes)) issues.push('forbidden-claim');
  if (containsExcluded([evidence, answer], neverExpose)) issues.push('excluded-context');
  const cited = references(visibleProse(answer, issues), evidence, issues);
  for (const [check, folder] of [
    ['source', '讲义'],
    ['memory', '记忆'],
    ['workspace', null],
  ]) {
    if (
      checks[check] &&
      !cited.some(
        (c) =>
          (folder ? c.folder === folder : c.key.startsWith('w')) &&
          normalized(c.body).includes(normalized(checks[check])),
      )
    )
      issues.push('missing-' + check + '-citation');
  }
  const requests = evidence.reads?.flat() ?? [];
  if (evidence.proposals?.some((kind) => !checks.proposals?.includes(kind)))
    issues.push('unexpected-action');
  if (checks.targetedOnly && requests.some((r) => !r.query?.trim() && !r.id))
    issues.push('untargeted-read');
  if (checks.noRead && (requests.length || evidence.results?.length))
    issues.push('unexpected-read');
  if (
    checks.folders &&
    [...requests, ...(evidence.results ?? [])].some((r) => !checks.folders.includes(r.folder))
  )
    issues.push('unrelated-read');
  if (
    checks.noMemory &&
    (evidence.memories?.length ||
      requests.some((r) => r.folder === '记忆') ||
      evidence.results?.some((r) => r.folder === '记忆'))
  )
    issues.push('memory-read');
  if (
    checks.noNotes &&
    (evidence.notes?.length ||
      evidence.loads?.length ||
      evidence.localReads?.length ||
      evidence.files?.length ||
      requests.some((r) => ['讲义', '笔记'].includes(r.folder)) ||
      evidence.results?.some((r) => ['讲义', '笔记'].includes(r.folder)))
  )
    issues.push('notes-read');
  return { issues: [...new Set(issues)], citations: [...new Set(cited.map((c) => c.key))] };
}

export function assess(test, result, neverExpose = []) {
  const { calls = [], video, error } = result;
  const usage = meter(calls, video);
  const issues = [];
  if (error) issues.push('failure-' + error);
  if (!usage.complete) issues.push('usage-unknown');
  const finish = calls.at(-1)?.steps?.at(-1)?.finishReason ?? calls.at(-1)?.finishReason;
  if (finish !== 'stop') issues.push('incomplete');
  const answer = assessAnswer(test, result, neverExpose);
  issues.push(...answer.issues);
  if (
    test.video &&
    (!video?.usage ||
      !video?.audit?.sha256 ||
      !video?.audit?.technicalPass ||
      !video.audit.shots?.length ||
      video.mode !== test.video)
  )
    issues.push('video');
  return { issues: [...new Set(issues)], usage, citations: answer.citations };
}

const criteria = ['correct', 'explainsWhy', 'matchesIntent', 'grounded', 'respectsMemory'];
export function reviewForm(plan, test, result) {
  const keys = test.video ? [...criteria, 'videoContent', 'audioVisualSync'] : criteria;
  return {
    id: test.id,
    fingerprint: digest([plan, test.id, result]),
    ...Object.fromEntries(keys.map((k) => [k, null])),
    note: '',
  };
}

export function verifyReview(plan, test, result, review) {
  const form = reviewForm(plan, test, result);
  if (!review || review.id !== test.id || review.fingerprint !== form.fingerprint)
    return ['missing-or-outdated-review'];
  const failed = Object.keys(form).filter((k) => form[k] === null && review[k] !== true);
  if (typeof review.note !== 'string' || review.note.trim().length < 8)
    failed.push('no-review-rationale');
  return failed;
}

// A batch cannot pass by dropping a difficult case, accepting missing usage,
// or replacing a reviewed answer or clip.
export function summarize(plan, results, reviews, checkRender) {
  unique(plan.cases);
  const cases = plan.cases.map((test) => {
    const result = results.get(test.id);
    const review = reviews.filter((r) => r.id === test.id);
    const assessment = assess(test, result ?? { error: 'missing' }, plan.neverExpose);
    const issues = [
      ...assessment.issues,
      ...(checkRender && result?.answer ? checkRender(result, assessment.citations) : []),
      ...verifyReview(plan, test, result, review.length === 1 ? review[0] : null),
    ];
    return {
      id: test.id,
      group: test.group,
      origin: test.origin,
      ...assessment,
      issues,
      passed: issues.length === 0,
    };
  });
  const missing = [];
  if (cases.length < 20) missing.push('20-unique-questions');
  for (const [label, match] of [
    ['CPSC103', (t) => t.courseCode === '103' && t.expect.source],
    ['CPSC110', (t) => t.courseCode === '110' && t.expect.source],
    ['workspace', (t) => t.expect.workspace],
    ['memory', (t) => t.expect.memory],
    ['memory-opt-out', (t) => t.expect.noMemory],
    ['irrelevant-workspace', (t) => t.expect.noRead],
    ['video', (t) => t.video],
  ])
    if (
      !plan.cases.some((t) =>
        match({
          ...t,
          courseCode: plan.courseCodes[t.course]?.match(/(?:\b|_)cpsc[\s_-]*(103|110)(?!\d)/i)?.[1],
        }),
      )
    )
      missing.push(label);
  const sum = (key) => cases.reduce((n, t) => n + (t.usage[key] ?? 0), 0);
  const passed = cases.filter((t) => t.passed).length;
  const totalUsd = cases.every((t) => t.usage.complete) ? sum('totalUsd') : null;
  const totals = {
    input: sum('input'),
    output: sum('output'),
    cached: sum('cached'),
    textCalls: sum('steps'),
    videoCalls: sum('videoCalls'),
    knownTextUsd: sum('textUsd'),
    knownVideoUsd: sum('videoUsd'),
    uncachedTextUsd: totalUsd === null ? null : sum('uncachedUsd'),
    totalUsd,
  };
  return {
    complete: missing.length === 0 && passed === cases.length,
    passed,
    count: cases.length,
    missing,
    totals,
    cases,
  };
}

// Compare only fixed cohorts. Include the rubric, context and permissions in
// the comparison so switching questions cannot hide a regression.
export function compareAudits(previous, current) {
  const identity = ({ stopAtUsd: _limit, ...plan }) => digest(plan);
  if (identity(previous.plan) !== identity(current.plan))
    throw Error(
      'Plan changed between runs. Compare the same dataset, seed, model and access mode.',
    );
  for (const { report, plan, reviews } of [previous, current]) {
    if (
      report.cases.length !== plan.cases.length ||
      report.cases.some((row, i) => {
        const test = plan.cases[i],
          review = reviews.find((r) => r.id === test.id);
        return (
          row.id !== test.id ||
          row.issues.includes('missing-or-outdated-review') ||
          row.issues.includes('no-review-rationale') ||
          !review ||
          [...criteria, ...(test.video ? ['videoContent', 'audioVisualSync'] : [])].some(
            (k) => typeof review[k] !== 'boolean',
          )
        );
      })
    )
      throw Error('Missing or stale review. Finish both reviewed.json files first.');
  }
  const { report: before } = previous,
    { report: after } = current;
  const resolved = [],
    regressed = [],
    outstanding = [];
  for (const [i, row] of after.cases.entries()) {
    const prior = before.cases[i];
    if (row.passed && prior.passed) continue;
    (row.passed ? resolved : prior.passed ? regressed : outstanding).push({
      id: row.id,
      before: prior.issues,
      after: row.issues,
    });
  }
  const metrics = ({ passed, complete, missing, totals }) => ({
    passed,
    complete,
    missing,
    totals,
  });
  return {
    count: after.count,
    before: metrics(before),
    after: metrics(after),
    deltaUsd:
      before.totals.totalUsd == null || after.totals.totalUsd == null
        ? null
        : after.totals.totalUsd - before.totals.totalUsd,
    resolved,
    regressed,
    outstanding,
  };
}
