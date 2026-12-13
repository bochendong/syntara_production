import type { LocalStudyMemory, LocalProblemProgress, LocalProblem } from '../domain/models';

export const normalizeConcept = (value: string) =>
  value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

// Question numbers and exam labels are not concepts shared by the student.
export function topicTag(tag: string) {
  return (
    !!tag.trim() &&
    !/^(?:(?:W|T|EP|PE)\d+\.\d+|(?:[ABC]-)?Q\d+[ab]?|set-\d+|midterm|final|UT(?:M|SG|SC)[ -].*|本地导入)$/i.test(
      tag.trim(),
    )
  );
}

export function memoryKeys(memory: LocalStudyMemory) {
  const keys = new Set<string>();
  for (const ref of memory.sourceReferences) {
    if (typeof ref !== 'string') continue;
    if (ref.startsWith('concept:')) {
      const label = normalizeConcept(ref.slice(8));
      if (topicTag(label)) keys.add('concept:' + label);
    } else if (/^(section|problem):\S/.test(ref)) keys.add(ref);
  }
  if (memory.conversationId) keys.add('chat:' + memory.conversationId);
  if (memory.notebookId) keys.add('note:' + memory.notebookId);
  if (memory.question?.trim()) keys.add('question:' + memory.question.trim());
  return keys;
}

export function relatedMemories(current: LocalStudyMemory, pool: LocalStudyMemory[]) {
  const keys = memoryKeys(current);
  if (!current.courseId || current.status !== 'active') return [];
  return pool
    .flatMap((memory) => {
      if (
        memory.id === current.id ||
        memory.status !== 'active' ||
        memory.courseId !== current.courseId ||
        (memory.source === 'local-demo') !== (current.source === 'local-demo')
      )
        return [];
      const reasons = new Map<string, number>();
      if (
        current.sourceReferences.includes('memory:' + memory.id) ||
        memory.sourceReferences.includes('memory:' + current.id)
      )
        reasons.set('同一学习记录的更新', 12);
      for (const key of memoryKeys(memory)) {
        if (!keys.has(key)) continue;
        if (key.startsWith('problem:')) reasons.set('同一道题', 9);
        if (key.startsWith('question:')) reasons.set('相同提问', 7);
        if (key.startsWith('section:')) reasons.set('同一节笔记', 6);
        if (key.startsWith('concept:')) reasons.set('知识点 · ' + key.slice(8), 4);
        if (key.startsWith('chat:')) reasons.set('同一段对话', 3);
        if (key.startsWith('note:')) reasons.set('同一本笔记', 1);
      }
      if (!reasons.size) return [];
      const ranked = [...reasons].sort((a, b) => b[1] - a[1]);
      return [
        {
          memory,
          reasons: ranked.map(([label]) => label),
          score: ranked.slice(0, 3).reduce((sum, [, n]) => sum + n, 0),
        },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.memory.updatedAt - a.memory.updatedAt ||
        a.memory.id.localeCompare(b.memory.id),
    );
}

// A view of graded attempts. Never copy student answers into a second store.
export function practiceMemories(
  courseId: string,
  problems: LocalProblem[],
  progress: LocalProblemProgress[],
  reset: Record<string, number>,
  hidden: Record<string, number>,
) {
  const byId = new Map(problems.filter((p) => p.courseId === courseId).map((p) => [p.id, p]));
  return progress.flatMap((row): LocalStudyMemory[] => {
    const problem = byId.get(row.problemId);
    const at = row.lastAttemptAt;
    if (!problem || !at || at <= (reset[row.problemId] ?? 0) || at <= (hidden[row.problemId] ?? 0))
      return [];
    const passed = row.status === 'passed';
    if (row.status !== 'failed' && !(passed && row.hasIncorrectAttempt)) return [];
    const title = (passed ? '订正通过' : '练习未通过') + ' · ' + problem.title;
    return [
      {
        id: 'practice:' + problem.id,
        courseId,
        notebookId: null,
        targetType: 'course',
        scope: 'course',
        kind: passed ? 'reflection' : 'mistake',
        status: 'active',
        source: 'practice-progress',
        title,
        text: passed
          ? '这道题曾经出现错误，最近一次提交已通过。'
          : '这道题最近一次提交未通过。可以回到原题查看这次的作答和反馈。',
        reason: null,
        question: null,
        confidence: null,
        createdAt: at,
        updatedAt: at,
        sourceReferences: [
          'problem:' + problem.id,
          ...problem.tags.filter(topicTag).map((t) => 'concept:' + t),
        ],
      },
    ];
  });
}

export function exampleMemories(courseId: string): LocalStudyMemory[] {
  const examples = [
    [
      '选择排序（示例）',
      'learner_state',
      '你已经能找到未排序区间的最小值。下次练习时，先记下最小值的下标，等内层循环结束后再交换一次。',
      '对话中讨论了如何追踪最小值，以及什么时候交换。',
      ['concept:选择排序', 'concept:列表下标', 'problem:demo-min'],
    ],
    [
      '下标和值混淆',
      'mistake',
      '在列表 [8, 3, 5] 中，最小值是 3，它的下标是 1。交换元素时需要用下标。',
      '练习中把最小值当作了下标。',
      ['problem:demo-min', 'concept:列表下标'],
    ],
    [
      '交换时机',
      'knowledge_gap',
      '你问过，为什么不能一发现更小的数就立即交换？等这一轮比较结束，才能确定最终位置。',
      '聊天中追问了内层循环的作用。',
      ['concept:选择排序', 'concept:循环'],
    ],
    [
      '手写跟踪表',
      'preference',
      '你希望先用一张表记录每轮的下标、最小值和列表变化，再阅读完整代码。',
      '在讨论排序的对话里明确提出的偏好。',
      ['concept:循环'],
    ],
    [
      '独立完成第二轮',
      'reflection',
      '再次练习时，你正确记录了本轮最小值的下标，完成了交换。',
      '后续练习通过，保留之前的错题用于对照。',
      ['concept:列表下标', 'concept:选择排序'],
    ],
  ] as const;
  return examples.map(([title, kind, text, reason, refs], i) => ({
    id: i === 0 ? 'preview:selection-sort' : 'preview:sort-' + i,
    courseId,
    notebookId: null,
    targetType: 'course',
    scope: 'course',
    source: 'local-demo',
    kind,
    status: 'active',
    title,
    text,
    reason,
    question: null,
    confidence: null,
    sourceReferences: [...refs],
    conversationId: i === 0 || i === 2 || i === 3 ? 'demo-chat' : null,
    createdAt: i,
    updatedAt: i,
  }));
}
