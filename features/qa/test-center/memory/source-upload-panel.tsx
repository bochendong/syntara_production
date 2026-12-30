import {
  Loader2,
  FileUp,
  HardDrive,
  BrainCircuit,
  BookOpen,
  ImageIcon,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import type { LocalMemoryTestUserFixture } from '@/features/qa/test-center/memory/local-memory-test-store';
import type { Csc148SourceUploadCase } from '@/features/qa/test-center/memory/csc148-source-upload-cases';
import type { LocalSourceUploadLatestResult } from '@/features/qa/test-center/memory/local-memory-source-test-result-store';
import { PlatformFlowResultPreview } from '@/features/qa/test-center/workspace/platform-flow-result-preview';
import type { PlatformFlowOutput } from '@/features/qa/test-center/workspace/types';
import {
  type Snapshot,
  type MutationResponse,
  type SourceResultView,
  changedStudyMemories,
  formatLatestResultTime,
  StudyMemoryList,
} from './memory-lifecycle-evidence';

export function SourceUploadPanel({
  selectedSourceCase,
  selectedFixture,
  snapshot,
  sourceMemoryMutation,
  sourceNotebookMutation,
  sourceCoverMutation,
  sourceResultView,
  setSourceResultView,
  sourceStageErrors,
  selectedSourceLatestResult,
  sourceRunPhase,
  busy,
  onRun,
}: {
  selectedSourceCase: Csc148SourceUploadCase;
  selectedFixture: LocalMemoryTestUserFixture;
  snapshot: Snapshot | null;
  sourceMemoryMutation: MutationResponse | null;
  sourceNotebookMutation: MutationResponse | null;
  sourceCoverMutation: MutationResponse | null;
  sourceResultView: SourceResultView;
  setSourceResultView: (view: SourceResultView) => void;
  sourceStageErrors: Partial<Record<SourceResultView, string>>;
  selectedSourceLatestResult: LocalSourceUploadLatestResult | null;
  sourceRunPhase: string;
  busy: string | null;
  onRun: () => Promise<void>;
}) {
  const changedMemories = changedStudyMemories(sourceMemoryMutation);
  const result = Object.assign(
    {},
    sourceMemoryMutation?.result as object | undefined,
    sourceNotebookMutation?.result as object | undefined,
    sourceCoverMutation?.result as object | undefined,
  ) as
    | {
        testCaseId?: string;
        fixtureUserId?: string;
        source?: {
          queuePath?: string;
          filename?: string;
          size?: number;
          modifiedAt?: number;
          material?: { id?: string; name?: string; size?: number; mimeType?: string };
        };
        memory?: {
          action?: 'created' | 'merged';
          matchedMemoryId?: string | null;
          item?: { id?: string; title?: string };
          contractKey?: string;
        };
        notebook?: {
          material?: { id?: string; name?: string; size?: number; mimeType?: string };
          filename?: string;
          content?: string;
          output?: Extract<PlatformFlowOutput, { kind: 'notebook' }>;
        };
        cover?: {
          material?: { id?: string; name?: string; size?: number; mimeType?: string };
          filename?: string;
          output?: Extract<PlatformFlowOutput, { kind: 'image' }>;
        };
      }
    | undefined;
  const expectedMemoryAction = selectedSourceCase.baselineHasContract ? 'merged' : 'created';
  const writeTargetUserId = sourceMemoryMutation?.after.user.id || snapshot?.user.id || '';
  const ownershipMatches = Boolean(
    sourceMemoryMutation &&
    result?.fixtureUserId === selectedFixture.userId &&
    sourceMemoryMutation.before.user.id === writeTargetUserId &&
    sourceMemoryMutation.after.user.id === writeTargetUserId,
  );
  const notebookMaterialIds = new Set(
    sourceNotebookMutation?.after.sources.materials.map((item) => item.id) || [],
  );
  const coverMaterialIds = new Set(
    sourceCoverMutation?.after.sources.materials.map((item) => item.id) || [],
  );
  const notebookSaved = Boolean(
    result?.notebook?.material?.id && notebookMaterialIds.has(result.notebook.material.id),
  );
  const coverSaved = Boolean(
    result?.cover?.material?.id && coverMaterialIds.has(result.cover.material.id),
  );
  const memoryActionMatches = result?.memory?.action === expectedMemoryAction;
  const memoryResultExists = Boolean(
    result?.memory?.item?.id &&
    sourceMemoryMutation?.after.studyMemories.some(
      (memory) => memory.id === result.memory?.item?.id,
    ),
  );
  const resultChecks: Record<SourceResultView, boolean> = {
    memory: ownershipMatches && memoryActionMatches && memoryResultExists,
    notebook: notebookSaved && result?.notebook?.output?.kind === 'notebook',
    cover: coverSaved && result?.cover?.output?.kind === 'image',
  };
  const selectedResultAvailable =
    sourceResultView === 'memory'
      ? Boolean(sourceMemoryMutation)
      : sourceResultView === 'notebook'
        ? Boolean(sourceNotebookMutation)
        : Boolean(sourceCoverMutation);
  const selectedStageError =
    sourceStageErrors[sourceResultView] || selectedSourceLatestResult?.runError || undefined;

  return (
    <section className="space-y-5">
      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-slate-950 hover:bg-slate-950">{selectedFixture.name}</Badge>
                <Badge variant="outline">{selectedSourceCase.chapter}</Badge>
                <Badge variant="outline">
                  {selectedSourceCase.baselineHasContract ? '已有相似契约' : '首次出现的契约'}
                </Badge>
              </div>
              <CardTitle className="mt-3 text-xl">{selectedSourceCase.title}</CardTitle>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {selectedSourceCase.description}
              </p>
            </div>
            <Button
              className="shrink-0 bg-slate-950 hover:bg-slate-800"
              onClick={onRun}
              disabled={busy !== null}
            >
              {busy === 'record_source_upload_case' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileUp className="size-4" />
              )}
              {busy === 'record_source_upload_case' ? '处理教师笔记本中' : '运行这份文件的三项测试'}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <span>
              一次运行依次完成：记忆写入 → 第一阶段结构化笔记生成 → 第一阶段正式图片生成。
            </span>
            <span className="shrink-0 font-medium text-slate-900">
              {sourceRunPhase || '等待运行'}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="border-b border-slate-100 bg-slate-50/70 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-base">本次上传产生的三个结果</CardTitle>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                使用切换器分别验收记忆更新、结构化学习笔记本和正式生成封面。
              </p>
              {selectedSourceLatestResult ? (
                <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <HardDrive className="size-3.5" />
                  本地仅保留该用例的最新结果 ·{' '}
                  {formatLatestResultTime(selectedSourceLatestResult.updatedAt)}
                </div>
              ) : null}
            </div>
            <div
              role="tablist"
              aria-label="资料上传测试结果切换"
              className="grid w-full gap-1 rounded-xl border border-slate-200 bg-white p-1 lg:w-[560px] lg:grid-cols-3"
            >
              {(
                [
                  { id: 'memory', label: '记忆更新', icon: BrainCircuit },
                  { id: 'notebook', label: '学习笔记本', icon: BookOpen },
                  { id: 'cover', label: '封面图', icon: ImageIcon },
                ] as const
              ).map((view) => {
                const Icon = view.icon;
                const selected = sourceResultView === view.id;
                return (
                  <button
                    key={view.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSourceResultView(view.id)}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                      selected
                        ? 'bg-slate-950 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                    }`}
                  >
                    <Icon className="size-4" />
                    {view.label}
                    {resultChecks[view.id] ? (
                      <CheckCircle2 className="size-3.5 text-emerald-400" />
                    ) : sourceStageErrors[view.id] ? (
                      <XCircle className="size-3.5 text-rose-400" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          {!selectedResultAvailable ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-8 text-center">
              {selectedStageError ? (
                <XCircle className="size-9 text-rose-500" />
              ) : busy === 'record_source_upload_case' ? (
                <Loader2 className="size-9 animate-spin text-violet-600" />
              ) : sourceResultView === 'memory' ? (
                <BrainCircuit className="size-9 text-slate-300" />
              ) : sourceResultView === 'notebook' ? (
                <BookOpen className="size-9 text-slate-300" />
              ) : (
                <ImageIcon className="size-9 text-slate-300" />
              )}
              <div
                className={`mt-4 font-semibold ${selectedStageError ? 'text-rose-900' : 'text-slate-900'}`}
              >
                {selectedStageError
                  ? `${sourceResultView === 'memory' ? '记忆更新' : sourceResultView === 'notebook' ? '学习笔记本' : '封面图'}执行失败`
                  : busy === 'record_source_upload_case'
                    ? sourceRunPhase
                    : '运行后在这里验收结果'}
              </div>
              <p
                className={`mt-2 max-w-lg text-sm leading-6 ${selectedStageError ? 'text-rose-700' : 'text-slate-500'}`}
              >
                {selectedStageError || '笔记本和封面会直接复用第一阶段的生成链路与人工验收界面。'}
              </p>
            </div>
          ) : sourceResultView === 'memory' ? (
            <div role="tabpanel" className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-950">
                    本次实际新增或合并的记忆
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    只显示真正发生变化的 StudyMemory，并核对写入用户。
                  </p>
                </div>
                <Badge
                  className={
                    result?.memory?.action === 'merged'
                      ? 'bg-amber-500 hover:bg-amber-500'
                      : 'bg-emerald-600 hover:bg-emerald-600'
                  }
                >
                  {result?.memory?.action === 'merged' ? '合并已有记忆' : '新增记忆'}
                </Badge>
              </div>

              {changedMemories.length ? (
                changedMemories.map(({ change, memory }) => (
                  <div key={memory.id}>
                    <div className="mb-2 flex items-center gap-2">
                      <Badge variant="outline">{change}</Badge>
                      <span className="break-all font-mono text-[10px] text-slate-400">
                        {memory.id}
                      </span>
                    </div>
                    <StudyMemoryList memories={[memory]} />
                  </div>
                ))
              ) : (
                <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">
                  没有检测到可核验的记忆变化。
                </div>
              )}

              <div className="grid gap-3 lg:grid-cols-[1fr_1.2fr]">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-600">
                  <div className="font-semibold text-slate-900">去重判断</div>
                  <div className="mt-2 font-mono">contractKey: {result?.memory?.contractKey}</div>
                  <div>
                    期望 {expectedMemoryAction} · 实际 {result?.memory?.action}
                  </div>
                </div>
                <div className="rounded-xl bg-violet-50 p-4">
                  <div className="text-xs font-semibold text-violet-700">对学生后续体验的优化</div>
                  <p className="mt-2 text-sm leading-6 text-violet-950">
                    {selectedSourceCase.futureTeachingUse}
                  </p>
                </div>
              </div>

              <details className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <summary className="cursor-pointer text-sm font-semibold text-slate-800">
                  查看写入或合并的课程规则
                </summary>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
                  {selectedSourceCase.memoryRules.map((rule) => (
                    <li key={rule} className="flex gap-2">
                      <span className="text-violet-600">•</span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </details>

              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  ['写入一次性 userId', ownershipMatches],
                  ['记忆新增/合并策略正确', memoryActionMatches && memoryResultExists],
                  ['人物基线未被污染', Boolean(sourceMemoryMutation)],
                ].map(([label, passed]) => (
                  <div
                    key={String(label)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-3 text-sm ${
                      passed
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    {passed ? (
                      <CheckCircle2 className="size-4 shrink-0" />
                    ) : (
                      <XCircle className="size-4 shrink-0" />
                    )}
                    {label}
                  </div>
                ))}
              </div>
            </div>
          ) : sourceResultView === 'notebook' ? (
            <div role="tabpanel" className="space-y-5">
              <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="size-4" />
                  第一阶段结构化笔记生成链路 · 最新测试结果已保存到本地 IndexedDB
                </span>
                <span className="break-all font-mono text-[10px] text-emerald-700">
                  {result?.notebook?.filename} · {result?.notebook?.material?.id}
                </span>
              </div>
              {result?.notebook?.output ? (
                <PlatformFlowResultPreview output={result.notebook.output} />
              ) : (
                <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">
                  没有收到第一阶段结构化笔记生成结果。
                </div>
              )}
            </div>
          ) : (
            <div role="tabpanel" className="space-y-5">
              <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="size-4" />
                  第一阶段正式图片生成链路 · 最新测试结果已保存到本地 IndexedDB
                </span>
                <span className="break-all font-mono text-[10px] text-emerald-700">
                  {result?.cover?.filename} · {result?.cover?.material?.id}
                </span>
              </div>
              {result?.cover?.output ? (
                <PlatformFlowResultPreview output={result.cover.output} />
              ) : (
                <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">
                  没有收到第一阶段正式封面图生成结果。
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
