#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {
  assess,
  compareAudits,
  containsExcluded,
  digest,
  meter,
  reviewForm,
  selectPlan,
  summarize,
  videoSkipReason,
} from './assessment.mjs';
import { createRenderCheck } from './check-render.mjs';
import { renderReport } from './report.mjs';
import { auditLecture } from './lecture-audit.mjs';
import { createReplay, localServer } from './native-replay.mjs';
import { captureLecture } from './lecture-replay.mjs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, value) =>
  writeFileSync(path, Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
const print = (value) => process.stdout.write(JSON.stringify(value) + '\n');
const resultPath = (dir, id) => join(dir, 'case-' + id + '.json');
const videoPath = (dir, id) => join(dir, 'clip-' + id + '.mp4');
const usage =
  'pnpm eval:teaching plan DATA [--seed SEED] | run DATA --out NEW_DIR [--seed SEED] (--answers RECORDS | --live --max-usd N) | verify DIR [--review PATH] [--report PATH] [--html FILE.html] | compare OLD_DIR NEW_DIR [--report FILE]';

async function makeVideo(dir, test, answer) {
  const { id, question, video: mode } = test;
  const { generateChatVideo } = await captureLecture(join(dir, 'capture-' + id));
  let clip;
  try {
    clip = await generateChatVideo(
      { question, reply: answer, mode },
      'local-audit',
      null,
      AbortSignal.timeout(365000),
    );
    save(videoPath(dir, id), Buffer.from(clip.dataBase64, 'base64'));
    const audit = auditLecture(clip, { framesDir: join(dir, 'frames-' + id) });
    return {
      mode,
      title: clip.title,
      timeline: clip.timeline,
      seconds: clip.seconds,
      usage: clip.usage,
      audit,
    };
  } catch (error) {
    return {
      mode,
      error: clip ? 'media-check' : 'generation',
      usage: clip?.usage ?? error.usage ?? null,
    };
  }
}

async function collect({ courses, plan }, dir, records, stopAt) {
  mkdirSync(dir, { mode: 0o700 });
  save(join(dir, 'plan.json'), plan);
  const results = new Map();
  const planHash = digest(plan);
  const review = [];
  let spent = 0;
  const run = records ? null : await localServer();
  const replay = records ? null : await createReplay();
  for (const test of plan.cases) {
    if (!records && spent >= stopAt) break;
    let result;
    if (records) {
      const record = records.find((r) => r.id === test.id);
      if (record?.question !== test.question || typeof record.answer !== 'string')
        throw Error('Missing or mismatched recorded question: ' + test.id);
      result = {
        answer: record.answer,
        calls: record.calls ?? [],
        evidence: record.evidence ?? {},
        error: record.error,
      };
    } else {
      result = await replay(test, courses[test.course], async (payload, calls, headers) => {
        const prior = calls.length ? meter(calls).totalUsd : 0;
        if (prior === null || spent + prior >= stopAt)
          throw Object.assign(Error('Limit'), { code: 'LIMIT' });
        // Exclusion canaries are local checks, never model input.
        if (containsExcluded([payload, courses[test.course].rules], plan.neverExpose))
          throw Object.assign(Error('Private context'), { code: 'EXCLUDED' });
        return run(payload, courses[test.course].rules, headers);
      });
      if (test.video && !result.error) {
        // Encoding can outlive a command session. Preserve the known text
        // counters even if the process is interrupted while making the clip.
        const text = meter(result.calls);
        save(join(dir, 'text-' + test.id + '.json'), { id: test.id, planHash, usage: text });
        const blocked = videoSkipReason(test, result, plan, spent, text);
        if (blocked) result.error = blocked;
        else result.video = await makeVideo(dir, test, result.answer);
      }
    }
    result = { ...result, id: test.id, question: test.question, planHash };
    save(resultPath(dir, test.id), result);
    results.set(test.id, result);
    const { issues, usage } = assess(test, result, plan.neverExpose);
    review.push(reviewForm(plan, test, result));
    print({ id: test.id, issues, usage });
    if (!records && !usage.complete) break;
    spent += usage.totalUsd ?? 0;
  }
  save(join(dir, 'review.json'), review);
  const report = summarize(plan, results, []);
  save(join(dir, 'initial.json'), report);
  const failed = report.cases.filter((c) =>
    c.issues.some((i) => i !== 'missing-or-outdated-review'),
  ).length;
  print({
    collected: results.size,
    automaticFailures: failed,
    pendingReview: review.length,
    totals: report.totals,
  });
  if (failed || results.size !== plan.cases.length) process.exitCode = 1;
}

async function verify(dir, reviewFile, htmlName) {
  const checkRender = await createRenderCheck();
  const plan = read(join(dir, 'plan.json'));
  const reviews = read(reviewFile ?? join(dir, 'review.json'));
  const results = new Map();
  for (const test of plan.cases) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(test.id)) throw Error('Invalid case ID');
    const path = resultPath(dir, test.id);
    if (!existsSync(path)) continue;
    const result = read(path);
    if (
      result.planHash !== digest(plan) ||
      result.question !== test.question ||
      result.id !== test.id
    )
      throw Error('Plan changed after collection.');
    if (test.video && result.video?.audit) {
      const clip = videoPath(dir, test.id);
      if (
        !existsSync(clip) ||
        createHash('sha256').update(readFileSync(clip)).digest('hex') !== result.video.audit.sha256
      )
        throw Error('Missing or changed video: ' + test.id);
    }
    results.set(test.id, result);
  }
  const report = summarize(plan, results, reviews, checkRender);
  if (htmlName) {
    if (!/^[a-zA-Z0-9_-]+\.html$/.test(htmlName)) throw Error('Invalid HTML filename.');
    save(join(dir, htmlName), Buffer.from(renderReport(plan, report, results, reviews)));
  }
  return { report, plan, reviews };
}

async function main() {
  const {
    values: v,
    positionals: [command, path, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      seed: { type: 'string', default: 'teaching-v1' },
      live: { type: 'boolean' },
      out: { type: 'string' },
      answers: { type: 'string' },
      'max-usd': { type: 'string' },
      report: { type: 'string' },
      html: { type: 'string' },
      review: { type: 'string' },
    },
  });
  if (command === 'compare') {
    if (!path || extra.length !== 1 || Object.keys(v).some((k) => !['seed', 'report'].includes(k)))
      throw Error(usage);
    const reviewed = (dir) => {
      const file = join(dir, 'reviewed.json');
      if (!existsSync(file)) throw Error('Missing reviewed.json. Finish both reviews first.');
      return verify(dir, file);
    };
    const comparison = compareAudits(await reviewed(path), await reviewed(extra[0]));
    if (v.report) save(v.report, comparison);
    print(comparison);
    if (!comparison.after.complete) process.exitCode = 1;
    return;
  }
  if (!path || extra.length) throw Error(usage);
  if (command === 'verify') {
    const { report } = await verify(path, v.review, v.html);
    if (v.report) save(v.report, report);
    print(report);
    if (!report.complete) process.exitCode = 1;
    return;
  }
  const selection = selectPlan(read(path), v.seed);
  if (command === 'plan') {
    const { cases, datasetHash } = selection.plan;
    print({
      seed: v.seed,
      datasetHash,
      cases: cases.map(({ id, group, origin, video, responseStrength }) => ({
        id,
        group,
        origin,
        video,
        responseStrength,
      })),
    });
    return;
  }
  const limit = Number(v['max-usd']);
  if (
    command !== 'run' ||
    !v.out ||
    Boolean(v.live) === Boolean(v.answers) ||
    (v.live && !(Number.isFinite(limit) && limit > 0))
  )
    throw Error(usage);
  const records = v.answers ? read(v.answers) : null;
  if (
    v.answers &&
    (!Array.isArray(records) || new Set(records.map((r) => r.id)).size !== records.length)
  )
    throw Error('Invalid records.');
  selection.plan.mode = records ? 'recorded' : 'local';
  if (!records) {
    selection.plan.stopAtUsd = limit;
    selection.plan.defaultAccess = 'confirm';
    selection.plan.model = process.env.DEFAULT_MODEL;
  }
  await collect(selection, resolve(v.out), records, limit);
}

main().catch((error) => {
  // Never dump provider responses or course contents to the terminal.
  const safe =
    /^(pnpm |Use an isolated|Invalid dataset fields|Unknown course|Insufficient cases|Questions and |Missing or |Plan changed|Invalid case ID|Invalid HTML|Invalid records)/.test(
      error.message,
    );
  print({
    error: safe
      ? error.message
      : error.code === 'EEXIST'
        ? 'Output already exists. Use a new directory.'
        : 'Audit failed. Check input, isolated environment and dependencies.',
  });
  process.exitCode = 1;
});
