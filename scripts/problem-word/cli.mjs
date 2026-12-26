import { parseArgs } from 'node:util';
import { runBatch, readJSON } from './batch.mjs';

const { values } = parseArgs({
  options: {
    input: { type: 'string' },
    out: { type: 'string' },
    course: { type: 'string' },
    id: { type: 'string', multiple: true },
    mode: { type: 'string', default: 'audit' },
    workers: { type: 'string', default: '4' },
    reviews: { type: 'string' },
    'pending-from': { type: 'string' },
  },
});
try {
  const { mode, course, input, id: ids } = values;
  if ((mode === 'reviewed') !== !!values.reviews)
    throw Error('--reviews 与 --mode reviewed 必须同时指定。');
  const out = values.out ?? 'outputs/problem-word/' + mode + '-' + Date.now();
  let config;
  if (mode === 'agent') {
    const { platform } = await import('./review.mjs');
    const { getSystemLLMRuntimeConfig } = await platform.import(
      '../../lib/server/system-llm-config.ts',
    );
    const { modelId, baseUrl, apiKey } = await getSystemLLMRuntimeConfig();
    config = { modelId, baseUrl, apiKey };
  }
  const reviews = values.reviews ? await readJSON(values.reviews) : [];
  const report = await runBatch({
    input,
    out,
    ids,
    course,
    mode,
    config,
    reviews,
    pendingFrom: values['pending-from'],
    workers: Number(values.workers),
  });
  console.log(JSON.stringify({ out, mode, workers: report.workers, ...report.totals }));
  if (report.totals.failed) process.exitCode = 1;
} catch (error) {
  console.error(error.code === 'EEXIST' ? '输出目录已存在，请指定新的目录。' : error.message);
  process.exitCode = 1;
}
