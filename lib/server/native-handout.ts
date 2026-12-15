import OpenAI from 'openai';
import {
  modelId,
  requestHandoutModel,
  parseHandoutModel,
  type HandoutInput,
} from './handout-model';
import { getSystemLLMRuntimeConfig } from '@/lib/server/system-llm-config';
import { proxyFetch } from '@/lib/server/proxy-fetch';
import { assertUserHasCredits } from '@/lib/server/credits';
import { recordLLMUsage } from '@/lib/server/llm-usage';

export class HandoutGenerationError extends Error {}

export async function organizeHandoutBatch(
  batch: HandoutInput,
  userId: string,
  courseId: string,
  signal: AbortSignal,
) {
  const config = await getSystemLLMRuntimeConfig();
  if (!config.apiKey)
    throw new HandoutGenerationError('平台还没有配置 AI 服务，可在文件菜单中使用模板排版。');
  try {
    await assertUserHasCredits(userId);
  } catch {
    throw new HandoutGenerationError('暂时无法使用云端 AI，请检查账号额度或稍后重试。');
  }
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
    fetch: proxyFetch as typeof fetch,
    timeout: 135000,
    maxRetries: 0,
  });
  const result = await requestHandoutModel(client, batch, signal);
  if (result.usage) {
    const design =
      'proposal' in batch && 'task' in batch.proposal ? batch.proposal.task : undefined;
    await recordLLMUsage({
      userId,
      courseId,
      route: '/api/native/v1/workspace-files',
      source: 'native-handout',
      providerId: config.providerId,
      modelId,
      modelString: 'openai:' + modelId,
      inputTokens: result.usage.input_tokens,
      outputTokens: result.usage.output_tokens,
      cachedInputTokens: result.usage.input_tokens_details?.cached_tokens,
      operationCode: 'native_handout',
      serviceLabel:
        design === 'make'
          ? 'proposal' in batch && 'printOnly' in batch.proposal && batch.proposal.printOnly
            ? 'AI 制作静态插图'
            : 'AI 制作原创互动'
          : design
            ? 'AI 规划整讲'
            : 'proposal' in batch
              ? 'AI 修改讲义'
              : 'AI 整理讲义',
      requestContent: design
        ? { task: 'paper-' + design }
        : 'proposal' in batch
          ? { task: 'paper-proposal' }
          : { paragraphs: batch.blocks.length },
      responseContent: { status: result.status },
      skipCreditCharge: !result.output_text?.trim(),
    });
  }
  if (result.status !== 'completed' || !result.output_text)
    throw new HandoutGenerationError('AI 未能完成本节，请按章节拆分后重试。');
  return parseHandoutModel(batch, result.output_text);
}
