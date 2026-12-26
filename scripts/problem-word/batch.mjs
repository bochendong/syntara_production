import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile, appendFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { markdown } from './report.mjs';

const snapshot = new URL(
  '../../apps/native/src/data/snapshots/production-problem-bank.v1.json',
  import.meta.url,
);
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const readJSON = async (path) => JSON.parse(await readFile(path, 'utf8'));

// Continue exactly the candidates in a prior report. A new/changed question
// must be selected explicitly or included in another preflight.
export function pendingJobs(jobs, previous) {
  const versions = new Map(
    previous.results.filter((r) => r.status === 'candidate').map((r) => [r.id, r.version]),
  );
  const pending = jobs.filter((j) => versions.has(j.problem.id));
  if (!pending.length) throw Error('所选范围没有待审题。');
  if (pending.some((j) => j.version !== versions.get(j.problem.id)))
    throw Error('待审题内容已变化，请重新预检。');
  return pending;
}

export function select(source, { course, ids = [] } = {}) {
  const { problems, courses } = source;
  const names = new Map();
  let sourceId;
  if (source.format === 'syntara-native-problem-snapshot') {
    if (
      source.schemaVersion !== 1 ||
      !source.snapshotId ||
      source.integrity?.algorithm !== 'sha256' ||
      source.integrity.value !== digest({ courses, problems })
    )
      throw Error('题库快照版本或校验值无效。');
    sourceId = source.snapshotId;
    for (const c of courses) {
      if (names.has(c.id) || problems.filter((p) => p.courseId === c.id).length !== c.problemCount)
        throw Error('课程编号或题量不一致。');
      names.set(c.id, c.courseCode || c.id);
    }
  } else if (
    source.courseId &&
    source.complete === true &&
    Array.isArray(source.problemIds) &&
    source.problemIds.length === problems.length &&
    new Set(source.problemIds).size === problems.length &&
    problems.every((p) => source.problemIds.includes(p.id))
  ) {
    sourceId = source.courseId + '@' + source.serverTime;
    names.set(source.courseId, source.courseCode || source.courseId);
  } else throw Error('需要平台快照或完整的单课同步数据，不能使用增量或截断的题库。');
  const seen = new Set();
  const selected = new Set(ids);
  const jobs = [];
  for (const [index, problem] of problems.entries()) {
    const { id, courseId } = problem;
    const name = names.get(courseId);
    if (typeof id !== 'string' || !id.trim() || seen.has(id) || !name || typeof name !== 'string')
      throw Error('题目编号重复或课程无效，无法安全关联结果。');
    seen.add(id);
    if (course && course !== name && course !== courseId) continue;
    if (selected.size && !selected.has(id)) continue;
    const key =
      String(index + 1).padStart(5, '0') + '-' + name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    jobs.push({ problem, key, course: name, version: digest([name, problem]) });
  }
  if (!jobs.length || (selected.size && selected.size !== jobs.length))
    throw Error('找不到所选课程或题目。');
  return { jobs, sourceId };
}

// A worker never writes files. Discard its entire result on crash/timeout,
// replacing only that worker so that late messages cannot reach another job.
async function runOne(worker, job) {
  const abort = new AbortController();
  const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(65000)]);
  try {
    worker.postMessage(job);
    return await Promise.race([
      once(worker, 'message', { signal }).then(([r]) => r),
      once(worker, 'exit', { signal }).then(() => {
        throw Error('Worker exited');
      }),
    ]);
  } finally {
    abort.abort();
  }
}
async function save(out, key, files) {
  const student = 'students/' + key + '.docx';
  const pending = join(out, '.pending', key);
  await writeFile(pending, files.student, { flag: 'wx' });
  const paths = { student };
  if (files.book) {
    const dir = 'private/' + key;
    await mkdir(join(out, dir));
    paths.native = dir + '/question.docx';
    paths.activities = dir + '/activities.json';
    await writeFile(join(out, paths.native), files.native);
    await writeFile(join(out, paths.activities), JSON.stringify(files.book, null, 2));
  }
  await rename(pending, join(out, student));
  return paths;
}

export async function runBatch({
  input = snapshot,
  mode = 'audit',
  out,
  workers = 4,
  course,
  ids,
  reviews = [],
  config,
  pendingFrom,
}) {
  if (
    !['agent', 'audit', 'reviewed'].includes(mode) ||
    !Number.isInteger(workers) ||
    workers < 1 ||
    workers > 16
  )
    throw Error('请指定 audit、agent 或 reviewed 模式，并发数须在 1 至 16 之间。');
  if (mode === 'agent' && (!config?.apiKey || !config.modelId)) throw Error('未配置平台审题模型。');
  const { sourceId, jobs: selected } = select(await readJSON(input), { course, ids });
  const prior = pendingFrom ? await readJSON(pendingFrom) : null;
  if (pendingFrom && prior?.sourceId !== sourceId) throw Error('待审报告与当前数据来源不一致。');
  const jobs = prior ? pendingJobs(selected, prior) : selected;
  if (mode === 'reviewed' && !reviews.length) throw Error('审题记录为空。');
  const decisions = new Map(reviews.map((r) => [r.id, r]));
  if (decisions.size !== reviews.length) throw Error('审题记录有重复题号。');
  out = resolve(out);
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out, { mode: 0o700 });
  if (mode !== 'audit')
    for (const dir of ['students', 'private', '.pending']) await mkdir(join(out, dir));
  const results = [];
  const log = join(out, 'progress.jsonl');
  let pendingLog = Promise.resolve();
  let cursor = 0;
  async function lane(slot) {
    let worker;
    try {
      while (cursor < jobs.length) {
        const i = cursor++;
        const { problem, version, key, course } = jobs[i];
        const { id, type, title } = problem;
        const job = { problem, version, course, review: decisions.get(id) };
        let result;
        try {
          worker ??= new Worker(new URL('./worker.mjs', import.meta.url), {
            workerData: { mode, config },
          });
          result = await runOne(worker, job);
        } catch {
          await worker?.terminate();
          worker = undefined;
          result = {
            status: 'failed',
            stage: 'worker',
            code: 'worker_failed',
            reason: '执行线程异常或处理超时。',
            action: '检查运行环境后单题重试。',
          };
        }
        const { files, ...info } = result;
        const row = { id, key, course, type, title, version, worker: slot, ...info };
        if (files) {
          try {
            row.files = await save(out, key, files);
          } catch {
            Object.assign(row, {
              status: 'failed',
              stage: 'save',
              code: 'save_failed',
              reason: '文件保存失败。',
              action: '检查剩余空间和目录权限后重试。',
            });
          }
        }
        results[i] = row;
        pendingLog = pendingLog.then(() => appendFile(log, JSON.stringify(row) + '\n'));
        await pendingLog;
      }
    } finally {
      await worker?.terminate();
    }
  }
  const count = Math.min(workers, jobs.length);
  await Promise.all(Array.from({ length: count }, (_, i) => lane(i + 1)));
  const totals = { candidate: 0, converted: 0, stopped: 0, failed: 0 };
  for (const row of results) totals[row.status]++;
  const report = { sourceId, mode, model: config?.modelId, workers: count, totals, results };
  await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  await writeFile(join(out, 'report.md'), markdown(report));
  const template = await readFile(new URL('./report.html', import.meta.url), 'utf8');
  const data = JSON.stringify(report).replaceAll('<', '\\u003c');
  await writeFile(
    join(out, 'report.html'),
    template.replace('REPORT_DATA', () => data),
  );
  return report;
}
