import { parentPort, workerData } from 'node:worker_threads';
import { buildDocuments } from './document.mjs';
import { prepare } from './content.mjs';
import { checkVerdict, preflight, reviewWithModel, Stop } from './review.mjs';

export async function processProblem({ problem, course, review, version }, mode, reviewer) {
  let stage = 'preflight';
  try {
    const source = preflight(problem);
    const plan = prepare(source.prompt);
    if (mode === 'audit') return { status: 'candidate', stage };
    stage = 'review';
    let basis;
    if (mode === 'agent') basis = await reviewer(source.prompt);
    else {
      if (!review) return { status: 'candidate', stage };
      if (review.version !== version)
        throw new Stop(
          'no_review',
          '缺少与当前版本一致的审题记录。',
          '核对当前题面并记录审题结论。',
        );
      basis = checkVerdict(review.verdict);
    }
    stage = 'word';
    const files = await buildDocuments(course, plan, source, problem.id);
    return { status: 'converted', stage, basis, files };
  } catch (error) {
    if (error instanceof Stop) return { status: 'stopped', stage, ...error.issue };
    return {
      status: 'failed',
      stage,
      code: stage + '_failed',
      reason: stage === 'review' ? '审题响应异常、超时或格式无效。' : '处理本题时发生异常。',
      action: '核对该阶段的配置与输入后单题重试。',
    };
  }
}

if (parentPort) {
  const { mode, config } = workerData;
  let reviewer;
  if (mode === 'agent') {
    const { default: OpenAI } = await import('openai');
    const client = new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl, maxRetries: 0 });
    reviewer = (prompt) => reviewWithModel(client, config.modelId, prompt);
  }
  parentPort.on('message', async (job) =>
    parentPort.postMessage(await processProblem(job, mode, reviewer)),
  );
}
