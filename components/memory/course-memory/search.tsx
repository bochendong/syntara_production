import type { CourseProblemClientSummary } from '@/lib/utils/notebook-problem-api';
import { useState, useMemo } from 'react';
import { Search, Loader2, MessageSquareText, RefreshCw, Database } from 'lucide-react';
import { Streamdown } from 'streamdown';
import { code } from '@streamdown/code';
import { cn } from '@/lib/utils';
import type {
  MemorySearchIntentView,
  MemorySearchSourceEvidence,
  MemorySearchKnowledgeMatch,
  MemorySearchLearnerAnalytics,
  MemorySearchScope,
  MemorySearchRunState,
} from './types';
import { EmptyState, markdownMath, Panel } from './panels';

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledValues<T>(values: T[], seed: number): T[] {
  const random = seededRandom(seed || Date.now());
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function shuffledProblemSuggestionTitles(
  problems: CourseProblemClientSummary[],
  seed: number,
): string[] {
  const published = problems.filter((problem) => problem.status === 'published');
  const generated = published.filter((problem) => problem.tags.includes('AI生成练习'));
  const source = generated.length > 0 ? generated : published;
  return shuffledValues(source, seed)
    .map((problem) => problem.title.trim())
    .filter(Boolean);
}

function intentKindLabel(kind: MemorySearchIntentView['kind']): string {
  if (kind === 'concept') return '知识点/概念';
  if (kind === 'problem') return '题目搜索';
  if (kind === 'unattempted_problem') return '未做题目';
  if (kind === 'weakness_review') return '错题/薄弱点';
  if (kind === 'learner_understanding') return '学生理解状态';
  if (kind === 'learning_status') return '学习情况';
  if (kind === 'learner_questions') return '提问历史';
  return '通用检索';
}

function sourceEvidenceLabel(sourceType: MemorySearchSourceEvidence['sourceType']): string {
  if (sourceType === 'markdown_section') return '概念原文';
  if (sourceType === 'problem') return '题目原文';
  if (sourceType === 'student_message') return '学生提问';
  if (sourceType === 'problem_attempt') return '做题记录';
  return '来源原文';
}

function progressFilterLabel(filter: MemorySearchIntentView['progressFilter']): string {
  if (filter === 'unattempted') return '只看未尝试';
  if (filter === 'wrong_or_partial') return '只看错题/半对';
  if (filter === 'attempted') return '只看已尝试';
  return '不限制作答进度';
}

function attemptStatusLabel(match: MemorySearchKnowledgeMatch): string {
  if (!match.metadata.attemptedCount) return '未尝试';
  if (match.metadata.attemptStatus === 'passed') return '已通过';
  if (match.metadata.attemptStatus === 'failed') return '做错';
  if (match.metadata.attemptStatus === 'partial') return '半对';
  if (match.metadata.attemptStatus === 'error') return '批改异常';
  return '已尝试';
}

function learnerAnalyticsTimeScopeLabel(scope: MemorySearchLearnerAnalytics['timeScope']): string {
  if (scope === 'week') return '最近 7 天';
  if (scope === 'month') return '最近 30 天';
  if (scope === 'term') return '本课程周期';
  return '全部记录';
}

function memorySearchScopeLabel(scope: MemorySearchScope): string {
  if (scope.expanded) return '已扩大到整门课';
  if (scope.effectiveMode === 'course_wide') return '整门课';
  return '当前笔记本';
}

export function CourseMemorySearchPanel({
  fixedSuggestions,
  problemSuggestions,
  query,
  searchRun,
  onQueryChange,
  onSearch,
}: {
  fixedSuggestions: string[];
  problemSuggestions: string[];
  query: string;
  searchRun: MemorySearchRunState;
  onQueryChange: (value: string) => void;
  onSearch: (value?: string) => void;
}) {
  const [suggestionPage, setSuggestionPage] = useState(0);
  const [suggestionSeed] = useState(() => Date.now());
  const hasQuery = query.trim().length > 0;
  const data = searchRun.data;
  const isLoading = searchRun.status === 'loading';
  const suggestions = useMemo(() => {
    const suggestionPool = Array.from(
      new Set([...fixedSuggestions, ...problemSuggestions].filter(Boolean)),
    );
    return shuffledValues(suggestionPool, suggestionSeed + suggestionPage * 9973).slice(0, 9);
  }, [fixedSuggestions, problemSuggestions, suggestionPage, suggestionSeed]);
  const hasSuggestionPool = fixedSuggestions.length > 0 || problemSuggestions.length > 0;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <section className="min-w-0 overflow-hidden rounded-[22px] border border-slate-200/80 bg-white/90 shadow-[0_18px_58px_rgba(15,23,42,0.07)] dark:border-white/10 dark:bg-white/[0.06]">
        <div className="border-b border-slate-200/80 p-4 dark:border-white/10">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-400/12 dark:text-blue-100">
              <Search className="size-5" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                AI/RAG 自然语言搜索
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Agent 会用这条链路搜索概念原文、题目原文、学习情况和学生历史。
              </p>
            </div>
          </div>
          <div className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row">
            <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-slate-200/85 bg-slate-50/88 px-3 text-sm shadow-inner dark:border-white/10 dark:bg-black/18">
              <Search className="size-4 shrink-0 text-slate-400" strokeWidth={1.9} />
              <input
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onSearch();
                }}
                placeholder="例如：分部积分选 u、没做的黎曼积分题目、这周学生学习情况、整学期问过什么"
                className="min-w-0 flex-1 bg-transparent text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
              />
            </label>
            <button
              type="button"
              disabled={!hasQuery || isLoading}
              onClick={() => onSearch()}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-slate-950 px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 dark:bg-white dark:text-slate-950 dark:hover:bg-blue-100 dark:disabled:bg-white/20 dark:disabled:text-white/50"
            >
              {isLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Search className="size-4" />
              )}
              运行搜索
            </button>
          </div>
        </div>

        <div className="grid gap-3 p-3 md:p-4">
          {searchRun.status === 'error' ? (
            <EmptyState>{searchRun.error}</EmptyState>
          ) : isLoading && !data ? (
            <div className="flex min-h-32 items-center justify-center rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-8 text-sm font-semibold text-slate-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              <Loader2 className="mr-2 size-4 animate-spin" />
              正在搜索课程记忆和题库索引。
            </div>
          ) : data ? (
            <article className="rounded-[22px] border border-slate-200/85 bg-white/86 p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.05] md:p-5">
              <div className="mb-4 flex min-w-0 items-center justify-between gap-3 border-b border-slate-200/75 pb-3 dark:border-white/10">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-400/12 dark:text-blue-100">
                    <MessageSquareText className="size-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                      Agent 回复
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                      已按课程范围、结构事实优先级和题库进度过滤整理。
                    </p>
                  </div>
                </div>
                {isLoading ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-slate-400" />
                ) : null}
              </div>
              <Streamdown
                mode="static"
                plugins={{ code, math: markdownMath }}
                className={cn(
                  'text-sm leading-7 text-slate-700 dark:text-slate-200',
                  '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
                  '[&_p]:my-3 [&_p]:text-slate-700 dark:[&_p]:text-slate-200',
                  '[&_ol]:my-3 [&_ol]:grid [&_ol]:gap-2 [&_ol]:pl-5',
                  '[&_ul]:my-3 [&_ul]:grid [&_ul]:gap-1.5 [&_ul]:pl-5',
                  '[&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-slate-950 dark:[&_strong]:text-white',
                )}
              >
                {data.answer}
              </Streamdown>
              <details className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/72 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-black/16 dark:text-slate-300">
                <summary className="cursor-pointer select-none font-semibold text-slate-700 dark:text-slate-200">
                  召回依据
                </summary>
                <div className="mt-3 grid gap-3">
                  <div className="flex min-w-0 flex-wrap gap-1.5">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-100">
                      {data.intent.source === 'ai' ? 'AI 搜索计划' : '降级通用检索'}
                    </span>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 dark:bg-blue-400/12 dark:text-blue-100">
                      {intentKindLabel(data.intent.kind)}
                    </span>
                    <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-[11px] font-bold text-cyan-700 dark:bg-cyan-400/12 dark:text-cyan-100">
                      {memorySearchScopeLabel(data.scope)}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      {progressFilterLabel(data.intent.progressFilter)}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      结构事实 {data.staticFacts.length}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      记忆 {data.counts.direct + data.counts.semantic}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      题库 {data.counts.knowledge}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      原文 {data.counts.sourceEvidence}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      学习分析 {data.counts.learnerAnalytics}
                    </span>
                  </div>
                  {data.intent.plan?.summary ? (
                    <p className="rounded-xl bg-white px-3 py-2 text-[11px] leading-5 text-slate-500 dark:bg-white/[0.06] dark:text-slate-300">
                      {data.intent.plan.summary}
                    </p>
                  ) : null}
                  {data.learnerAnalytics ? (
                    <div className="rounded-xl bg-white px-3 py-2 text-[11px] leading-5 text-slate-500 dark:bg-white/[0.06] dark:text-slate-300">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        学习分析：{learnerAnalyticsTimeScopeLabel(data.learnerAnalytics.timeScope)}
                      </p>
                      <p className="mt-0.5">
                        提问 {data.learnerAnalytics.summary.questionCount} · 做题{' '}
                        {data.learnerAnalytics.summary.attemptCount} · 错/半对{' '}
                        {data.learnerAnalytics.summary.failedCount +
                          data.learnerAnalytics.summary.partialCount}{' '}
                        · 私有记忆 {data.learnerAnalytics.summary.privateMemoryCount}
                      </p>
                    </div>
                  ) : null}
                  {data.knowledgeMatches.length > 0 ? (
                    <div className="grid gap-1.5">
                      {data.knowledgeMatches.slice(0, 4).map((match) => (
                        <div
                          key={match.id}
                          className="rounded-xl bg-white px-3 py-2 dark:bg-white/[0.06]"
                        >
                          <p className="line-clamp-1 font-semibold text-slate-800 dark:text-slate-100">
                            {match.title}
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {[match.metadata.notebookName, attemptStatusLabel(match)]
                              .filter(Boolean)
                              .join(' / ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {data.sourceEvidence.length > 0 ? (
                    <div className="grid gap-1.5">
                      {data.sourceEvidence.slice(0, 5).map((evidence) => (
                        <div
                          key={evidence.id}
                          className="rounded-xl bg-white px-3 py-2 dark:bg-white/[0.06]"
                        >
                          <p className="line-clamp-1 font-semibold text-slate-800 dark:text-slate-100">
                            {evidence.title}
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {sourceEvidenceLabel(evidence.sourceType)}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </details>
            </article>
          ) : hasQuery ? (
            <EmptyState>输入后点击运行搜索，查看 AI 整理后的搜索答案。</EmptyState>
          ) : (
            <EmptyState>
              输入一句自然语言问题，例如“某个知识点概念”“某道题目”“没做的黎曼积分题目”。
            </EmptyState>
          )}
        </div>
      </section>

      <aside className="grid content-start gap-4">
        <Panel
          icon={MessageSquareText}
          subtitle="概念、题目和学习状态都可以搜。"
          title="AI 搜索样例"
        >
          <div className="grid gap-2">
            <button
              type="button"
              disabled={!hasSuggestionPool}
              onClick={() => setSuggestionPage((current) => current + 1)}
              className="inline-flex min-h-9 items-center justify-end gap-1.5 rounded-2xl border border-slate-200/85 bg-white/82 px-3 py-2 text-right text-xs font-bold leading-5 text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.045] dark:text-slate-200 dark:hover:bg-blue-400/10"
            >
              <RefreshCw className="size-3.5" strokeWidth={1.9} />
              换一批
            </button>
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => {
                  onQueryChange(suggestion);
                  onSearch(suggestion);
                }}
                className="rounded-2xl border border-slate-200/85 bg-white/82 px-3 py-2 text-left text-xs font-semibold leading-5 text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.045] dark:text-slate-200 dark:hover:bg-blue-400/10"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </Panel>
        {data ? (
          <Panel icon={Database} subtitle="只显示轻量摘要。" title="本次搜索">
            <div className="grid gap-2 text-xs leading-5 text-slate-600 dark:text-slate-300">
              <p>意图：{intentKindLabel(data.intent.kind)}</p>
              <p>范围：{memorySearchScopeLabel(data.scope)}</p>
              <p>进度：{progressFilterLabel(data.intent.progressFilter)}</p>
              <p>题库命中：{data.counts.knowledge}</p>
              <p>原文证据：{data.counts.sourceEvidence}</p>
              <p>学习分析：{data.counts.learnerAnalytics}</p>
              {data.learnerAnalytics ? (
                <p>范围：{learnerAnalyticsTimeScopeLabel(data.learnerAnalytics.timeScope)}</p>
              ) : null}
            </div>
          </Panel>
        ) : null}
      </aside>
    </div>
  );
}
