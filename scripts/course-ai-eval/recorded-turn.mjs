// Re-run only the native client against an in-memory course. The saved tool
// requests and final text are inputs. No model is asked to choose or answer.
import { createJiti } from 'jiti';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { assess, assessAnswer, citedSources, containsExcluded, digest } from './assessment.mjs';
import { createReplay } from './native-replay.mjs';

const load = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});

// Include *uncited* excerpts for local relevance review. Never copy handles,
// account IDs, edit metadata, or base64 attachments into a review packet.
export function reviewContext(evidence = {}) {
  const rows = (items = [], prefix, fallback) =>
    items.map((item, i) => ({
      number: prefix + (i + 1),
      folder: item.folder ?? fallback,
      title: item.title,
      kind: item.kind,
      body: item.content ?? item.text,
      unavailable: !!item.unavailable,
      directory: !!(item.location?.list || item.location?.overview),
    }));
  return {
    notes: rows(evidence.notes, '', '讲义'),
    memories: rows(evidence.memories, 'm', '记忆'),
    results: rows(evidence.results, 'w'),
    reads: evidence.reads?.map((batch) =>
      batch.map(({ folder, query, related, list, overview, offset, page }) => ({
        folder,
        query,
        related,
        list,
        overview,
        offset,
        page,
      })),
    ),
    loads: evidence.loads?.length,
    localReads: evidence.localReads?.length,
    files: evidence.files?.length,
    proposals: evidence.proposals,
  };
}

// Unknown reads are not an empty read log. A recorded response must show
// one round trip per workspace batch and one final answer.
export function completeTrace(record) {
  const e = record?.evidence;
  return (
    ['notes', 'memories', 'results', 'reads', 'loads', 'proposals'].every((k) =>
      Array.isArray(e?.[k]),
    ) &&
    e.reads.length <= 5 &&
    e.reads.every((batch) => Array.isArray(batch) && batch.length > 0 && batch.length <= 4) &&
    Array.isArray(record.calls) &&
    record.calls.length === e.reads.length + 1
  );
}

export async function createStudyTurn() {
  const replay = await createReplay();
  const { buildNativeChatSystemPrompt, nativeChatMaterials } = await load.import(
    '../../features/native-ai/server/prompt.ts',
  );
  const { respectContextChoices, createNativeChatTools } = await load.import(
    '../../features/native-ai/server/tools.ts',
  );
  return async function studyTurn(plan, test, fixture, reads = [], options = {}, echo = 'offline') {
    if (!Array.isArray(reads) || reads.length > 5) throw Error('Invalid number of reads.');
    const courseRules = test.scope === 'general' ? [] : fixture.rules;
    const rules = (courseRules ?? []).map((content) => ({ content }));
    let brief;
    const result = await replay(
      test,
      fixture,
      async (payload, turns) => {
        if (turns.length > reads.length) throw Error('Unexpected turn.');
        if (containsExcluded([payload, rules], plan.neverExpose))
          throw Object.assign(Error('Excluded input.'), { code: 'EXCLUDED' });
        const batch = reads[turns.length];
        const input = respectContextChoices(payload);
        const proposals = { actions: [], problemSelection: null };
        const tool = createNativeChatTools(input, proposals).read_workspace;
        if (batch !== undefined) {
          // Run the same read-only permission and request validation as the
          // server. Never pass an operation or an inaccessible folder through.
          if (!tool) throw Error('Workspace reads unavailable.');
          const request = tool.inputSchema.parse({ requests: batch });
          await tool.execute(request);
          if (!isDeepStrictEqual(proposals.reads, batch))
            throw Error('A workspace request was dropped or changed.');
        } else {
          // A blind Codex exercise gets the current prompt and learner inputs
          // but no original answer, assessment rubric, grade or usage fields.
          const workspace = input.context.workspace;
          brief = {
            system: buildNativeChatSystemPrompt(input, rules),
            messages: input.messages.map(({ role, text }) => ({ role, text })),
            earlier: workspace?.earlier,
            materials: JSON.parse(nativeChatMaterials(input) || '{}'),
            workspace: workspace?.results?.map(
              ({ folder, title, text, location, unavailable }, i) => ({
                citation:
                  unavailable || location?.list || location?.overview
                    ? undefined
                    : '[^w' + (i + 1) + ']',
                folder,
                title,
                text,
                unavailable,
                handle: location?.id,
                nextOffset: location?.nextOffset,
              }),
            ),
          };
        }
        const done = {
          assistantMessage: {
            text: batch ? '正在查阅课程工作空间…' : echo,
            metadata: batch ? { workspaceReads: batch } : {},
          },
        };
        return 'event: done\ndata: ' + JSON.stringify(done) + '\n\n';
      },
      options,
    );
    if (
      result.error ||
      !brief ||
      result.answer !== echo ||
      result.calls.length !== reads.length + 1 ||
      !isDeepStrictEqual(result.evidence.reads, reads)
    )
      throw Error('Could not reproduce the recorded tool sequence.');
    if (containsExcluded([brief, result.evidence], plan.neverExpose))
      throw Error('Excluded context.');
    return { brief, evidence: result.evidence, courseRules };
  };
}

export async function createRecordedTurn() {
  const study = await createStudyTurn();
  return async function recordedTurn(plan, test, record, fixture, render, options = {}) {
    if (
      test.id !== record.id ||
      record.question !== test.question ||
      record.planHash !== digest(plan)
    )
      throw Error('Plan changed after collection.');
    const reads = record.evidence?.reads;
    if (!completeTrace(record) || !record.answer?.trim() || record.error)
      throw Error('This capture does not contain a complete, replayable sequence.');
    if (containsExcluded([record.evidence, record.answer], plan.neverExpose))
      throw Error('Excluded recording.');
    const result = await study(plan, test, fixture, reads, options, record.answer);
    // Only the context changes. Historical usage belongs to the archive.
    const updated = { answer: record.answer, evidence: result.evidence };
    const { issues, citations } = assessAnswer(test, updated, plan.neverExpose);
    const archive = assess(test, record, plan.neverExpose);
    const prior = citedSources(record, archive.citations);
    const current = citedSources(updated, citations);
    const changedCitations = [...new Set([...Object.keys(prior), ...Object.keys(current)])].filter(
      (key) => digest(prior[key] ?? null) !== digest(current[key] ?? null),
    );
    const context = reviewContext(result.evidence);
    const old = reviewContext(record.evidence);
    const changedContext = ['notes', 'memories', 'results', 'reads'].filter(
      (key) => !isDeepStrictEqual(context[key], old[key]),
    );
    return {
      ...result,
      context,
      changedCitations,
      changedContext,
      issues: [
        ...archive.issues.map((issue) => 'recorded-' + issue),
        ...issues,
        ...render(updated, citations),
      ],
    };
  };
}
