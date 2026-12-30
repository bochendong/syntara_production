import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import type {
  LocalMemoryTestSnapshot,
  LocalMemoryMutationResponse,
  LocalMemoryLearnerProfile,
} from '@/features/qa/test-center/memory/local-memory-test-store';
import type { LocalMemoryActivityLatestResult } from '@/features/qa/test-center/memory/local-memory-activity-result-store';
import type {
  LocalSourceTestStage,
  LocalSourceUploadLatestResult,
} from '@/features/qa/test-center/memory/local-memory-source-test-result-store';

export type Snapshot = LocalMemoryTestSnapshot;

export type MutationResponse = LocalMemoryMutationResponse;

export type SourceResultView = LocalSourceTestStage;

function pretty(value: unknown) {
  return JSON.stringify(value, null, 2);
}

export function completedSourceStageCount(result: LocalSourceUploadLatestResult) {
  return [result.memoryMutation, result.notebookMutation, result.coverMutation].filter(Boolean)
    .length;
}

export function formatLatestResultTime(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(timestamp);
}

export function JsonBlock({
  value,
  maxHeight = 'max-h-72',
}: {
  value: unknown;
  maxHeight?: string;
}) {
  return (
    <pre
      className={`${maxHeight} overflow-auto whitespace-pre-wrap break-words rounded-xl bg-slate-950 p-4 font-mono text-xs leading-5 text-slate-200`}
    >
      {pretty(value)}
    </pre>
  );
}

export function CountCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-3">
      <div className="font-mono text-xl font-semibold text-slate-950">{value}</div>
      <div className="mt-1 text-[11px] leading-4 text-slate-500">{label}</div>
    </div>
  );
}

export function SnapshotCounts({ snapshot }: { snapshot: Snapshot }) {
  return (
    <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      <CountCard label="长期/教学记忆" value={snapshot.counts.studyMemories} />
      <CountCard label="当前结构化事实" value={snapshot.counts.activeFacts} />
      <CountCard label="事实变更事件" value={snapshot.counts.factEvents} />
      <CountCard label="本地上传资料" value={snapshot.counts.materials} />
      <CountCard label="测试题目" value={snapshot.counts.problems} />
      <CountCard label="作答记录" value={snapshot.counts.attempts} />
      <CountCard label="测试对话" value={snapshot.counts.conversations} />
      <CountCard label="日历事项" value={snapshot.counts.calendarEvents} />
    </section>
  );
}

export function exactFactValue(snapshot: Snapshot, namespace: string, key: string) {
  return snapshot.facts.find((fact) => fact.namespace === namespace && fact.key === key)?.valueJson;
}

export function learnerProfileFromSnapshot(snapshot: Snapshot): LocalMemoryLearnerProfile | null {
  const value = exactFactValue(snapshot, 'profile', 'learner_level');
  if (!value || typeof value !== 'object') return null;
  const profile = value as Partial<LocalMemoryLearnerProfile>;
  if (
    typeof profile.levelId !== 'string' ||
    typeof profile.levelLabel !== 'string' ||
    typeof profile.masteryPercent !== 'number' ||
    !Array.isArray(profile.mastered) ||
    !Array.isArray(profile.weaknesses) ||
    typeof profile.nextTeachingMove !== 'string'
  ) {
    return null;
  }
  return profile as LocalMemoryLearnerProfile;
}

type UsageSummary = {
  usageTier: 'new' | 'light' | 'active' | 'heavy';
  usageLabel: string;
  accountAgeDays: number;
  activeDays: number;
  studySessions: number;
  problemCount: number;
  attemptCount: number;
  conversationCount: number;
  materialCount: number;
  calendarEventCount: number;
  reviewCount: number;
  durablePrivateMemoryCount: number;
  messageCount: number;
  passedAttempts: number;
  lastActiveAt: string;
};

export function usageSummaryFromSnapshot(snapshot: Snapshot): UsageSummary | null {
  const value = exactFactValue(snapshot, 'usage', 'activity_summary');
  if (!value || typeof value !== 'object') return null;
  const usage = value as Partial<UsageSummary>;
  if (
    typeof usage.usageLabel !== 'string' ||
    typeof usage.accountAgeDays !== 'number' ||
    typeof usage.activeDays !== 'number' ||
    typeof usage.studySessions !== 'number' ||
    typeof usage.messageCount !== 'number' ||
    typeof usage.reviewCount !== 'number'
  ) {
    return null;
  }
  return usage as UsageSummary;
}

export function formatLocalDate(value: number | string | undefined) {
  if (value === undefined) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function SourceHistoryPreview({ snapshot }: { snapshot: Snapshot }) {
  const recentProblems = [...snapshot.sources.problems]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);
  const recentAttempts = [...snapshot.sources.attempts]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);
  const recentConversations = [...snapshot.sources.conversations]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 4);
  const recentMaterials = snapshot.sources.materials.slice(0, 4);
  const calendarFacts = snapshot.facts
    .filter((fact) => fact.namespace === 'calendar')
    .slice(0, 4)
    .map((fact) => ({
      key: fact.key,
      value: fact.valueJson as {
        title?: string;
        startAt?: string;
        status?: string;
      },
    }));

  return (
    <div className="grid gap-3 xl:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-950">最近题目与作答</h4>
          <Badge variant="outline">
            {snapshot.counts.problems} 题 · {snapshot.counts.attempts} 次
          </Badge>
        </div>
        <div className="mt-3 space-y-2">
          {recentProblems.map((problem) => (
            <div key={problem.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-900">{problem.title}</div>
                  <div className="mt-1 text-xs text-slate-500">
                    {problem.concept} · {problem.difficulty} · {formatLocalDate(problem.createdAt)}
                  </div>
                </div>
                <Badge
                  variant="secondary"
                  className={
                    problem.latestStatus === 'passed'
                      ? 'bg-emerald-100 text-emerald-800'
                      : problem.latestStatus === 'partial'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                  }
                >
                  {problem.attemptCount} 次 · {problem.latestStatus || '无作答'}
                </Badge>
              </div>
            </div>
          ))}
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold text-slate-500">
            查看最近 6 条逐次作答记录
          </summary>
          <div className="mt-2 space-y-2">
            {recentAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="rounded-xl bg-white p-3 text-xs leading-5 text-slate-600"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-slate-900">
                    {attempt.problemTitle}
                  </span>
                  <span className="font-mono">
                    {attempt.status} · {attempt.score}/2
                  </span>
                </div>
                <p className="mt-1">{attempt.feedback}</p>
              </div>
            ))}
          </div>
        </details>
      </div>

      <div className="space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-950">聊天记录</h4>
            <Badge variant="outline">{snapshot.counts.conversations} 段</Badge>
          </div>
          <div className="mt-3 space-y-2">
            {recentConversations.length ? (
              recentConversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className="rounded-xl border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-slate-900">{conversation.title}</span>
                    <span className="text-xs text-slate-400">
                      {conversation.messageCount} 条消息
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
                    {conversation.lastUserMessage}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-500">还没有聊天记录。</p>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-950">上传资料</h4>
              <Badge variant="outline">{snapshot.counts.materials} 份</Badge>
            </div>
            <div className="mt-3 space-y-2 text-xs text-slate-600">
              {recentMaterials.length ? (
                recentMaterials.map((material) => (
                  <div key={material.id} className="truncate rounded-lg bg-white px-3 py-2">
                    {material.name}
                  </div>
                ))
              ) : (
                <p>尚未上传资料。</p>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-950">日历记忆</h4>
              <Badge variant="outline">{snapshot.counts.calendarEvents} 项</Badge>
            </div>
            <div className="mt-3 space-y-2 text-xs text-slate-600">
              {calendarFacts.length ? (
                calendarFacts.map((fact) => (
                  <div key={fact.key} className="rounded-lg bg-white px-3 py-2">
                    <div className="font-medium text-slate-900">{fact.value.title || fact.key}</div>
                    <div className="mt-0.5 text-slate-400">
                      {formatLocalDate(fact.value.startAt)} · {fact.value.status || 'planned'}
                    </div>
                  </div>
                ))
              ) : (
                <p>尚未创建日历事项。</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MutationEvidence({ mutation }: { mutation: MutationResponse | null }) {
  return (
    <Card className="rounded-2xl border-slate-200 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">本次临时运行的 before / after</CardTitle>
      </CardHeader>
      <CardContent>
        {mutation ? (
          <JsonBlock
            value={{
              action: mutation.action,
              delta: mutation.delta,
              result: mutation.result,
              before: mutation.before?.counts,
              after: mutation.after?.counts,
            }}
          />
        ) : (
          <p className="text-sm text-slate-500">
            每次运行都从人物基线创建一次性副本，再读取 before / after / delta；副本随后销毁。
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function CliMemoryRunEvidence({
  latestResult,
}: {
  latestResult: LocalMemoryActivityLatestResult | null;
}) {
  if (!latestResult?.cliRun || latestResult.mutation) return null;
  return (
    <Card className="rounded-2xl border-violet-200 bg-violet-50/40 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">命令行真实模型测试记录</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm leading-6 text-violet-950">
          这条记录由本地 CLI 直接调用模型并执行分层记忆门控后写入，已同步到本页面；它不伪造浏览器
          before / after。需要检查浏览器沙盒写入时，可在本页重新运行同一用例。
        </p>
        <JsonBlock value={latestResult.cliRun} />
      </CardContent>
    </Card>
  );
}

export function StudyMemoryList({
  memories,
  onDelete,
}: {
  memories: Snapshot['studyMemories'];
  onDelete?: (memoryId: string) => void;
}) {
  if (!memories.length) {
    return <p className="text-sm text-slate-500">当前没有匹配的 StudyMemory。</p>;
  }

  return (
    <div className="space-y-3">
      {memories.map((memory) => (
        <article key={memory.id} className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-slate-950">{memory.title}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge variant="secondary">{memory.kind}</Badge>
                <Badge variant="outline">{memory.source}</Badge>
                <Badge variant="outline">{memory.scope}</Badge>
              </div>
            </div>
            {onDelete ? (
              <Button
                size="icon"
                variant="ghost"
                aria-label="删除记忆"
                onClick={() => onDelete(memory.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            ) : null}
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{memory.text}</p>
          <details className="mt-3">
            <summary className="cursor-pointer text-xs font-medium text-slate-500">
              查看 memoryId 与来源引用
            </summary>
            <div className="mt-2">
              <JsonBlock
                value={{ id: memory.id, sourceReferences: memory.sourceReferences }}
                maxHeight="max-h-48"
              />
            </div>
          </details>
        </article>
      ))}
    </div>
  );
}

export function TestSteps({
  steps,
}: {
  steps: Array<{ title: string; action: string; evidence: string }>;
}) {
  return (
    <Card className="rounded-2xl border-slate-200 shadow-sm">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-base">本条包含 {steps.length} 个小测试</CardTitle>
          <Badge variant="outline">逐条人工核对</Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 lg:grid-cols-2">
        {steps.map((step, index) => (
          <article
            id={`memory-subtest-${index + 1}`}
            key={step.title}
            className="scroll-mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-full bg-slate-950 font-mono text-[11px] font-semibold text-white">
                {index + 1}
              </span>
              <h2 className="font-semibold text-slate-950">{step.title}</h2>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">{step.action}</p>
            <p className="mt-2 text-xs leading-5 text-emerald-700">验收证据：{step.evidence}</p>
          </article>
        ))}
      </CardContent>
    </Card>
  );
}

export function changedStudyMemories(mutation: MutationResponse | null) {
  if (!mutation) return [];
  const beforeById = new Map(mutation.before.studyMemories.map((memory) => [memory.id, memory]));
  return mutation.after.studyMemories
    .map((memory) => {
      const before = beforeById.get(memory.id);
      if (!before) return { change: '新增' as const, memory };
      const changed =
        before.title !== memory.title ||
        before.text !== memory.text ||
        before.kind !== memory.kind ||
        before.status !== memory.status ||
        before.updatedAt !== memory.updatedAt ||
        JSON.stringify(before.sourceReferences) !== JSON.stringify(memory.sourceReferences);
      return changed ? { change: '更新' as const, memory } : null;
    })
    .filter(
      (item): item is { change: '新增' | '更新'; memory: Snapshot['studyMemories'][number] } =>
        Boolean(item),
    );
}
