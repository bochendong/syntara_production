import type { LocalCourseWorkspace, LocalStudyMemory } from '../domain/models';
import { normalizeConcept, relatedMemories, topicTag } from '../lib/memory-links';
import type { NativeChatContext } from './types';

const MAX_MEMORIES = 8;
const MAX_HELP_MEMORIES = 3;
const HELP_MEMORY_KINDS = new Set(['solution_help', 'hidden_tests_help']);
const isHelpMemory = (memory: LocalStudyMemory) => HELP_MEMORY_KINDS.has(memory.kind);
const normalize = (value: string) => value.normalize('NFKC').toLowerCase();

export { skipsSavedMemory as skipsMemory } from '../../../../lib/chat/context-opt-out';

export function memoryTitle(memory: LocalStudyMemory) {
  return ((memory.scope === 'public' ? '课程公共资料 · ' : '') + memory.title).slice(0, 300);
}

function literal(term: string) {
  const escaped = term.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
  // "list" in "playlist" is not a match. Keep punctuation in e.g. "empty?".
  const start = /^\w/.test(term) ? '\\b' : '';
  const end = /\w$/.test(term) ? '\\b' : '';
  return new RegExp(start + escaped + end, 'u');
}

const PERSONAL_QUERY =
  /我(?:的|上次|之前|以前|最近|常|在|最|有|记)|错因|薄弱|偏好|学习记忆|\b(?:my|did i|have i|about me)\b/i;
const RECENT_MEMORIES =
  /^(?:(?:请|请你|帮我|我想|我|我在这门课)?(?:最近|有哪些|列出|看看)(?:的|我的?)?(?:几条)?(?:学习)?记忆|(?:你还?)?记得我什么|(?:show (?:me )?(?:my )?)?recent (?:learning )?memories|what do you remember about me)[呢吗。！？?!. ]*$/i;

// An update may only say “已订正”. Keep it alongside the earlier observation,
// without out-ranking an explicitly opened entry or following unrelated IDs.
function includeUpdates(rows: { memory: LocalStudyMemory; refs: string[]; score: number }[]) {
  const originals = new Map(rows.map(({ memory, score }) => ['memory:' + memory.id, score]));
  for (const row of rows) {
    for (const ref of row.refs) {
      const original = originals.get(ref);
      if (original) row.score = Math.max(row.score, Math.min(40, original));
    }
  }
}

// Search the title, concepts and evidence text. Leave the original question,
// raw references and diagnostic notes out of the prompt.
export function memoryMatches(
  candidates: LocalStudyMemory[],
  query: string,
  terms: string[],
  explicit = false,
) {
  const exact = explicit && query.trim() ? literal(normalize(query.trim())) : null;
  const needles = [...new Set(terms)]
    .filter((t) => t.length > 1 && t.length <= 80 && !/^\d/.test(t))
    .sort((a, b) => b.length - a.length)
    .map(literal);
  const preferences =
    /偏好|喜欢.{0,6}(?:讲|方式|方法)|习惯.{0,6}(?:方式|讲)|\bprefer(?:ences?|red)?\b/i.test(query);
  const personal = PERSONAL_QUERY.test(query);
  const recent = RECENT_MEMORIES.test(query) || (explicit && /^(?:最近|recent)$/i.test(query));
  const rows = candidates.map((memory) => {
    const refs = (memory.sourceReferences ?? []).filter((v): v is string => typeof v === 'string');
    const concepts = refs
      .filter((ref) => ref.startsWith('concept:'))
      .map((ref) => ref.slice('concept:'.length));
    return {
      memory,
      refs,
      concepts,
      label: normalize([memory.title, ...concepts].join(' ')),
      body: normalize(memory.text),
      score: preferences && memory.kind === 'preference' ? 8 : 0,
      offset: -1,
      strongest: 0,
    };
  });
  // A body-only topic should beat incidental words repeated in dozens of
  // recent entries. Centre the excerpt on its most informative match.
  for (const needle of needles) {
    const hits = [];
    for (const row of rows) {
      const at = row.body.search(needle);
      const labelled = needle.test(row.label);
      if (at >= 0 || labelled) hits.push({ row, at, labelled });
    }
    const weight = 1 + Math.log((1 + rows.length) / (1 + hits.length));
    for (const { row, at, labelled } of hits) {
      row.score += weight * (labelled ? 4 : 3);
      if (at >= 0 && weight > row.strongest) {
        row.offset = at;
        row.strongest = weight;
      }
    }
  }
  let best = 0;
  for (const row of rows) {
    if (personal && row.memory.scope === 'public') row.score *= 0.25;
    best = Math.max(best, row.score);
  }
  const matches = rows.map(({ memory, refs, concepts, offset, score, label, body }) => {
    // Direct lookup accepts literal short labels like "if", even though
    // automatic context does not treat them as sufficient topical evidence.
    const position = exact ? body.search(exact) : -1;
    const literalHit = position >= 0 || exact?.test(label);
    const topical = score < 0.4 * best ? 0 : (12 * score) / (score + 5);
    if (concepts.length > 6 && (literalHit || topical)) {
      const relevant = new Set(
        concepts.filter((item) => {
          const text = normalize(item);
          return exact?.test(text) || needles.some((term) => term.test(text));
        }),
      );
      concepts.sort((a, b) => Number(relevant.has(b)) - Number(relevant.has(a)));
    }
    return {
      memory,
      refs,
      score: recent ? Number(memory.scope !== 'public') : topical + (literalHit ? 16 : 0),
      offset: position >= 0 ? position : offset,
      concepts: concepts.slice(0, 6).map((item) => item.slice(0, 60)),
    };
  });
  if (explicit && !recent) includeUpdates(matches);
  return matches;
}

export function memoryExcerpt(text: string, offset: number, limit = 1200) {
  if (text.length <= limit) return text;
  const length = limit - 2;
  let start = Math.min(Math.max(0, offset - 400), text.length - length);
  if (/[\uDC00-\uDFFF]/.test(text[start])) start--;
  const body = text.slice(start, start + length).replace(/[\uD800-\uDBFF]$/, '');
  return (start ? '…' : '') + body + (start + body.length < text.length ? '…' : '');
}

const HELP_REQUEST =
  /^(?:我|这道?题)?(?:卡住了?|不会做|没懂|求助)[。！？?! ]*$|^(?:i(?:['’]m| am)? )?(?:stuck|need help)[.!? ]*$|(?:上次|刚才|刚刚|最近).{0,12}(?:参考答案|隐藏测试|求助)/i;

/** 只取与本轮问题有关的记录；学生明确回顾近期记忆时才按时间补充。 */
export function recallMemories(
  candidates: LocalStudyMemory[],
  notes: NativeChatContext['notes'],
  terms: string[],
  focus?: {
    memoryId?: string;
    problem?: LocalCourseWorkspace['problems'][number];
    conversationId?: string;
    question?: string;
    followUp?: boolean;
  },
): NativeChatContext['memories'] {
  const sections = new Set(notes.map((note) => `section:${note.id.split('#')[0]}`));
  const notebooks = new Set(notes.flatMap((note) => (note.notebookId ? [note.notebookId] : [])));
  const concepts = new Set(
    focus?.problem?.tags.filter(topicTag).map((tag) => 'concept:' + normalizeConcept(tag)),
  );
  const selected = focus?.memoryId ? candidates.find((m) => m.id === focus.memoryId) : undefined;
  const neighbours = new Set(
    selected
      ? relatedMemories(selected, candidates)
          .slice(0, 4)
          .map((link) => link.memory.id)
      : [],
  );
  const question = focus?.question?.trim() ?? '';
  const matches = memoryMatches(candidates, question, terms);
  const followUp = focus?.question == null || focus?.followUp;
  const browsing = focus?.question == null && !terms.length && Boolean(selected || focus?.problem);
  const help =
    !focus?.problem && HELP_REQUEST.test(question)
      ? candidates.filter(isHelpMemory).sort((a, b) => b.updatedAt - a.updatedAt)[0]
      : undefined;
  const scored = matches.map(({ memory, score, offset, concepts: labels, refs }) => {
    let value = score + (selected === memory ? 60 : neighbours.has(memory.id) ? 8 : 0);
    if (focus?.problem && refs.includes('problem:' + focus.problem.id)) value += 14;
    if (concepts.size && refs.some((ref) => concepts.has(normalizeConcept(ref)))) value += 4;
    if (refs.some((ref) => sections.has(ref))) value += 6;
    if (memory === help) value += 1;
    if (value || followUp) {
      if (focus?.conversationId && memory.conversationId === focus.conversationId) value += 2;
      if (memory.notebookId && notebooks.has(memory.notebookId)) value += 3;
    }
    return { memory, score: value, offset, labels, refs };
  });
  includeUpdates(scored);
  let helpCount = 0;
  return scored
    .filter(({ score, memory }) => score > 0 || (browsing && memory.scope !== 'public'))
    .sort(
      (left, right) => right.score - left.score || right.memory.updatedAt - left.memory.updatedAt,
    )
    .filter(({ memory }) => !isHelpMemory(memory) || ++helpCount <= MAX_HELP_MEMORIES)
    .slice(0, MAX_MEMORIES)
    .map(({ memory, offset, labels }) => ({
      id: memory.id,
      kind: memory.kind.slice(0, 80),
      title: memoryTitle(memory),
      text: memoryExcerpt(memory.text, offset),
      concepts: labels,
    }));
}
