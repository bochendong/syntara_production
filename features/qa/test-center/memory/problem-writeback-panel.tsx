import { Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import type {
  LocalProblemWritebackCase,
  LocalMemoryTestUserFixture,
  LocalAttemptDiagnosisResponse,
} from '@/features/qa/test-center/memory/local-memory-test-store';
import type { LocalMemoryActivityLatestResult } from '@/features/qa/test-center/memory/local-memory-activity-result-store';
import {
  type Snapshot,
  type MutationResponse,
  changedStudyMemories,
  CliMemoryRunEvidence,
  formatLatestResultTime,
  StudyMemoryList,
} from './memory-lifecycle-evidence';

export function ProblemWritebackPanel({
  selectedProblemCase,
  snapshot,
  latestResult,
  lastMutation,
  selectedFixture,
  busy,
  onRun,
}: {
  selectedProblemCase: LocalProblemWritebackCase;
  snapshot: Snapshot | null;
  latestResult: LocalMemoryActivityLatestResult | null;
  lastMutation: MutationResponse | null;
  selectedFixture: LocalMemoryTestUserFixture;
  busy: string | null;
  onRun: () => Promise<void>;
}) {
  const changedMemories = changedStudyMemories(lastMutation);
  const result = lastMutation?.result as
    | {
        testCaseId?: string;
        fixtureUserId?: string;
        reusedProblem?: boolean;
        problem?: {
          id?: string;
          title?: string;
          prompt?: string;
          questionType?: string;
        };
        attempts?: Array<{
          id?: string;
          status?: 'ungraded' | 'failed' | 'partial' | 'passed';
          score?: number;
          maxScore?: number;
          answerPreview?: string;
          selectedOptionIds?: string[];
          submissionContext?: string;
          gradingSource?: 'platform_objective' | 'platform_ai' | 'not_graded';
          gradingReliable?: boolean;
          feedback?: string;
        }>;
        diagnosisResponse?: LocalAttemptDiagnosisResponse;
        workingMemory?: unknown;
        longTermMemory?: { id?: string } | null;
        longTermChange?: 'created' | 'revised' | 'skipped';
        gradingReliable?: boolean;
      }
    | undefined;
  const writeTargetUserId = lastMutation?.after.user.id || snapshot?.user.id || '';
  const ownershipMatches = Boolean(
    lastMutation &&
    result?.fixtureUserId === selectedFixture.userId &&
    lastMutation.before.user.id === writeTargetUserId &&
    lastMutation.after.user.id === writeTargetUserId,
  );
  const expectsNoMemory = selectedProblemCase.writeMode === 'no_memory';
  const resultMemoryFound =
    result?.gradingReliable === false
      ? expectsNoMemory &&
        changedMemories.length === 0 &&
        !result?.workingMemory &&
        !result?.longTermMemory
      : result?.longTermMemory?.id
        ? lastMutation?.after.studyMemories.some(
            (memory) => memory.id === result.longTermMemory?.id,
          )
        : (selectedProblemCase.writeMode === 'working_only' &&
            changedMemories.some(({ memory }) => memory.kind === 'working_state')) ||
          (selectedProblemCase.writeMode === 'no_memory' &&
            changedMemories.length === 0 &&
            !result?.workingMemory &&
            !result?.longTermMemory);
  const expectedLongTermChange = (() => {
    if (result?.gradingReliable === false) {
      return expectsNoMemory && result.longTermChange === 'skipped';
    }
    if (selectedProblemCase.writeMode === 'create_long_term') {
      return result?.longTermChange === 'created';
    }
    if (
      selectedProblemCase.writeMode === 'revise_long_term' ||
      selectedProblemCase.writeMode === 'strengthen_long_term'
    ) {
      return result?.longTermChange === 'revised';
    }
    return result?.longTermChange === 'skipped';
  })();
  const gradingGatePassed = Boolean(
    result &&
    (result.gradingReliable !== false ||
      (changedMemories.length === 0 && !result.workingMemory && !result.longTermMemory)),
  );
  const attemptDiagnosis = result?.diagnosisResponse?.diagnosis;
  const layerRoutingPassed = Boolean(
    attemptDiagnosis &&
    attemptDiagnosis.layerRouting.sourceOfTruth === 'problem_attempt' &&
    attemptDiagnosis.layerRouting.controlFacts === 'read_only' &&
    attemptDiagnosis.layerRouting.knowledgeBase === 'read_only' &&
    attemptDiagnosis.layerRouting.knowledgeCache === 'read_only' &&
    attemptDiagnosis.layerRouting.shortTerm ===
      (attemptDiagnosis.workingMemoryAction === 'update' ? 'overwrite' : 'skip') &&
    attemptDiagnosis.layerRouting.longTerm === attemptDiagnosis.durableMemoryAction,
  );
  const diagnosisEvidencePassed = Boolean(
    attemptDiagnosis &&
    (result?.gradingReliable === false
      ? attemptDiagnosis.workingMemoryAction === 'skip' &&
        attemptDiagnosis.durableMemoryAction === 'skip'
      : attemptDiagnosis.nextTeachingMove &&
        (attemptDiagnosis.masteredSignal || attemptDiagnosis.stuckPoint)),
  );
  const allResultChecksPass =
    ownershipMatches &&
    gradingGatePassed &&
    resultMemoryFound &&
    expectedLongTermChange &&
    layerRoutingPassed &&
    diagnosisEvidencePassed;
  const visibleQuestion = result?.problem?.prompt || selectedProblemCase.questionPrompt;
  const visibleQuestionType = result?.problem?.questionType || selectedProblemCase.questionType;
  const visibleAttempts = result?.attempts?.length
    ? result.attempts.map((attempt, index) => ({
        id: attempt.id,
        status: attempt.status || 'ungraded',
        score: attempt.score,
        maxScore: attempt.maxScore || selectedProblemCase.points,
        answer:
          attempt.answerPreview ||
          (attempt.selectedOptionIds?.length
            ? `选择：${attempt.selectedOptionIds.join('、')}`
            : '[没有提交答案]'),
        selectedOptionIds: attempt.selectedOptionIds || [],
        submissionContext: attempt.submissionContext,
        gradingSource: attempt.gradingSource,
        gradingReliable: attempt.gradingReliable === true,
        feedback: attempt.feedback || '',
        previewIndex: index,
      }))
    : selectedProblemCase.attempts.map((attempt, index) => ({
        id: undefined,
        status: 'ungraded' as const,
        score: undefined,
        maxScore: selectedProblemCase.points,
        answer:
          attempt.answer ||
          (attempt.selectedOptionIds?.length
            ? `选择：${attempt.selectedOptionIds.join('、')}`
            : '[没有提交答案]'),
        selectedOptionIds: attempt.selectedOptionIds || [],
        submissionContext: attempt.submissionContext,
        gradingSource: undefined,
        gradingReliable: false,
        feedback: '运行测试后由平台判题，此处不预设正误或分数。',
        previewIndex: index,
      }));

  return (
    <section className="space-y-5">
      <CliMemoryRunEvidence latestResult={latestResult} />
      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-slate-950 hover:bg-slate-950">{selectedFixture.name}</Badge>
                <Badge variant="outline">{selectedProblemCase.relationLabel}</Badge>
                <Badge variant="outline">{selectedProblemCase.chapter}</Badge>
              </div>
              <CardTitle className="mt-3 text-xl">{selectedProblemCase.title}</CardTitle>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {selectedProblemCase.description}
              </p>
            </div>
            <Button
              className="shrink-0 bg-slate-950 hover:bg-slate-800"
              onClick={onRun}
              disabled={busy !== null}
            >
              {busy === 'record_problem_attempts' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              {busy === 'record_problem_attempts' ? '平台判题中' : '运行这个测试'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 rounded-xl bg-sky-50 px-4 py-3 text-xs leading-5 text-sky-900 sm:flex-row sm:items-center sm:justify-between">
            <span>
              课程资料：{selectedProblemCase.sourceTitle || selectedProblemCase.chapter}
              {selectedProblemCase.sourceFilename
                ? ` · queue/CSC148/${selectedProblemCase.sourceFilename}`
                : ''}
            </span>
            <span className="shrink-0 font-medium">
              {latestResult
                ? `最新保存 ${formatLatestResultTime(latestResult.updatedAt)}`
                : '未运行'}
            </span>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{visibleQuestionType}</Badge>
              <Badge variant="outline">{selectedProblemCase.difficulty}</Badge>
              <span className="text-xs text-slate-500">{selectedProblemCase.concept}</span>
            </div>
            <div className="mt-3 text-xs font-semibold text-slate-500">用户做的题目</div>
            <div className="mt-1 font-semibold text-slate-950">
              {selectedProblemCase.problemTitle}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
              {visibleQuestion}
            </p>
            {selectedProblemCase.options?.length ? (
              <div className="mt-3 grid gap-2">
                {selectedProblemCase.options.map((option) => (
                  <div
                    key={option.id}
                    className="flex gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-5 text-slate-700"
                  >
                    <span className="font-mono font-semibold text-slate-950">{option.id}</span>
                    <span>{option.text}</span>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-600">
              满分 {selectedProblemCase.points} 分 · 运行时判题 ·{' '}
              {selectedProblemCase.options?.length ? '平台选项判题' : '平台 AI 评分'}
            </div>
            <details className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                查看判题参考与评分 rubric（人工验收用）
              </summary>
              <div className="mt-3 space-y-3 text-xs leading-5 text-slate-600">
                <div>
                  <div className="font-semibold text-slate-900">参考答案</div>
                  <div className="mt-1 whitespace-pre-wrap">
                    {Array.isArray(selectedProblemCase.referenceAnswer)
                      ? selectedProblemCase.referenceAnswer.join('、')
                      : selectedProblemCase.referenceAnswer}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-900">评分 rubric</div>
                  <div className="mt-1 whitespace-pre-wrap">{selectedProblemCase.rubric}</div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2">
                  这里展示的是平台判题依据，不是预先写入用户提交的正误或分数。
                </div>
              </div>
            </details>
            {result?.problem?.id ? (
              <div className="mt-2 break-all font-mono text-[10px] text-slate-400">
                problemId: {result.problem.id}
              </div>
            ) : null}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-500">用户提交的答案</h3>
              <Badge variant="outline">{visibleAttempts.length} 次提交</Badge>
            </div>
            <div className="space-y-3">
              {visibleAttempts.map((attempt, index) => (
                <article
                  key={attempt.id || `${selectedProblemCase.id}-${attempt.previewIndex}`}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-semibold text-slate-600">
                        {index + 1}
                      </span>
                      <Badge
                        className={
                          attempt.status === 'passed'
                            ? 'bg-emerald-600 hover:bg-emerald-600'
                            : attempt.status === 'partial'
                              ? 'bg-amber-500 hover:bg-amber-500'
                              : attempt.status === 'failed'
                                ? 'bg-rose-600 hover:bg-rose-600'
                                : 'bg-slate-500 hover:bg-slate-500'
                        }
                      >
                        {attempt.status === 'ungraded'
                          ? attempt.id
                            ? '未判题'
                            : '待平台判题'
                          : `${attempt.status} · ${attempt.score}/${attempt.maxScore}`}
                      </Badge>
                    </div>
                    {attempt.id ? (
                      <span className="font-mono text-[10px] text-slate-400">
                        attemptId: {attempt.id}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">运行后生成 attemptId</span>
                    )}
                  </div>
                  <div className="mt-3 rounded-lg bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-100 whitespace-pre-wrap">
                    {attempt.answer}
                  </div>
                  {attempt.selectedOptionIds.length ? (
                    <div className="mt-2 text-xs font-medium text-slate-700">
                      提交选项：{attempt.selectedOptionIds.join('、')}
                    </div>
                  ) : null}
                  {attempt.submissionContext ? (
                    <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                      {attempt.submissionContext}
                    </div>
                  ) : null}
                  <div className="mt-2 text-xs leading-5 text-slate-500">
                    {attempt.gradingSource === 'platform_ai'
                      ? 'AI 评分'
                      : attempt.gradingSource === 'platform_objective'
                        ? '选项判题'
                        : '判题状态'}
                    ：{attempt.feedback}
                  </div>
                  {attempt.id && !attempt.gradingReliable ? (
                    <div className="mt-2 text-xs font-medium text-rose-700">
                      判题结果不可信：只保留 attempt，不允许写入学习记忆。
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-sky-50 p-4">
            <div className="text-xs font-semibold text-sky-700">预期记忆变化</div>
            <p className="mt-2 text-sm leading-6 text-sky-950">
              {selectedProblemCase.expectedMemoryChange}
            </p>
          </div>
        </CardContent>
      </Card>

      {attemptDiagnosis ? (
        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">从真实作答证据生成的教学诊断</CardTitle>
              <div className="flex gap-2">
                <Badge variant="outline">{result?.diagnosisResponse?.model || '未知模型'}</Badge>
                <Badge variant="outline">置信度 {attemptDiagnosis.confidence}</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {[
                ['知识点', attemptDiagnosis.knowledgePoint],
                ['掌握证据', attemptDiagnosis.masteredSignal || '本轮无足够证据'],
                ['薄弱点', attemptDiagnosis.stuckPoint || '本轮无足够证据'],
                ['可能原因', attemptDiagnosis.cause || '证据不足，不猜原因'],
                ['下一教学动作', attemptDiagnosis.nextTeachingMove],
                ['长期门槛理由', attemptDiagnosis.durableMemoryReason],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 p-4">
                  <div className="text-[11px] font-semibold text-slate-500">{label}</div>
                  <div className="mt-2 text-sm leading-6 text-slate-800">{value}</div>
                </div>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <Badge variant="outline">事实层：Attempt</Badge>
              <Badge variant="outline">短期：{attemptDiagnosis.layerRouting.shortTerm}</Badge>
              <Badge variant="outline">长期：{attemptDiagnosis.layerRouting.longTerm}</Badge>
              <Badge variant="outline">控制事实：只读</Badge>
              <Badge variant="outline">知识库：只读</Badge>
              <Badge variant="outline">缓存：只读</Badge>
            </div>
            {attemptDiagnosis.evidenceFromAttempt.length ? (
              <div className="rounded-xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950">
                学生证据摘录：{attemptDiagnosis.evidenceFromAttempt.join('；')}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">本次实际新增或更新的记忆</CardTitle>
              <p className="mt-1 text-xs text-slate-500">
                这里只比较最新一次运行的 before / after；IndexedDB 同一用例会覆盖旧结果。
              </p>
            </div>
            {lastMutation ? <Badge variant="outline">{changedMemories.length} 条变化</Badge> : null}
          </div>
        </CardHeader>
        <CardContent>
          {!lastMutation ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
              点击“运行这个测试”后，这里只显示真正发生变化的记忆。
            </div>
          ) : changedMemories.length ? (
            <div className="space-y-4">
              {changedMemories.map(({ change, memory }) => (
                <div key={memory.id}>
                  <div className="mb-2 flex items-center gap-2">
                    <Badge
                      className={
                        change === '新增'
                          ? 'bg-emerald-600 hover:bg-emerald-600'
                          : 'bg-amber-500 hover:bg-amber-500'
                      }
                    >
                      {change}
                    </Badge>
                    <span className="font-mono text-[11px] text-slate-400">{memory.id}</span>
                  </div>
                  <StudyMemoryList memories={[memory]} />
                </div>
              ))}
            </div>
          ) : expectsNoMemory ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-5 text-sm leading-6 text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="size-4" /> 0 条记忆变化，符合预期
              </div>
              <p className="mt-1">
                题目和超时 attempt
                已保留为业务记录，但没有答案内容，系统没有猜测掌握、薄弱点或下一教学动作。
              </p>
            </div>
          ) : result?.gradingReliable === false ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-5 text-sm leading-6 text-amber-950">
              <div className="font-semibold">评分没有返回可信结果，已阻止记忆写入</div>
              <p className="mt-1">
                attempt 已作为业务记录保留，但本场景预期的学习记忆没有生成；请恢复评分服务后重跑。
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-rose-50 px-4 py-5 text-sm text-rose-900">
              本次没有产生预期的记忆变化，测试不通过。
            </div>
          )}
        </CardContent>
      </Card>

      {lastMutation ? (
        <Card
          className={`rounded-2xl shadow-sm ${allResultChecksPass ? 'border-emerald-200 bg-emerald-50/40' : 'border-rose-200 bg-rose-50/40'}`}
        >
          <CardHeader>
            <CardTitle className="text-base">写入用户归属确认</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-white p-3">
                <div className="text-[11px] text-slate-400">模拟人物</div>
                <div className="mt-1 font-semibold text-slate-950">{selectedFixture.name}</div>
                <div className="mt-1 break-all font-mono text-[10px] text-slate-500">
                  基线：{selectedFixture.userId}
                </div>
              </div>
              <div className="rounded-xl bg-white p-3">
                <div className="text-[11px] text-slate-400">本次实际写入 userId</div>
                <div className="mt-1 break-all font-mono text-xs text-slate-800">
                  {writeTargetUserId}
                </div>
                <Badge variant="outline" className="mt-2 text-[10px] text-amber-700">
                  一次性本地副本
                </Badge>
              </div>
              <div className="rounded-xl bg-white p-3">
                <div className="text-[11px] text-slate-400">来源记录</div>
                <div className="mt-1 text-sm font-medium text-slate-900">
                  {result?.reusedProblem ? '复用已有 problemId' : '创建新 problemId'}
                </div>
                <div className="mt-1 break-all font-mono text-[10px] text-slate-500">
                  {result?.problem?.id || '—'} · {result?.attempts?.length || 0} attempts
                </div>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <div
                className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-3 text-sm ${ownershipMatches ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-900'}`}
              >
                {ownershipMatches ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <XCircle className="size-4 shrink-0" />
                )}
                before / after userId {ownershipMatches ? '一致' : '不一致'}
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-3 text-sm ${gradingGatePassed ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-900'}`}
              >
                {gradingGatePassed ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <XCircle className="size-4 shrink-0" />
                )}
                判题安全门：{result?.gradingReliable === false ? '已拦截' : '可信'}
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-3 text-sm ${resultMemoryFound ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-900'}`}
              >
                {resultMemoryFound ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <XCircle className="size-4 shrink-0" />
                )}
                记忆结果符合本场景：{resultMemoryFound ? '是' : '否'}
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-3 text-sm ${expectedLongTermChange ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-900'}`}
              >
                {expectedLongTermChange ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <XCircle className="size-4 shrink-0" />
                )}
                长期写入策略符合场景：{expectedLongTermChange ? '是' : '否'}
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-3 text-sm ${diagnosisEvidencePassed ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-900'}`}
              >
                {diagnosisEvidencePassed ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <XCircle className="size-4 shrink-0" />
                )}
                诊断来自已提交证据：{diagnosisEvidencePassed ? '是' : '否'}
              </div>
              <div
                className={`flex items-center gap-2 rounded-xl border bg-white px-3 py-3 text-sm ${layerRoutingPassed ? 'border-emerald-200 text-emerald-900' : 'border-rose-200 text-rose-900'}`}
              >
                {layerRoutingPassed ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : (
                  <XCircle className="size-4 shrink-0" />
                )}
                分层路由不污染 KB/cache：{layerRoutingPassed ? '是' : '否'}
              </div>
            </div>
            <p
              className={`text-xs leading-5 ${allResultChecksPass ? 'text-emerald-800' : 'text-rose-800'}`}
            >
              测试写入发生在该人物的一次性本地副本中；读取 after
              证据后副本立即销毁，人物基线不会被污染。
            </p>
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}
