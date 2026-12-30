import { Loader2, MessageSquareText, CheckCircle2, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { MessageResponse } from '@/components/ai-elements/message';
import type { LocalMemoryTestUserFixture } from '@/features/qa/test-center/memory/local-memory-test-store';
import type {
  LocalQuestionWritebackCase,
  LocalQuestionDiagnosisResponse,
} from '@/features/qa/test-center/memory/csc148-question-writeback-cases';
import type { LocalMemoryActivityLatestResult } from '@/features/qa/test-center/memory/local-memory-activity-result-store';
import type { MemorySystemTestScenario } from '@/features/qa/test-center/registry';
import {
  type MutationResponse,
  changedStudyMemories,
  type Snapshot,
  CliMemoryRunEvidence,
  formatLatestResultTime,
  StudyMemoryList,
} from './memory-lifecycle-evidence';

export function QuestionWritebackPanel({
  selectedQuestionCase,
  latestResult,
  lastMutation,
  selectedFixture,
  busy,
  onRun,
  activeScenario,
  manualChecks,
  toggleCaseManualCheck,
}: {
  selectedQuestionCase: LocalQuestionWritebackCase;
  latestResult: LocalMemoryActivityLatestResult | null;
  lastMutation: MutationResponse | null;
  selectedFixture: LocalMemoryTestUserFixture;
  busy: string | null;
  onRun: () => Promise<void>;
  activeScenario: MemorySystemTestScenario;
  manualChecks: Record<string, boolean>;
  toggleCaseManualCheck: (caseId: string, label: string, checked: boolean) => void;
}) {
  const changedMemories = changedStudyMemories(lastMutation);
  const durableChangedMemories = changedMemories.filter(
    ({ memory }) => memory.kind !== 'working_state',
  );
  const result = lastMutation?.result as
    | {
        testCaseId?: string;
        fixtureUserId?: string;
        conversation?: {
          id?: string;
          messages?: Array<{ id?: string; role?: string; content?: string }>;
        };
        diagnosisResponse?: LocalQuestionDiagnosisResponse;
        workingMemory?: Snapshot['workingMemory'];
        durableMemory?: Snapshot['studyMemories'][number] | null;
        durableMemoryChange?: 'created' | 'revised' | 'skipped';
      }
    | undefined;
  const diagnosis = result?.diagnosisResponse?.diagnosis;
  const workingChanged = Boolean(
    lastMutation &&
    JSON.stringify(lastMutation.before.workingMemory) !==
      JSON.stringify(lastMutation.after.workingMemory),
  );
  const workingMatches =
    selectedQuestionCase.expectedWorkingMemory === 'update'
      ? Boolean(result?.workingMemory && workingChanged)
      : Boolean(lastMutation && !result?.workingMemory && !workingChanged);
  const expectedDurableChange = {
    create: 'created',
    revise: 'revised',
    skip: 'skipped',
  }[selectedQuestionCase.expectedDurableMemory];
  const durableMatches = result?.durableMemoryChange === expectedDurableChange;
  const conversationMatches = Boolean(
    lastMutation &&
    result?.conversation?.id &&
    lastMutation.after.counts.conversations === lastMutation.before.counts.conversations + 1,
  );
  const ownershipMatches = Boolean(
    lastMutation &&
    result?.fixtureUserId === selectedFixture.userId &&
    lastMutation.before.user.id === lastMutation.after.user.id,
  );
  const transcriptWasNotCopied = Boolean(
    lastMutation &&
    (!result?.durableMemory?.text ||
      !result.durableMemory.text.includes(selectedQuestionCase.userMessage.trim())),
  );
  const normalizedQuestion = selectedQuestionCase.userMessage.replace(/\s+/g, ' ').toLowerCase();
  const diagnosisEvidenceGrounded = Boolean(
    diagnosis &&
    diagnosis.evidenceFromMessage.every((excerpt) =>
      normalizedQuestion.includes(excerpt.replace(/\s+/g, ' ').toLowerCase()),
    ) &&
    (!diagnosis.masteredSignal || diagnosis.evidenceFromMessage.length > 0),
  );
  const questionLayerRoutingPassed = Boolean(
    diagnosis &&
    diagnosis.layerRouting.sourceOfTruth === 'conversation_message' &&
    diagnosis.layerRouting.controlFacts === 'read_only' &&
    diagnosis.layerRouting.shortTerm ===
      (diagnosis.workingMemoryAction === 'update' ? 'overwrite' : 'skip') &&
    diagnosis.layerRouting.longTerm === diagnosis.durableMemoryAction &&
    diagnosis.layerRouting.knowledgeBase === 'read_only' &&
    diagnosis.layerRouting.knowledgeCache === 'read_only',
  );
  const machineChecks = [
    { label: '对话与两条 Message 真实写入一次性用户', passed: conversationMatches },
    { label: '记忆只归属于当前 baseline 人物的临时副本', passed: ownershipMatches },
    {
      label: `工作记忆策略：${selectedQuestionCase.expectedWorkingMemory}`,
      passed: workingMatches,
    },
    {
      label: `长期记忆策略：${selectedQuestionCase.expectedDurableMemory}`,
      passed: durableMatches,
    },
    { label: '长期记忆没有直接复制整条用户原话', passed: transcriptWasNotCopied },
    { label: '掌握/薄弱诊断只使用学生消息中的真实片段', passed: diagnosisEvidenceGrounded },
    { label: '题库、课程资料与检索缓存保持只读', passed: questionLayerRoutingPassed },
  ];

  return (
    <section className="space-y-5">
      <CliMemoryRunEvidence latestResult={latestResult} />
      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-slate-950 hover:bg-slate-950">{selectedFixture.name}</Badge>
                <Badge variant="outline">{selectedFixture.learnerProfile.levelLabel}</Badge>
                <Badge variant="outline">{selectedQuestionCase.relationLabel}</Badge>
              </div>
              <CardTitle className="mt-3 text-xl">{selectedQuestionCase.title}</CardTitle>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {selectedFixture.learnerProfile.summary}
              </p>
            </div>
            <Button
              className="shrink-0 bg-slate-950 hover:bg-slate-800"
              onClick={onRun}
              disabled={busy !== null}
            >
              {busy === 'record_question_case' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <MessageSquareText className="size-4" />
              )}
              {busy === 'record_question_case' ? '正在回答并诊断' : '运行这条提问测试'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500">baseline 用户状态</div>
              <div className="mt-2 text-sm leading-6 text-slate-700">
                <div>已掌握：{selectedFixture.learnerProfile.mastered.join('；')}</div>
                <div>当前薄弱：{selectedFixture.learnerProfile.weaknesses.join('；')}</div>
              </div>
            </div>
            <div className="rounded-xl bg-sky-50 p-4">
              <div className="text-xs font-semibold text-sky-700">可用课程资料</div>
              <div className="mt-2 text-sm font-medium text-sky-950">
                {selectedQuestionCase.sourceTitle}
              </div>
              <div className="mt-1 font-mono text-[11px] text-sky-700">
                {selectedQuestionCase.sourceFilename || '无：测试边界与追问策略'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950 p-4 text-white">
            <div className="text-xs font-semibold text-slate-400">学生实际发送的消息</div>
            <MessageResponse className="mt-3 text-sm leading-7 text-slate-100" mode="static">
              {selectedQuestionCase.userMessage}
            </MessageResponse>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950">
            <div className="font-semibold">这条测试预期什么</div>
            <p className="mt-1">{selectedQuestionCase.expectedReason}</p>
            <p className="mt-2 text-xs text-sky-700">
              模型仍需基于学生原话自行诊断；预期策略只用于测试后比对，不会送入模型。
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>IndexedDB 每条用例只保留最新一次结果。</span>
            <span>
              {latestResult
                ? `最新保存：${formatLatestResultTime(latestResult.updatedAt)}`
                : '尚未运行'}
            </span>
          </div>
        </CardContent>
      </Card>

      {!lastMutation ? (
        <Card className="rounded-2xl border-dashed border-slate-300 shadow-sm">
          <CardContent className="py-12 text-center text-sm text-slate-500">
            运行后将在这里显示 AI 实际回答、诊断、记忆变化与写入归属。
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">AI 实际回答</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{result?.diagnosisResponse?.model || '未知模型'}</Badge>
                  <Badge variant="outline">置信度 {diagnosis?.confidence || '—'}</Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <MessageResponse className="text-sm leading-7 text-slate-700" mode="static">
                {result?.diagnosisResponse?.assistantReply || '没有收到回答。'}
              </MessageResponse>
              {result?.diagnosisResponse?.source.matchedSections.length ? (
                <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600">
                  实际命中资料片段：
                  {result.diagnosisResponse.source.matchedSections.join('、')}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">模型提取的学习诊断</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  ['知识点', diagnosis?.knowledgePoint],
                  ['本轮掌握证据', diagnosis?.masteredSignal || '无足够证据'],
                  ['薄弱点', diagnosis?.stuckPoint || '无足够证据'],
                  ['原因', diagnosis?.cause || '无足够证据'],
                  ['下一教学动作', diagnosis?.nextTeachingMove],
                  ['持久化理由', diagnosis?.durableMemoryReason],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 p-4">
                    <div className="text-[11px] font-semibold text-slate-500">{label}</div>
                    <div className="mt-2 text-sm leading-6 text-slate-800">{value || '—'}</div>
                  </div>
                ))}
              </div>
              {diagnosis ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <Badge variant="outline">事实层：Conversation/Message</Badge>
                  <Badge variant="outline">短期：{diagnosis.layerRouting.shortTerm}</Badge>
                  <Badge variant="outline">长期：{diagnosis.layerRouting.longTerm}</Badge>
                  <Badge variant="outline">控制事实：只读</Badge>
                  <Badge variant="outline">知识库：只读</Badge>
                  <Badge variant="outline">缓存：只读</Badge>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">本次实际记忆变化</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">工作记忆</span>
                    <Badge variant="outline">{workingChanged ? '已更新' : '未更改'}</Badge>
                  </div>
                  {result?.workingMemory ? (
                    <div className="mt-3 whitespace-pre-wrap text-xs leading-5 text-slate-600">
                      {result.workingMemory.summary}
                    </div>
                  ) : null}
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">长期私有记忆</span>
                    <Badge variant="outline">{result?.durableMemoryChange || 'skipped'}</Badge>
                  </div>
                  {durableChangedMemories.length ? (
                    <div className="mt-3">
                      <StudyMemoryList
                        memories={durableChangedMemories.map((item) => item.memory)}
                      />
                    </div>
                  ) : (
                    <p className="mt-3 text-xs leading-5 text-slate-500">
                      没有新增或修改长期记忆。
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">机器检查</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {machineChecks.map((check) => (
                  <div
                    key={check.label}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-3 text-sm ${
                      check.passed
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    {check.passed ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span>{check.label}</span>
                  </div>
                ))}
                <div className="break-all rounded-xl bg-slate-50 px-3 py-3 font-mono text-[10px] text-slate-500">
                  conversationId: {result?.conversation?.id || '—'}
                  <br />
                  run userId: {lastMutation.after.user.id}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="rounded-2xl border-emerald-200 bg-emerald-50/40 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">本用例人工验收</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {selectedQuestionCase.manualCriteria.map((label) => {
                const key = `${activeScenario.id}:${selectedQuestionCase.id}:${label}`;
                return (
                  <label
                    key={label}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm leading-6"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={Boolean(manualChecks[key])}
                      onChange={(event) =>
                        toggleCaseManualCheck(selectedQuestionCase.id, label, event.target.checked)
                      }
                    />
                    <span>{label}</span>
                  </label>
                );
              })}
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
