#!/usr/bin/env node
// Session-local review. No platform client, model provider, Codex CLI, account
// lookup or network fallback. Files contain private student data. Do not sync.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  assessAnswer,
  containsExcluded,
  digest,
  reviewForm,
  selectPlan,
  summarize,
  verifyReview,
} from './assessment.mjs';
import { learnerConversation } from './native-replay.mjs';
import { readCapture } from './capture.mjs';
import { createRenderCheck } from './check-render.mjs';
import { auditLecture } from './lecture-audit.mjs';
import {
  completeTrace,
  createRecordedTurn,
  createStudyTurn,
  reviewContext,
} from './recorded-turn.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const offline = { platformRequests: 0, newPlatformUsd: 0, liveVerified: false };
const usage =
  'pnpm eval:offline study DATA --out NEW_DIR [--seed NAME] [--reads FILE] | replay DIR --data DATA --out NEW_DIR | prepare DIR --out NEW_DIR | verify DIR --review FILE --report NEW_FILE (prepare/verify Codex text with --answers FILE --data DATA)';
// Freeze the local calendar date across preparation and verification.
// The native prompt embeds it, even when a question is unrelated to dates.
function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

const extraCriteria = ['meetsRubric', 'relevantContext'];

function readBatches(rows, ids) {
  const byId = uniqueRows(rows, ids);
  if (
    rows.some(
      (r) =>
        !Array.isArray(r.batches) || Object.keys(r).some((k) => !['id', 'batches'].includes(k)),
    )
  )
    throw Error('Invalid read decision.');
  return byId;
}

function uniqueRows(rows, ids) {
  if (
    !Array.isArray(rows) ||
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    rows.some((r) => !ids.has(r.id))
  )
    throw Error('Invalid, duplicate or unknown case ID.');
  return new Map(rows.map((r) => [r.id, r]));
}

// An exercise may use the exact same text as an archive entry. Bind the
// review to its provenance and current prompt, not just to the answer.
export function reviewPacket(plan, test, result, promptHash) {
  const { id, question, course, rubric } = test;
  const { compact } = learnerConversation(test);
  const history = test.history ? compact.messages.slice(0, -1) : undefined;
  const exercise = promptHash !== undefined;
  const target = exercise ? { ...test, video: undefined } : test;
  const { citations } = assessAnswer(target, result);
  const packet = {
    kind: exercise ? 'codex-text' : 'recording',
    id,
    course: plan.courseCodes[course],
    question,
    history,
    ...(compact.earlier ? { earlier: compact.earlier } : {}),
    rubric,
    answer: result.answer,
    citations,
    context: reviewContext(result.evidence),
    ...(exercise && result.courseRules?.length ? { courseRules: result.courseRules } : {}),
    ...(target.video ? { clip: 'clip-' + id + '.mp4', timeline: result.video?.timeline } : {}),
  };
  if (containsExcluded([packet, result.evidence], plan.neverExpose))
    throw Error('Excluded material in review.');
  const review = {
    ...reviewForm(plan, target, result),
    binding: digest([packet.kind, promptHash, packet]),
    meetsRubric: null,
    relevantContext: null,
    improvement: '',
  };
  return { packet, review };
}

function extraChecks(form, review) {
  if (!review || review.binding !== form.binding) return ['missing-or-outdated-binding'];
  return extraCriteria.filter((k) => review[k] !== true);
}

// Deliberately separate text-only Codex trials from the platform score.
// No token counts, stop reason or media checks can be inferred for a trial.
export function exerciseCase(plan, test, replay, answer, render, review) {
  const promptHash = digest(replay.brief);
  if (
    answer?.id !== test.id ||
    answer.promptHash !== promptHash ||
    typeof answer.answer !== 'string'
  )
    throw Error('Missing or outdated Codex answer.');
  const result = {
    id: test.id,
    answer: answer.answer,
    evidence: replay.evidence,
    courseRules: replay.courseRules,
    promptHash,
  };
  const entry = reviewPacket(plan, test, result, promptHash);
  const textOnly = { ...test, video: undefined };
  const { issues, citations } = assessAnswer(textOnly, result, plan.neverExpose);
  issues.push(...render(result, citations));
  const automatic = [...issues];
  issues.push(
    ...verifyReview(plan, textOnly, result, review),
    ...extraChecks(entry.review, review),
  );
  return { ...entry, automatic, verdict: { id: test.id, issues, passed: !issues.length } };
}

export async function verifyArchive(dir, reviews) {
  const videos = new Map();
  const { plan, results } = readCapture(dir, (id, video, clip) => {
    const { seconds, timeline } = video;
    const check = auditLecture({ seconds, timeline, dataBase64: clip.toString('base64') });
    videos.set(id, check);
  });
  if (plan.mode === 'codex-study') throw Error(usage);
  const byId = uniqueRows(reviews, results);
  const report = summarize(plan, results, reviews, await createRenderCheck());
  for (const [i, row] of report.cases.entries()) {
    const result = results.get(row.id);
    if (!result) continue;
    const { review: form } = reviewPacket(plan, plan.cases[i], result);
    if (!completeTrace(result)) row.issues.push('incomplete-context-trace');
    if (plan.cases[i].expect.noNotes && !Array.isArray(result.evidence?.localReads))
      row.issues.push('missing-local-read-log');
    row.issues.push(...extraChecks(form, byId.get(row.id)));
    const clip = videos.get(row.id);
    if (clip && (!clip.technicalPass || !clip.shots?.length)) row.issues.push('video-recheck');
    row.passed = !row.issues.length;
  }
  const passed = report.cases.filter((r) => r.passed).length;
  const missing = plan.cases.filter((t) => !results.has(t.id)).map((t) => t.id);
  return {
    ...offline,
    kind: 'recording',
    planHash: digest(plan),
    captured: results.size,
    missingRecordings: missing,
    missingCoverage: report.missing,
    count: report.count,
    passed,
    archiveComplete: report.complete && passed === report.count,
    historicalUsage: report.totals,
    videos: Object.fromEntries(videos),
    cases: report.cases,
  };
}

async function exercises(dir, data, answers, reviews) {
  const { plan, results } = readCapture(dir);
  const selected = selectPlan(data, plan.seed);
  if (Object.entries(selected.plan).some(([key, value]) => digest(plan[key]) !== digest(value)))
    throw Error('Course fixtures or plan differ from the recording.');
  const render = await createRenderCheck();
  const study = plan.mode === 'codex-study';
  if (study && (results.size || answers === undefined))
    throw Error('A study cannot be replayed as a recording.');
  const run = study ? await createStudyTurn() : await createRecordedTurn();
  const ids = study ? new Set(plan.cases.map((t) => t.id)) : results;
  const reads = study ? readBatches(plan.workspaceReads, ids) : undefined;
  const byId = answers !== undefined && uniqueRows(answers, ids);
  const grades = reviews !== undefined && uniqueRows(reviews, ids);
  const asOf = study ? plan.asOf : (answers?.[0]?.asOf ?? localDate());
  if (
    typeof asOf !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(asOf) ||
    new Date(asOf).toISOString().slice(0, 10) !== asOf ||
    answers?.some((a) => a.asOf !== asOf)
  )
    throw Error('Missing or inconsistent evaluation date.');
  const entries = [],
    briefs = [],
    checks = [];
  for (const test of plan.cases) {
    const result = results.get(test.id);
    if (!study && !result) {
      checks.push({ id: test.id, issues: ['missing-recording'] });
      continue;
    }
    const fixture = selected.courses[test.course];
    const replay = study
      ? await run(plan, test, fixture, reads.get(test.id)?.batches ?? [], { asOf })
      : await run(plan, test, result, fixture, render, { asOf });
    const { brief, changedCitations, changedContext, issues } = replay;
    briefs.push({ id: test.id, asOf, promptHash: digest(brief), ...brief });
    checks.push({ id: test.id, changedCitations, changedContext, issues: issues ?? [] });
    if (byId)
      entries.push(
        exerciseCase(plan, test, replay, byId.get(test.id), render, grades && grades.get(test.id)),
      );
  }
  return { plan, entries, briefs, checks };
}

function writeBriefs(out, briefs) {
  save(join(out, 'briefs.json'), briefs);
  save(
    join(out, 'answers.json'),
    briefs.map(({ id, promptHash, asOf }) => ({ id, promptHash, asOf, answer: '' })),
  );
}

function writePackets(out, entries) {
  mkdirSync(out, { mode: 0o700 });
  save(
    join(out, 'packets.json'),
    entries.map((r) => r.packet),
  );
  save(
    join(out, 'review.json'),
    entries.map((r) => r.review),
  );
}

export async function offlineCommand(args) {
  const {
    values: v,
    positionals: [command, dir, ...more],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: Object.fromEntries(
      ['out', 'review', 'report', 'data', 'answers', 'reads', 'seed'].map((k) => [
        k,
        { type: 'string' },
      ]),
    ),
  });
  const exercise = !!v.answers;
  const required =
    command === 'study'
      ? ['out', ...['reads', 'seed'].filter((k) => k in v)]
      : command === 'replay'
        ? ['data', 'out']
        : command === 'prepare' || command === 'verify'
          ? [
              ...(command === 'prepare' ? ['out'] : ['review', 'report']),
              ...(exercise ? ['answers', 'data'] : []),
            ]
          : [];
  if (
    !dir ||
    more.length ||
    !required.length ||
    required.some((k) => !v[k]) ||
    Object.keys(v).length !== required.length
  )
    throw Error(usage);
  if (command === 'study') {
    const data = read(dir);
    const { plan, courses } = selectPlan(data, v.seed ?? 'teaching-v1');
    const asOf = localDate();
    const workspaceReads = v.reads ? read(v.reads) : [];
    const reads = readBatches(workspaceReads, new Set(plan.cases.map((t) => t.id)));
    const run = await createStudyTurn();
    const briefs = [];
    for (const test of plan.cases) {
      const { brief } = await run(
        plan,
        test,
        courses[test.course],
        reads.get(test.id)?.batches ?? [],
        { asOf },
      );
      briefs.push({ id: test.id, asOf, promptHash: digest(brief), ...brief });
    }
    mkdirSync(v.out, { mode: 0o700 });
    save(join(v.out, 'plan.json'), { ...plan, mode: 'codex-study', asOf, workspaceReads });
    writeBriefs(v.out, briefs);
    return { ...offline, kind: 'codex-study', prepared: briefs.length };
  }
  if (command === 'replay') {
    const { briefs, checks } = await exercises(dir, read(v.data));
    mkdirSync(v.out, { mode: 0o700 });
    writeBriefs(v.out, briefs);
    const needsReview = checks
      .filter((r) => r.issues.length || r.changedCitations?.length || r.changedContext?.length)
      .map((r) => r.id);
    const summary = {
      ...offline,
      kind: 'context-replay',
      count: checks.length,
      replayed: briefs.length,
      needsReview,
    };
    save(join(v.out, 'replay.json'), { ...summary, checks });
    return summary;
  }
  const grades = command === 'verify' ? read(v.review) : undefined;
  if (exercise) {
    const { plan, entries } = await exercises(dir, read(v.data), read(v.answers), grades);
    if (command === 'prepare') {
      writePackets(v.out, entries);
      return { ...offline, kind: 'codex-text', prepared: entries.length, count: plan.cases.length };
    }
    const cases = entries.map((r) => r.verdict);
    const passed = cases.filter((r) => r.passed).length;
    const summary = {
      ...offline,
      kind: 'codex-text',
      passed,
      count: plan.cases.length,
      allTextPassed: passed === plan.cases.length,
      videoVerified: false,
    };
    save(v.report, { ...summary, cases });
    return summary;
  }
  if (command === 'prepare') {
    const { plan, results } = readCapture(dir);
    if (plan.mode === 'codex-study') throw Error(usage);
    const entries = plan.cases.flatMap((t) =>
      results.has(t.id) ? [reviewPacket(plan, t, results.get(t.id))] : [],
    );
    writePackets(v.out, entries);
    return { ...offline, kind: 'recording', prepared: entries.length, count: plan.cases.length };
  }
  const report = await verifyArchive(dir, grades);
  save(v.report, report);
  const { kind, count, captured, passed, archiveComplete, missingRecordings } = report;
  return { ...offline, kind, count, captured, passed, archiveComplete, missingRecordings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const summary = await offlineCommand(process.argv.slice(2));
    console.log(JSON.stringify(summary));
    if (
      summary.archiveComplete === false ||
      summary.allTextPassed === false ||
      summary.needsReview?.length
    )
      process.exitCode = 1;
  } catch (error) {
    console.error(
      error.code === 'EEXIST'
        ? 'Output exists. Choose a fresh path.'
        : error.message === usage
          ? usage
          : 'Offline review stopped. Check flags, input, review bindings, clip files and FFmpeg.',
    );
    process.exitCode = 1;
  }
}
