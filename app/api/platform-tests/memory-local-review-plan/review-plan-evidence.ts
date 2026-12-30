import type { RagQuery } from '@/features/qa/test-center/server/local-question-rag';
import type { MemoryReviewPlanEvidence } from '@/features/qa/test-center/memory/memory-review-plan-types';
import { uniqueStrings } from './review-plan-input';

export function queryTokens(value: string): string[] {
  const normalized = value.normalize('NFKC').toLowerCase();
  const latin = normalized.match(/[a-z0-9_+-]{2,}/g) || [];
  const cjk = normalized.match(/[\u3400-\u9fff]{2,16}/g) || [];
  const bigrams = cjk.flatMap((run) =>
    Array.from({ length: Math.max(0, run.length - 1) }, (_, index) => run.slice(index, index + 2)),
  );
  return Array.from(new Set([...latin, ...cjk, ...bigrams])).slice(0, 80);
}

export function lexicalScore(value: unknown, tokens: string[]): number {
  const text = JSON.stringify(value).normalize('NFKC').toLowerCase();
  if (!tokens.length) return 0;
  return tokens.reduce((score, token) => score + (text.includes(token) ? 1 : 0), 0);
}

export function ranked<T>(
  items: T[],
  query: string,
  limit: number,
): Array<{ item: T; score: number }> {
  const tokens = queryTokens(query);
  return items
    .map((item) => ({ item, score: lexicalScore(item, tokens) }))
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

function isWeakLearningEvidence(item: MemoryReviewPlanEvidence) {
  if (item.sourceType === 'attempt') {
    return /(?:·|\b)(?:failed|partial|incorrect|needs[_ -]?review|未通过|部分正确|失败)(?:\b|$)/i.test(
      item.title,
    );
  }
  if (item.sourceType !== 'memory') return false;
  const text = `${item.title}\n${item.excerpt}`;
  if (/课程要求|课程约束|公共记忆|公开课程/.test(text) && !/个人|当前|最近/.test(text)) {
    return false;
  }
  return /薄弱|卡点|错误|失分|失败|未掌握|不稳定|仍会|容易|遗漏|没有.{0,8}(?:做到|检查|覆盖)|需要.{0,8}(?:加强|复习|纠正)|下一(?:教学|步)/.test(
    text,
  );
}

export function weakLearningEvidence(items: MemoryReviewPlanEvidence[]) {
  return items.filter(isWeakLearningEvidence);
}

export function scopeWeakEvidenceForQuery(
  query: string,
  items: MemoryReviewPlanEvidence[],
): MemoryReviewPlanEvidence[] {
  const onlyRecentAttempts =
    /(?:只|仅)(?:看|参考|根据|使用)?.{0,12}(?:最近|近期).{0,10}(?:做题|作答|错题)记录/.test(query);
  if (!onlyRecentAttempts) return items;
  const datedAttempts = items
    .filter(
      (item) =>
        item.sourceType === 'attempt' &&
        typeof item.observedAt === 'number' &&
        Number.isFinite(item.observedAt),
    )
    .sort((left, right) => (right.observedAt || 0) - (left.observedAt || 0));
  if (!datedAttempts.length) return items.filter((item) => item.sourceType === 'attempt');
  const newestTimestamp = datedAttempts[0].observedAt || 0;
  const latestCluster = datedAttempts.filter(
    (item) => newestTimestamp - (item.observedAt || 0) <= 12 * 60 * 60 * 1_000,
  );
  return latestCluster.length ? latestCluster : datedAttempts.slice(0, 2);
}

const RELEVANCE_STOP_TOKENS = new Set([
  '最近',
  '近期',
  '真实',
  '题库',
  '做题',
  '作答',
  '问题',
  '知识',
  '学习',
  '复习',
  '反馈',
  '课程',
  '需要',
  '这个',
  '一个',
  '完成',
  '正确',
  '错误',
  '通过',
  '学生',
  'csc148',
  '记录',
  '显示',
  '直接',
  '检验',
  '能力',
  '操作',
  '步骤',
  '阶段',
  '代码',
  '实现',
  '状态',
  '内容',
  '方法',
  '结果',
  '已经',
  '仍然',
  '不总',
]);

export function relevanceTokens(value: string) {
  return queryTokens(value).filter(
    (token) => token.length >= 2 && !RELEVANCE_STOP_TOKENS.has(token),
  );
}

export function evidenceProblemScore(item: MemoryReviewPlanEvidence, problem: unknown) {
  const lexical = lexicalScore(problem, relevanceTokens(`${item.title}\n${item.excerpt}`));
  return (
    lexical +
    directSkillCoverage(item, problem).matched * 20 +
    explicitSkillInstructionScore(item, problem)
  );
}

const DIRECT_SKILL_RULES = [
  {
    id: 'representation-invariant',
    evidence: /representation invariants?|\bri\b|表示不变式|类不变式/i,
    problem: /representation invariants?|\bri\b|表示不变式|类不变式/i,
  },
  {
    id: 'mutation-boundary',
    evidence: /mutation|状态改变|破坏性|修改后|改变后/i,
    problem: /mutation|状态变化|破坏性|deposit|withdraw|修改|改变|可变对象/i,
  },
  {
    id: 'aliasing-copy',
    evidence: /aliasing|别名|浅拷贝|深拷贝|共享引用/i,
    problem: /aliasing|别名|浅拷贝|深拷贝|共享引用|\.copy\(|deepcopy/i,
  },
  {
    id: 'tree-recursion',
    evidence:
      /(?:递归|recursive)[\s\S]*(?:树|子树|bst|tree)|(?:树|子树|bst|tree)[\s\S]*(?:递归|recursive)/i,
    problem:
      /(?:递归|recursive|check_height|_subtrees|_left|_right)[\s\S]*(?:树|子树|bst|tree)|(?:树|子树|bst|tree)[\s\S]*(?:递归|recursive|check_height|_subtrees|_left|_right)/i,
  },
  {
    id: 'recursive-subproblem',
    evidence: /缩小|原树|子问题|subproblem|递归参数/i,
    problem:
      /子树|subtrees?|children?|child|_left|_right|递归调用|recursive call|check_height|树遍历|树结构|遍历/i,
  },
  {
    id: 'complexity-bound',
    evidence: /复杂度|最坏情况|worst.?case|上界|界限|big.?o/i,
    problem: /复杂度|最坏情况|worst.?case|上界|界限|big.?o|o\s*\(/i,
  },
  {
    id: 'abstract-contract',
    evidence: /抽象|接口契约|实现细节|abstraction|interface contract/i,
    problem: /抽象|接口|契约|实现细节|abstraction|interface|contract|public method/i,
  },
  {
    id: 'boundary-proof',
    evidence:
      /正确性证明|边界.{0,6}(?:遗漏|补全)|(?:遗漏|补全).{0,6}边界|空结构|极端输入|proof|edge case/i,
    problem: /证明|边界|base case|空树|空子树|空结构|空列表|极端|proof|edge case|empty/i,
  },
] as const;

function directSkillCoverage(item: MemoryReviewPlanEvidence, problem: unknown) {
  const evidenceText = `${item.title}\n${item.excerpt}`;
  const problemText = JSON.stringify(problem);
  const activated = DIRECT_SKILL_RULES.filter((rule) => rule.evidence.test(evidenceText));
  const matched = activated.filter((rule) => rule.problem.test(problemText));
  return { activated: activated.length, matched: matched.length };
}

function explicitSkillInstructionScore(item: MemoryReviewPlanEvidence, problem: unknown) {
  const evidenceText = `${item.title}\n${item.excerpt}`;
  if (!DIRECT_SKILL_RULES[4].evidence.test(evidenceText)) return 0;
  const problemText = JSON.stringify(problem);
  return /must (?:use|be implemented (?:with|using)) recursion|必须(?:使用|采用)?递归|递归作用于(?:所有|每个)?(?:节点|子树)|不得.{0,8}(?:无限递归)|not cause infinite recursion/i.test(
    problemText,
  )
    ? 40
    : 0;
}

export function isDirectEvidenceProblemMatch(item: MemoryReviewPlanEvidence, problem: unknown) {
  const coverage = directSkillCoverage(item, problem);
  const evidenceText = `${item.title}\n${item.excerpt}`;
  const problemRecord = problem as { question?: unknown; tags?: unknown };
  const instructionText = `${typeof problemRecord.question === 'string' ? problemRecord.question : ''}\n${
    Array.isArray(problemRecord.tags) ? problemRecord.tags.join(' ') : ''
  }`;
  if (
    /树遍历与返回值组合|多分支返回值|返回值组合|左右(?:子树|分支).{0,20}(?:返回|组合)/i.test(
      evidenceText,
    )
  ) {
    return (
      /树|bst|binary search tree|treenode/i.test(instructionText) &&
      /三种遍历|实现.{0,60}(?:inorder.{0,60}preorder|preorder.{0,60}postorder)|返回遍历得到|遍历必须包含所有节点|check_height|find_max|左右(?:子树|分支).{0,20}(?:返回|组合)/i.test(
        instructionText,
      )
    );
  }
  if (/representation invariants?|\bri\b|表示不变式|类不变式/i.test(evidenceText)) {
    if (!/representation invariants?|\bri\b|表示不变式|类不变式/i.test(instructionText)) {
      return false;
    }
    if (
      /mutation|状态改变|修改后|改变后/i.test(evidenceText) &&
      !/withdraw|deposit|mutation|状态变化|非法状态|违反|guard|校验|检查|不变式被违反|remain unchanged|never become negative/i.test(
        instructionText,
      )
    ) {
      return false;
    }
    // RI records often end with a generic "边界仍需补全" note. That note must not
    // turn an otherwise direct mutation/guard exercise into a formal-proof exercise.
    return true;
  }
  if (/缩小|原树|子问题|subproblem|递归参数/i.test(evidenceText)) {
    if (
      /也可以.{0,16}(?:迭代|显式栈)|can also.{0,16}(?:iterate|iterative)/i.test(instructionText)
    ) {
      return false;
    }
    return (
      /树|子树|bst|tree|subtree/i.test(instructionText) &&
      /递归|recursive|child|children|subtree|子树|_left|_right|_subtrees|check_height|find_max|遍历/i.test(
        instructionText,
      )
    );
  }
  if (
    /正确性证明|形式化证明|correctness proof/i.test(evidenceText) &&
    /docstring|doctest|文档注释|示例选择|示例组合/i.test(instructionText) &&
    !/正确性证明|形式化证明|correctness proof/i.test(instructionText)
  ) {
    return false;
  }
  if (/正确性证明|形式化证明|correctness proof/i.test(evidenceText)) {
    return /正确性证明|形式化证明|correctness proof|证明算法|证明.{0,12}(?:正确|终止)|prove.{0,20}(?:correct|terminat)|(?:空结构|空树|空列表|极端输入|edge case|empty)[\s\S]{0,80}(?:正确性|证明|proof)/i.test(
      instructionText,
    );
  }
  if (
    /泄露.{0,8}实现细节|实现细节.{0,8}泄露|leak.{0,12}implementation/i.test(evidenceText) &&
    !/indexerror|透出|underlying implementation|public interface|公开接口|内部实现|实现细节|异常抽象/i.test(
      instructionText,
    )
  ) {
    return false;
  }
  if (/泄露.{0,8}实现细节|实现细节.{0,8}泄露|leak.{0,12}implementation/i.test(evidenceText)) {
    return true;
  }
  if (explicitSkillInstructionScore(item, problem) > 0 && coverage.matched > 0) return true;
  if (coverage.activated > 0) return coverage.matched === coverage.activated;
  return lexicalScore(problem, relevanceTokens(`${item.title}\n${item.excerpt}`)) >= 2;
}

export function questionTimeFitScore(
  problem: { type: string; difficulty: string },
  totalMinutes: number,
) {
  if (totalMinutes > 60) return 0;
  if (problem.type === 'choice') return totalMinutes <= 30 ? 1_000 : 600;
  if (problem.difficulty === 'easy') return totalMinutes <= 30 ? 100 : 300;
  if (problem.type === 'code' && problem.difficulty === 'medium') {
    return totalMinutes <= 30 ? 0 : 120;
  }
  if (totalMinutes > 30 && problem.difficulty === 'hard') return -100;
  return 0;
}

export function estimatedQuestionMinutes(problem: { type: string; difficulty: string }) {
  if (problem.type === 'choice') return 5;
  if (problem.type === 'code') {
    if (problem.difficulty === 'hard') return 25;
    if (problem.difficulty === 'medium') return 18;
    return 12;
  }
  if (problem.difficulty === 'hard') return 18;
  if (problem.difficulty === 'medium') return 12;
  return 8;
}

export function directSkillIds(value: string) {
  return DIRECT_SKILL_RULES.filter((rule) => rule.evidence.test(value)).map((rule) => rule.id);
}

export function directEvidenceDomain(value: string) {
  if (/representation invariants?|\bri\b|表示不变式|类不变式/i.test(value)) {
    return 'representation-invariant';
  }
  if (/缩小|原树|子问题|subproblem|递归参数/i.test(value)) return 'recursive-subproblem';
  if (
    /树遍历与返回值组合|多分支返回值|返回值组合|左右(?:子树|分支).{0,20}(?:返回|组合)/i.test(value)
  ) {
    return 'tree-return-composition';
  }
  if (/aliasing|别名|浅拷贝|深拷贝|共享引用/i.test(value)) return 'aliasing-copy';
  if (/正确性证明|形式化证明|correctness proof|空结构|极端输入/i.test(value)) {
    return 'boundary-proof';
  }
  if (/泄露.{0,8}实现细节|实现细节.{0,8}泄露|接口契约|interface contract/i.test(value)) {
    return 'abstract-contract';
  }
  if (/复杂度|最坏情况|worst.?case|上界|界限|big.?o/i.test(value)) {
    return 'complexity-bound';
  }
  if (
    /(?:递归|recursive)[\s\S]*(?:树|子树|bst|tree)|(?:树|子树|bst|tree)[\s\S]*(?:递归|recursive)/i.test(
      value,
    )
  ) {
    return 'tree-recursion';
  }
  return null;
}

export function weakEvidenceRepresentatives(args: {
  query: string;
  items: MemoryReviewPlanEvidence[];
  priorityEvidenceIds?: string[];
}) {
  const querySkillIds = new Set(directSkillIds(args.query));
  const topicMatched = querySkillIds.size
    ? args.items.filter((item) =>
        directSkillIds(`${item.title}\n${item.excerpt}`).some((id) => querySkillIds.has(id)),
      )
    : args.items;
  const eligible = topicMatched.length ? topicMatched : args.items;
  const eligibleById = new Map(eligible.map((item) => [item.id, item] as const));
  const ordered = uniqueStrings(args.priorityEvidenceIds || [])
    .map((id) => eligibleById.get(id))
    .filter((item): item is MemoryReviewPlanEvidence => Boolean(item));
  ordered.push(
    ...eligible.filter((item) => !ordered.some((candidate) => candidate.id === item.id)),
  );

  const seenSignatures = new Set<string>();
  const representatives = ordered.filter((item) => {
    const evidenceText = `${item.title}\n${item.excerpt}`;
    const domain = directEvidenceDomain(evidenceText);
    const skillIds = directSkillIds(evidenceText);
    const signature = domain
      ? domain
      : skillIds.length
        ? skillIds.sort().join('|')
        : relevanceTokens(item.title).slice(0, 4).sort().join('|') || item.id;
    if (seenSignatures.has(signature)) return false;
    seenSignatures.add(signature);
    return true;
  });
  return /最薄弱.{0,6}(?:一个|知识点)|一个.{0,6}最薄弱/.test(args.query)
    ? representatives.slice(0, 1)
    : representatives;
}

export function problemBankQueries(args: {
  toolQuery: string;
  reason: string;
  evidence: MemoryReviewPlanEvidence[];
}): RagQuery[] {
  const baseTokens = relevanceTokens(args.toolQuery).slice(0, 16);
  const base: RagQuery = {
    query: args.toolQuery,
    purpose: args.reason,
    targetConcepts: baseTokens.length ? baseTokens : ['CSC148'],
    desiredTypes: [],
    exclusions: [],
  };
  const focused = weakLearningEvidence(args.evidence)
    .slice(0, 6)
    .map((item) => {
      const query = `${item.title}\n${item.excerpt}`;
      return {
        query,
        purpose: `直接复查这条薄弱证据：${item.title}`,
        targetConcepts: relevanceTokens(query).slice(0, 20),
        desiredTypes: [],
        exclusions: [],
      } satisfies RagQuery;
    });
  return [base, ...focused];
}
