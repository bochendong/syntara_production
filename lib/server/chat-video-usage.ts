import { estimateOpenAITextUsageBaseCostUsd } from '../utils/openai-pricing';
import { modelId } from './chat-video-model';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

// Responses/Realtime and Chat Completions use different counter names. Only return
// whitelisted aggregates, never the raw provider responses, transcript or program.
function summarize(model: string, attempts: number, rows: unknown[]) {
  function sum(get: (row: Record<string, unknown>) => unknown) {
    if (rows.length !== attempts || !attempts) return null;
    let total = 0;
    for (const row of rows) {
      const n = get(record(row));
      if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return null;
      total += n;
    }
    return total;
  }
  const inputTokens = sum((r) => r.input_tokens ?? r.prompt_tokens);
  const outputTokens = sum((r) => r.output_tokens ?? r.completion_tokens);
  const cachedInputTokens = sum(
    (r) =>
      record(r.input_tokens_details ?? r.input_token_details ?? r.prompt_tokens_details)
        .cached_tokens,
  );
  const audioOutputTokens = sum(
    (r) =>
      record(r.output_token_details ?? r.output_tokens_details ?? r.completion_tokens_details)
        .audio_tokens,
  );
  let estimatedBaseUsd: number | null = attempts === 0 ? 0 : null;
  if (
    inputTokens != null &&
    outputTokens != null &&
    cachedInputTokens != null &&
    cachedInputTokens <= inputTokens
  ) {
    if (model === modelId)
      estimatedBaseUsd = estimateOpenAITextUsageBaseCostUsd({
        modelId: model,
        inputTokens,
        outputTokens,
        cachedInputTokens,
      });
    // Realtime receives text only. Output totals already contain the audio tokens.
    // 2026-12-28 https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini
    if (
      model === 'gpt-realtime-2.1-mini' &&
      audioOutputTokens != null &&
      audioOutputTokens <= outputTokens
    ) {
      estimatedBaseUsd =
        ((inputTokens - cachedInputTokens) * 0.6 +
          cachedInputTokens * 0.06 +
          (outputTokens - audioOutputTokens) * 2.4 +
          audioOutputTokens * 20) /
        1_000_000;
    }
  }
  return {
    model,
    attempts,
    reported: rows.length,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    audioOutputTokens,
    estimatedBaseUsd,
  };
}

export function videoUsage(
  storyboardUsage: unknown,
  speechModel: string,
  speechAttempts: number,
  speechUsage: unknown[],
) {
  const storyboard = summarize(modelId, 1, storyboardUsage ? [storyboardUsage] : []);
  const narration = summarize(speechModel, speechAttempts, speechUsage);
  return {
    attempts: 1 + speechAttempts,
    storyboard,
    narration,
    estimatedBaseUsd:
      storyboard.estimatedBaseUsd == null || narration.estimatedBaseUsd == null
        ? null
        : storyboard.estimatedBaseUsd + narration.estimatedBaseUsd,
  };
}
