import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { '@': root }, fsCache: false });

// Skip the platform, database and billing wrapper. Exercise the installed Responses
// adapter's max_output_tokens -> length mapping with an in-memory transport.
const wrapper = jiti.resolve('@/lib/ai/llm');
jiti.cache[wrapper] = {
  loaded: true,
  exports: { callLLM: (options) => generateText({ ...options, maxRetries: 0 }) },
};
const { llmExtractProblemDraftsFromOpenAIFile: extract } = await jiti.import(
  '@/lib/server/notebook-problems/import.core.llm.ts',
);

function run(t, replies, language = 'zh-CN') {
  let count = 0;
  const model = createOpenAI({
    apiKey: 'offline',
    baseURL: 'https://offline.invalid/v1',
    fetch: async () => {
      const reply = replies[count++];
      assert.ok(reply, 'Unexpected model request');
      return Response.json({
        created_at: 1700000000,
        status: reply.truncated ? 'incomplete' : 'completed',
        incomplete_details: reply.truncated ? { reason: 'max_output_tokens' } : null,
        output: [
          {
            id: 'msg-test',
            type: 'message',
            role: 'assistant',
            content: [{ type: 'output_text', text: reply.text, annotations: [] }],
          },
        ],
        usage: { input_tokens: 5, output_tokens: 7 },
      });
    },
  }).responses('offline');
  t.after(() => assert.equal(count, replies.length));
  return extract({
    model,
    source: 'pdf',
    fileId: 'file-offline',
    fileName: 'synthetic.pdf',
    mimeType: 'application/pdf',
    language,
  });
}

const item = { index: 1, topLevelLabel: '1', title: 'Addition' };
const outline = { text: JSON.stringify({ topLevelProblems: [item] }) };
const emptyOutline = { text: '{"topLevelProblems":[]}' };
const answer = (id) => ({
  text: JSON.stringify([
    {
      type: 'choice',
      title: item.title,
      sourceMeta: { scaffoldIndex: 1 },
      publicContent: {
        stem: 'What is 2 + 2?',
        options: [
          { id: 'A', label: '3' },
          { id: 'B', label: '4' },
        ],
      },
      grading: { correctOptionIds: [id] },
    },
  ]),
});

test('a truncated outline fails before JSON repair, fallback or batch generation', async (t) => {
  const text = '{"topLevelProblems":[' + JSON.stringify(item) + ',{"index":2,';
  await assert.rejects(run(t, [{ text, truncated: true }]), /截断.*拆分/);
});

test('a truncated fallback cannot return a repaired prefix of the paper', async (t) => {
  const text = answer('A').text.slice(0, -1);
  await assert.rejects(
    run(t, [emptyOutline, { text, truncated: true }], 'en-US'),
    /truncated.*split/i,
  );
});

test('a complete fallback is still available for an unusable outline', async (t) => {
  const result = await run(t, [emptyOutline, answer('B')]);
  assert.deepEqual(result.drafts[0].grading.correctOptionIds, ['B']);
});

test('a length-limited batch retries even when the draft count and JSON look complete', async (t) => {
  const result = await run(t, [outline, { ...answer('A'), truncated: true }, answer('B')]);
  assert.equal(result.drafts.length, 1);
  assert.deepEqual(result.drafts[0].grading.correctOptionIds, ['B']);
  assert.equal(result.usage.outputTokens, 21);
});

test('a second truncated batch fails the entire import without a third attempt', async (t) => {
  const limited = { ...answer('A'), truncated: true };
  await assert.rejects(run(t, [outline, limited, limited]), /截断.*拆分/);
});
