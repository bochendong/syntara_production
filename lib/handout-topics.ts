// Only expand course vocabulary. Matches still require a passage from this
// course; a related catalog title can prioritize a read, never supply evidence.
export const handoutVocabulary = [
  ['htdf', 'how to design functions', 'function design recipe', '函数设计配方'],
  ['htdd', 'how to design data', '数据设计配方'],
  ['htdw', 'world program', '世界程序'],
  ['self-reference', 'self-ref', '自引用'],
  ['mutual reference', '相互引用', '互引用'],
  ['tail recursion', '尾递归'],
  ['generative recursion', 'genrec', '生成递归', '生成式递归'],
  ['accumulator', '累加器', '累积器'],
  ['short-circuit', '短路求值', '短路'],
  ['binary search tree', 'bst', '二叉搜索树', '二叉查找树'],
  ['backtracking', 'back-tracking', '回溯'],
  ['graph search', '图搜索'],
  ['abstract functions', '抽象函数'],
  ['function composition', 'composition', '函数组合'],
  ['arbitrary-sized', '任意长度', '任意大小'],
  ['reference rule', '引用规则'],
  ['helper function', '辅助函数'],
  ['knowledge domain shift', '知识领域转换'],
  ['compound data', '复合数据'],
  ['enumeration', 'enumerations', '枚举'],
  ['namedtuple', '命名元组'],
  ['line chart', 'line charts', '折线图'],
];

export interface HandoutTopicIndex {
  version: 1;
  courseId: string;
  notebookId: string;
  name: string;
  updatedAt: number;
  contentVersion: number;
  topics: string[];
}

type NotebookRevision = {
  id: string;
  courseId: string;
  name: string;
  updatedAt: number;
  contentVersion: number;
};

const headingNames = new Map(
  handoutVocabulary.flatMap((names) => names.map((name) => [name, names[0]] as const)),
);
const MAX_TOPICS = 12;

// Keep only recognized subjects. Do not copy headings, examples, or arbitrary
// text from the uploaded document into a course directory or a model request.
export function headingTopics(titles: Iterable<string>): string[] {
  const topics = new Set<string>();
  for (const title of titles) {
    const stem = title
      .slice(0, 120)
      .normalize('NFKC')
      .replace(/^\s*(?:\d+[.)]\s*)?/, '')
      .split(':', 1)[0]
      .trim()
      .toLowerCase();
    const topic = headingNames.get(stem);
    if (topic) topics.add(topic);
    if (topics.size === MAX_TOPICS) break;
  }
  return [...topics];
}

function* markdownHeadings(markdown: string) {
  let fence = '';
  for (const match of markdown.matchAll(/^ {0,3}(\x60{3,}|~{3,}|#{2,4}(?=[ \t]))([^\r\n]*)/gm)) {
    const [, marker, rest] = match;
    if (marker[0] === '#') {
      if (!fence) yield rest;
    } else if (!fence) fence = marker;
    else if (marker.startsWith(fence) && !rest.trim()) fence = '';
  }
}

export function markdownHandoutTopics(markdown: string) {
  return headingTopics(markdownHeadings(markdown));
}

export function buildHandoutTopicIndex(
  notebook: NotebookRevision,
  topics: readonly string[],
): HandoutTopicIndex | undefined {
  const unique = headingTopics(topics);
  if (!unique.length) return;
  return {
    version: 1,
    courseId: notebook.courseId,
    notebookId: notebook.id,
    name: notebook.name,
    updatedAt: notebook.updatedAt,
    contentVersion: notebook.contentVersion,
    topics: unique,
  };
}

// Metadata may outlive an edit, a language copy, or an account switch.
// Scope and revision must match the independently authorized notebook.
export function currentHandoutIndex(
  value: unknown,
  notebook: Omit<NotebookRevision, 'contentVersion'> & { contentVersion?: number },
): value is HandoutTopicIndex {
  if (!value || typeof value !== 'object') return false;
  const index = value as HandoutTopicIndex;
  return (
    index.version === 1 &&
    index.notebookId === notebook.id &&
    index.courseId === notebook.courseId &&
    index.name === notebook.name &&
    Number.isFinite(index.updatedAt) &&
    index.updatedAt === notebook.updatedAt &&
    Number.isSafeInteger(index.contentVersion) &&
    index.contentVersion > 0 &&
    (notebook.contentVersion === undefined || index.contentVersion === notebook.contentVersion) &&
    Array.isArray(index.topics) &&
    index.topics.length > 0 &&
    index.topics.length <= MAX_TOPICS &&
    index.topics.every((topic) => headingNames.get(topic) === topic && typeof topic === 'string')
  );
}
