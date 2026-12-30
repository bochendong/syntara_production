'use client';

import Link from 'next/link';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Loader2,
  Archive,
  Coins,
  ListChecks,
  CheckCircle2,
  XCircle,
  ChevronRight,
  FilePlus2,
  Upload,
  FileText,
  Trash2,
  Sparkles,
  CalendarDays,
  Play,
  Image as ImageIcon,
  MessageSquareText,
  BookOpenCheck,
  RefreshCw,
  Clock3,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { LearnTurnClientResponse } from '@/features/learn-core/client-adapters';
import { learnActionToClientAction } from '@/features/learn-core/client-actions';
import {
  readSyllabusEvents,
  type SyllabusCalendarEvent,
  mergeSyllabusEvents,
  writeSyllabusEvents,
  learningActionCalendarEvents,
  applyLearningCalendarUpdate,
  applyLearningCalendarDelete,
} from '@/features/learn-core/client-calendar-actions';
import type { LearningAction } from '@/lib/types/chat';
import { useAuthStore } from '@/lib/store/auth';
import { useCurrentCourseStore } from '@/lib/store/current-course';
import { useSettingsStore } from '@/lib/store/settings';
import { backendJson, backendFetch } from '@/lib/utils/backend-api';
import { getCourse } from '@/lib/utils/course-storage';
import { listCourseProblemSummaries } from '@/lib/utils/notebook-problem-api';
import {
  type TestResultRow,
  type LocalTestFileRow,
  listSharedQuestionSourceResults,
  listAllLocalQuestionSourceResultsForMigration,
  saveSharedQuestionSourceResult,
  listTestResults,
  listLocalTestFiles,
  deleteSharedQuestionSourceResult,
  deleteTestResult,
  loadLocalTestFile,
  saveLocalTestFile,
  saveTestResult,
  createTestResultKey,
} from '@/lib/utils/test-results';
import { usePersistHydrated } from '@/lib/hooks/use-persist-hydrated';
import { cn } from '@/lib/utils';
import type { PlatformTestScenario } from '@/features/qa/test-center/registry';
import { DeleteTestRunDialog } from '../components/delete-test-run-dialog';
import { PlatformFlowResultPreview } from './platform-flow-result-preview';
import type {
  CorePlatformScenarioId,
  PlatformFlowRunPayload,
  CalendarTestEvent,
  PlatformFlowOutput,
} from './types';
import {
  type QuestionSourceCase,
  EXPLANATION_TEST_CASES,
  TOPIC_PRESETS,
  DEFAULT_CALENDAR_INSTRUCTION,
  DEFAULT_PRACTICE_HISTORY,
  DEFAULT_SCHEDULE,
  DEFAULT_QUESTION_HISTORY,
  DEFAULT_MEMORY,
  CONCEPT_PRESETS,
  QUESTION_SOURCE_SAMPLES,
  type QuestionSourceSample,
  MOCK_NOTEBOOK_CONTENT,
  type ExplanationTestCase,
} from './platform-flow-fixtures';
import {
  type CoverUsageProfile,
  isFileScenario,
  payloadFromRow,
  isQuestionScenario,
  runCost,
  type PersistRunInput,
  type SourceCoverPromptResponse,
  errorMessage,
  NOTEBOOK_OVERVIEW_IMAGE_PROVIDER_ID,
  type ImageGenerationResponse,
  NOTEBOOK_OVERVIEW_IMAGE_MODEL_ID,
  imageResultUrl,
  type SourceMarkdownNotebookResponse,
  type SyllabusParseResponse,
  inputSummary,
  formatTime,
  outputKindLabel,
  scenarioActionLabel,
} from './platform-flow-run';
import { createLearningFlows } from './platform-flow-learning';

export function PlatformFlowTestWorkspace({
  scenario,
}: {
  scenario: PlatformTestScenario & { id: CorePlatformScenarioId };
}) {
  const settingsHydrated = usePersistHydrated(useSettingsStore);
  const authHydrated = usePersistHydrated(useAuthStore);
  const courseHydrated = usePersistHydrated(useCurrentCourseStore);

  if (!settingsHydrated || !authHydrated || !courseHydrated) {
    return <PlatformFlowWorkspaceHydrating scenario={scenario} />;
  }

  return <PlatformFlowTestWorkspaceContent scenario={scenario} />;
}

function PlatformFlowWorkspaceHydrating({
  scenario,
}: {
  scenario: PlatformTestScenario & { id: CorePlatformScenarioId };
}) {
  return (
    <main className="min-h-screen bg-[#f5f6f8] text-slate-950">
      <div className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6">
        <header className="mb-4 rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0">
              <Button asChild variant="ghost" size="sm" className="-ml-3 mb-2 text-slate-500">
                <Link href="/test">
                  <ArrowLeft className="size-4" />
                  返回测试列表
                </Link>
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="rounded-md bg-sky-600 font-mono text-white hover:bg-sky-600">
                  第一阶段 · 流程 {String(scenario.order).padStart(2, '0')}
                </Badge>
                <Badge variant="secondary" className="rounded-md">
                  人工验收
                </Badge>
                <Badge variant="outline" className="rounded-md bg-white">
                  初始化上下文
                </Badge>
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                {scenario.title}
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{scenario.summary}</p>
            </div>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="h-fit overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-4 py-4">
              <div className="h-5 w-24 rounded bg-slate-100" />
              <div className="mt-2 h-4 w-36 rounded bg-slate-100" />
            </div>
            <div className="space-y-3 p-3">
              <div className="h-16 rounded-xl bg-slate-100" />
              <div className="h-16 rounded-xl bg-slate-100" />
              <div className="h-16 rounded-xl bg-slate-100" />
            </div>
          </aside>

          <section className="min-w-0 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-950">
                <Loader2 className="size-4 animate-spin text-violet-600" />
                正在恢复本地测试上下文
              </div>
              <div className="mt-4 space-y-3">
                <div className="h-10 rounded-xl bg-slate-100" />
                <div className="h-24 rounded-xl bg-slate-100" />
              </div>
            </div>
            <div className="min-h-[560px] rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="h-5 w-28 rounded bg-slate-100" />
              <div className="mt-6 flex min-h-[440px] items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">
                等待浏览器本地设置和课程上下文完成恢复
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

function PlatformFlowTestWorkspaceContent({
  scenario,
}: {
  scenario: PlatformTestScenario & { id: CorePlatformScenarioId };
}) {
  const [questionSourceCase, setQuestionSourceCase] =
    useState<QuestionSourceCase>('sufficient_bank');
  const [selectedQuestionSampleId, setSelectedQuestionSampleId] =
    useState('csc148-sufficient-bank');
  const [selectedExplanationTestId, setSelectedExplanationTestId] = useState(
    EXPLANATION_TEST_CASES[0]!.id,
  );
  const selectedExplanationTestCase =
    EXPLANATION_TEST_CASES.find((testCase) => testCase.id === selectedExplanationTestId) ||
    EXPLANATION_TEST_CASES[0]!;
  const explanationKind = selectedExplanationTestCase.kind;
  const explanationNoteMode = selectedExplanationTestCase.noteMode;
  const questionScenarioHasNotes =
    questionSourceCase === 'empty_with_notes' || questionSourceCase === 'partial_with_notes';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const providerId = useSettingsStore((state) => state.providerId);
  const modelId = useSettingsStore((state) => state.modelId);
  const pdfProviderId = useSettingsStore((state) => state.pdfProviderId);
  const pdfProvidersConfig = useSettingsStore((state) => state.pdfProvidersConfig);
  const imageProvidersConfig = useSettingsStore((state) => state.imageProvidersConfig);
  const courseId = useCurrentCourseStore((state) => state.id);
  const courseName = useCurrentCourseStore((state) => state.name);
  const courseAvatarUrl = useCurrentCourseStore((state) => state.avatarUrl);
  const userId = useAuthStore((state) => state.userId);
  const calendarUserId = userId || 'anonymous';
  const [runs, setRuns] = useState<TestResultRow<PlatformFlowRunPayload>[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [localFiles, setLocalFiles] = useState<LocalTestFileRow[]>([]);
  const [queueTestFiles, setQueueTestFiles] = useState<string[]>([]);
  const [queueTestFilePath, setQueueTestFilePath] = useState('');
  const [topic, setTopic] = useState(
    scenario.id === 'concept-ppt-explanation'
      ? '二分查找的不变量'
      : scenario.id === 'concept-text-explanation'
        ? EXPLANATION_TEST_CASES[0]!.topic
        : scenario.id === 'question-source-routing'
          ? TOPIC_PRESETS[2]
          : TOPIC_PRESETS[0],
  );
  const [instruction, setInstruction] = useState(
    scenario.id === 'calendar-natural-language-crud' ? DEFAULT_CALENDAR_INSTRUCTION : '',
  );
  const [practiceHistory, setPracticeHistory] = useState(DEFAULT_PRACTICE_HISTORY);
  const [schedule, setSchedule] = useState(DEFAULT_SCHEDULE);
  const [problemBankCourseCode, setProblemBankCourseCode] = useState<'MAT136' | 'CSC148'>('CSC148');
  const [requestedQuestionCount, setRequestedQuestionCount] = useState(5);
  const [partialBankSize, setPartialBankSize] = useState(2);
  const [mockNotebookContent, setMockNotebookContent] = useState('');
  const [questionHistory, setQuestionHistory] = useState(DEFAULT_QUESTION_HISTORY);
  const [memory, setMemory] = useState(DEFAULT_MEMORY);
  const [coverTitle, setCoverTitle] = useState('');
  const [coverCourseLabel, setCoverCourseLabel] = useState('');
  const [coverUsageProfile, setCoverUsageProfile] = useState<CoverUsageProfile>('auto');
  const [coverFocus, setCoverFocus] = useState('');
  const [courseTopicPresets, setCourseTopicPresets] = useState<string[]>([]);
  const [courseLanguage, setCourseLanguage] = useState<'zh-CN' | 'en-US'>('zh-CN');
  const [calendarEvents, setCalendarEvents] = useState<CalendarTestEvent[]>([]);
  const [liveOutput, setLiveOutput] = useState<PlatformFlowOutput | null>(null);
  const [running, setRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(isFileScenario(scenario.id));
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [deletingRunId, setDeletingRunId] = useState<string | null>(null);
  const [pendingDeleteRun, setPendingDeleteRun] =
    useState<TestResultRow<PlatformFlowRunPayload> | null>(null);

  const loadRuns = useCallback(
    async (signal?: AbortSignal) => {
      try {
        let rows: TestResultRow<PlatformFlowRunPayload>[];
        if (scenario.id === 'question-source-routing') {
          rows = await listSharedQuestionSourceResults<PlatformFlowRunPayload>({ signal });
          const sharedResultKeys = new Set(rows.map((row) => row.resultKey));
          const localRows =
            await listAllLocalQuestionSourceResultsForMigration<PlatformFlowRunPayload>();
          const localRowsToMigrate = localRows.filter(
            (row) =>
              row.payload?.kind === 'platform-flow-run' && !sharedResultKeys.has(row.resultKey),
          );
          if (localRowsToMigrate.length) {
            await Promise.all(
              localRowsToMigrate.map((row) =>
                saveSharedQuestionSourceResult({
                  testId: 'question-source-routing',
                  resultKey: row.resultKey,
                  status: row.status,
                  title: row.title || undefined,
                  summary: row.summary || undefined,
                  payload: row.payload!,
                }),
              ),
            );
            rows = await listSharedQuestionSourceResults<PlatformFlowRunPayload>({ signal });
          }
        } else {
          rows = await listTestResults<PlatformFlowRunPayload>({
            ...(scenario.id === 'concept-text-explanation'
              ? { testIds: ['concept-text-explanation', 'problem-explanation'] }
              : { testId: scenario.id }),
            includePayload: true,
            limit: 80,
            signal,
          });
        }
        const flowRows = rows.filter((row) => row.payload?.kind === 'platform-flow-run');
        setRuns(flowRows);
        setSelectedRunId((current) => current || flowRows[0]?.id || null);
        setCalendarEvents((current) => {
          if (current.length) return current;
          const restored = payloadFromRow(flowRows[0] || null)?.output;
          return restored?.kind === 'calendar' ? restored.events : current;
        });
      } catch (loadError) {
        if (signal?.aborted) return;
        setError(loadError instanceof Error ? loadError.message : '历史结果读取失败。');
      } finally {
        if (!signal?.aborted) setLoadingHistory(false);
      }
    },
    [scenario.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadRuns(controller.signal);
    return () => controller.abort();
  }, [loadRuns]);

  const loadFiles = useCallback(
    async (signal?: AbortSignal) => {
      if (!isFileScenario(scenario.id)) return;
      try {
        const files = await listLocalTestFiles({ testId: scenario.id, limit: 40, signal });
        setLocalFiles(files);
      } catch (loadError) {
        if (signal?.aborted) return;
        setError(loadError instanceof Error ? loadError.message : '本地文件历史读取失败。');
      } finally {
        if (!signal?.aborted) setLoadingFiles(false);
      }
    },
    [scenario.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadFiles(controller.signal);
    return () => controller.abort();
  }, [loadFiles]);

  useEffect(() => {
    if (scenario.id !== 'notebook-overview-image') return;
    const controller = new AbortController();
    void backendJson<{ files: string[] }>('/api/platform-tests/source-files', {
      signal: controller.signal,
    })
      .then(({ files }) => {
        setQueueTestFiles(files);
        setQueueTestFilePath(
          (current) => current || files.find((file) => /MAT136\/09_Series\.pdf$/i.test(file)) || '',
        );
      })
      .catch((loadError) => {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'queue 测试文件读取失败。');
        }
      });
    return () => controller.abort();
  }, [scenario.id]);

  useEffect(() => {
    if (
      !courseId ||
      isFileScenario(scenario.id) ||
      isQuestionScenario(scenario.id) ||
      scenario.id === 'concept-text-explanation'
    )
      return;
    let cancelled = false;
    void listCourseProblemSummaries(courseId, { lean: true })
      .then((problems) => {
        if (cancelled) return;
        const candidates = problems.flatMap((problem) => problem.tags);
        const presets = Array.from(
          new Set(candidates.map((item) => item.trim()).filter((item) => item.length >= 2)),
        ).slice(0, 8);
        setCourseTopicPresets(presets);
        if (presets.length) {
          setTopic((current) =>
            [...TOPIC_PRESETS, ...CONCEPT_PRESETS, courseName].includes(current)
              ? presets[0]
              : current,
          );
        } else if (courseName) {
          setTopic((current) =>
            [...TOPIC_PRESETS, ...CONCEPT_PRESETS].includes(current) ? courseName : current,
          );
        }
      })
      .catch(() => setCourseTopicPresets([]));
    return () => {
      cancelled = true;
    };
  }, [courseId, courseName, scenario.id]);

  useEffect(() => {
    if (
      !courseName ||
      isFileScenario(scenario.id) ||
      isQuestionScenario(scenario.id) ||
      scenario.id === 'concept-text-explanation'
    )
      return;
    setTopic((current) =>
      [...TOPIC_PRESETS, ...CONCEPT_PRESETS].includes(current) ? courseName : current,
    );
  }, [courseName, scenario.id]);

  useEffect(() => {
    if (scenario.id !== 'calendar-natural-language-crud' || !courseName) return;
    setInstruction((current) =>
      current === DEFAULT_CALENDAR_INSTRUCTION
        ? `下周三晚上添加 45 分钟「${courseName}」复习`
        : current,
    );
  }, [courseName, scenario.id]);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    void getCourse(courseId).then((course) => {
      if (!cancelled && course) setCourseLanguage(course.language === 'en-US' ? 'en-US' : 'zh-CN');
    });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  useEffect(() => {
    if (scenario.id !== 'calendar-natural-language-crud' || !courseId) return;
    const productionEvents = readSyllabusEvents(calendarUserId, courseId);
    if (productionEvents.length) {
      setCalendarEvents(
        productionEvents.map((event) => ({
          id: event.id,
          title: event.title,
          date: event.date,
          kind: event.kind,
          rawText: event.rawText,
        })),
      );
    }
  }, [calendarUserId, courseId, scenario.id]);

  const selectedRun = useMemo(
    () => runs.find((run) => run.id === selectedRunId) || null,
    [runs, selectedRunId],
  );
  const selectedPayload = payloadFromRow(selectedRun);
  const pendingDeletePayload = payloadFromRow(pendingDeleteRun);
  const visibleOutput = liveOutput || selectedPayload?.output || null;
  const totalCost = useMemo(() => runs.reduce((sum, run) => sum + runCost(run), 0), [runs]);
  const fileRuns = useMemo(
    () => runs.filter((run) => Boolean(payloadFromRow(run)?.input.fileName)),
    [runs],
  );
  const questionResultSummary = useMemo(() => {
    const seenSamples = new Set<string>();
    const items = runs.flatMap((row) => {
      const payload = payloadFromRow(row);
      if (payload?.output.kind !== 'questions') return [];
      const sampleKey = [
        payload.input.problemBankCourseCode || payload.output.courseCode,
        payload.input.questionSourceCase || payload.output.sourceCase,
      ].join(':');
      if (seenSamples.has(sampleKey)) return [];
      seenSamples.add(sampleKey);
      return [{ row, payload, output: payload.output }];
    });
    return {
      items,
      passed: items.filter((item) => item.output.evaluation?.passed).length,
      needsReview: items.filter((item) => item.output.evaluation?.passed === false).length,
    };
  }, [runs]);

  const chooseRun = (row: TestResultRow<PlatformFlowRunPayload>) => {
    setSelectedRunId(row.id);
    setLiveOutput(null);
    const payload = payloadFromRow(row);
    if (payload?.output.kind === 'calendar') setCalendarEvents(payload.output.events);
    if (payload?.output.kind === 'explanation') {
      const explanationOutput = payload.output;
      setTopic(explanationOutput.title);
      const savedTestCase = EXPLANATION_TEST_CASES.find(
        (testCase) => testCase.id === payload.input.explanationTestId,
      );
      const matchingTestCase =
        savedTestCase ||
        EXPLANATION_TEST_CASES.find(
          (testCase) =>
            testCase.kind === explanationOutput.explanationKind &&
            testCase.noteMode === explanationOutput.noteMode &&
            testCase.topic === explanationOutput.title,
        );
      if (matchingTestCase) setSelectedExplanationTestId(matchingTestCase.id);
    }
    if (payload?.output.kind === 'questions') {
      const sample = QUESTION_SOURCE_SAMPLES.find(
        (item) =>
          item.courseCode === payload.input.problemBankCourseCode &&
          item.sourceCase === payload.input.questionSourceCase,
      );
      if (sample) setSelectedQuestionSampleId(sample.id);
      if (payload.input.problemBankCourseCode) {
        setProblemBankCourseCode(payload.input.problemBankCourseCode);
      }
      if (payload.input.questionSourceCase) setQuestionSourceCase(payload.input.questionSourceCase);
      if (payload.input.requestedQuestionCount) {
        setRequestedQuestionCount(payload.input.requestedQuestionCount);
      }
      setPartialBankSize(payload.input.partialBankSize ?? 2);
      setMockNotebookContent(payload.input.mockNotebookContent ?? '');
      setTopic(payload.input.topic || payload.output.topic);
    }
  };

  const chooseRunAndReveal = (row: TestResultRow<PlatformFlowRunPayload>) => {
    chooseRun(row);
    window.setTimeout(() => {
      document
        .getElementById('platform-flow-result-details')
        ?.scrollIntoView({ behavior: 'auto', block: 'start' });
    }, 0);
  };

  const deleteRun = async () => {
    const row = pendingDeleteRun;
    if (!row || deletingRunId || running) return;

    setDeletingRunId(row.id);
    setError('');
    try {
      if (scenario.id === 'question-source-routing') {
        if (row.canDelete === false) throw new Error('只能删除自己创建的共享测试结果。');
        await deleteSharedQuestionSourceResult({
          testId: 'question-source-routing',
          resultKey: row.resultKey,
        });
      } else {
        await deleteTestResult({ testId: row.testId, resultKey: row.resultKey });
      }
      const remainingRuns = runs.filter((run) => run.id !== row.id);
      setRuns(remainingRuns);
      if (selectedRunId === row.id) {
        setSelectedRunId(remainingRuns[0]?.id || null);
        setLiveOutput(null);
      }
      setPendingDeleteRun(null);
      setSaveMessage('已删除这条生成历史。');
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : '生成历史删除失败。');
    } finally {
      setDeletingRunId(null);
    }
  };

  const chooseLocalFile = async (row: LocalTestFileRow) => {
    setError('');
    try {
      const file = await loadLocalTestFile(row.id);
      if (!file) throw new Error('本地文件不存在，可能已被浏览器清理。');
      setSelectedFile(file);
      setSelectedFileId(row.id);
      setSelectedRunId(null);
      setLiveOutput(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '本地文件恢复失败。');
    }
  };

  const chooseNewFile = async (file: File | null) => {
    setSelectedFile(file);
    setSelectedFileId(null);
    setLiveOutput(null);
    setSelectedRunId(null);
    setError('');
    if (!file) return;
    try {
      const saved = await saveLocalTestFile({ testId: scenario.id, file });
      setSelectedFileId(saved.id);
      await loadFiles();
      setSaveMessage('上传文件已保存到当前浏览器本地库。');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '上传文件本地保存失败。');
    }
  };

  const chooseQueueTestFile = async () => {
    if (!queueTestFilePath) return;
    setError('');
    try {
      const response = await backendFetch(
        `/api/platform-tests/source-files?file=${encodeURIComponent(queueTestFilePath)}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(`queue 测试文件读取失败（${response.status}）。`);
      const blob = await response.blob();
      const fileName = queueTestFilePath.split('/').pop() || 'queue-test-file';
      const file = new File([blob], fileName, {
        type: response.headers.get('content-type') || blob.type || 'application/octet-stream',
      });
      await chooseNewFile(file);
      setSaveMessage(`已从 queue 载入 ${queueTestFilePath}，文件只保存在浏览器本地测试库。`);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'queue 测试文件载入失败。');
    }
  };

  const prepareImageRegeneration = async () => {
    if (scenario.id !== 'notebook-overview-image' || !selectedPayload) return;
    const input = selectedPayload.input;
    if (!input.fileName) {
      setError('这条历史记录没有原文件信息，无法重新生成。');
      return;
    }

    setError('');
    setCoverTitle(
      input.coverTitle ||
        (selectedPayload.output.kind === 'image' ? selectedPayload.output.title : ''),
    );
    setCoverCourseLabel(input.coverCourseLabel || '');
    setCoverUsageProfile(input.coverUsageProfile || 'auto');
    setCoverFocus(input.coverFocus || '');

    const sourceFileRow = localFiles.find(
      (row) =>
        row.fileName === input.fileName &&
        (typeof input.fileSize !== 'number' || row.fileSize === input.fileSize),
    );
    if (!sourceFileRow) {
      setSelectedFile(null);
      setSelectedFileId(null);
      setSaveMessage('已恢复历史 Cheat Sheet 参数；旧记录没有本地原文件，请重新选择该文件。');
      fileInputRef.current?.click();
      return;
    }

    try {
      const file = await loadLocalTestFile(sourceFileRow.id);
      if (!file) throw new Error('本地原文件已经被浏览器清理。');
      setSelectedFile(file);
      setSelectedFileId(sourceFileRow.id);
      setSelectedRunId(null);
      setLiveOutput(null);
      setSaveMessage('已恢复历史文件和 Cheat Sheet 参数；确认输入后点击“生成 Cheat Sheet”。');
    } catch (loadError) {
      setSelectedFile(null);
      setSelectedFileId(null);
      setError(loadError instanceof Error ? loadError.message : '历史原文件恢复失败。');
    }
  };

  const modelHeaders = (): Record<string, string> =>
    providerId === 'openai' && modelId ? { 'x-model': `openai:${modelId}` } : {};

  const persistRun = async (args: PersistRunInput) => {
    const savedAt = Date.now();
    const payload: PlatformFlowRunPayload = {
      kind: 'platform-flow-run',
      scenarioId: scenario.id,
      input: args.input,
      output: args.output,
      model: args.model,
      usage: args.usage,
      costUsd: args.costEstimate?.retailUsd ?? null,
      costEstimate: args.costEstimate,
      savedAt,
    };
    const generatedCount =
      args.output.kind === 'questions'
        ? args.output.questions.length
        : args.output.kind === 'calendar'
          ? args.output.events.length
          : args.output.kind === 'slides'
            ? args.output.slides.length
            : args.output.kind === 'review-plan'
              ? args.output.tasks.length
              : 1;
    const saveArgs = {
      resultKey: args.resultKey,
      status: 'completed',
      title: `${scenario.title} · ${args.input.fileName || args.input.topic || '新运行'}`,
      summary: {
        generatedCount,
        errorCount: 0,
        lastUpdatedAt: savedAt,
        model: args.model,
        outputKind: args.output.kind,
        costUsd: args.costEstimate?.retailUsd ?? null,
        ...args.summaryMetadata,
      },
      payload,
    };
    const savedRow =
      scenario.id === 'question-source-routing'
        ? await saveSharedQuestionSourceResult({
            ...saveArgs,
            testId: 'question-source-routing',
          })
        : await saveTestResult({ ...saveArgs, testId: scenario.id });
    setLiveOutput(args.output);
    if (args.output.kind === 'calendar') setCalendarEvents(args.output.events);
    await loadRuns();
    if (savedRow?.id) setSelectedRunId(savedRow.id);
    setSaveMessage(
      scenario.id === 'question-source-routing'
        ? '结果已保存为平台共享历史，所有登录用户看到相同结果。'
        : '结果已保存在当前浏览器本地库，可反复切换查看。',
    );
  };

  const sourceKindForFile = (file: File) => {
    const lowerName = file.name.toLowerCase();
    const mime = (file.type || '').toLowerCase();
    if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
    if (lowerName.endsWith('.pptx')) return 'pptx';
    if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lowerName.endsWith('.docx')
    ) {
      return 'docx';
    }
    if (mime.includes('markdown') || /\.md(?:own)?$/.test(lowerName)) return 'markdown';
    if (
      lowerName.includes('problem') ||
      lowerName.includes('question') ||
      lowerName.includes('题')
    ) {
      return 'problem_bank';
    }
    if (mime.startsWith('text/') || /\.(txt|csv|json)$/.test(lowerName)) return 'plain_text';
    return 'other';
  };

  const runSourceIngestFlow = async () => {
    if (!selectedFile) throw new Error('请先在左侧上传一个文件。');
    const sourceKind = sourceKindForFile(selectedFile);
    const maxSize = ['plain_text', 'markdown', 'problem_bank'].includes(sourceKind)
      ? 4 * 1024 * 1024
      : 18 * 1024 * 1024;
    if (selectedFile.size > maxSize) {
      throw new Error(`文件超过主链路限制：${Math.round(maxSize / 1024 / 1024)} MB。`);
    }

    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('sourceTitle', selectedFile.name);
    formData.append('sourceKind', sourceKind);
    formData.append('language', courseLanguage);
    formData.append('pdfProviderId', pdfProviderId);
    const pdfConfig = pdfProvidersConfig[pdfProviderId];
    if (pdfConfig?.apiKey) formData.append('pdfApiKey', pdfConfig.apiKey);
    if (pdfConfig?.baseUrl) formData.append('pdfBaseUrl', pdfConfig.baseUrl);

    if (scenario.id === 'notebook-overview-image') {
      const coverInput = {
        coverTitle: coverTitle.trim(),
        coverCourseLabel: coverCourseLabel.trim(),
        coverUsageProfile,
        coverFocus: coverFocus.trim(),
      };
      const resultKey = createTestResultKey('run');
      formData.append('outputMode', 'cover_prompt');
      if (coverInput.coverTitle) formData.append('coverTitle', coverInput.coverTitle);
      if (coverInput.coverCourseLabel) {
        formData.append('coverCourseLabel', coverInput.coverCourseLabel);
      }
      if (coverInput.coverUsageProfile !== 'auto') {
        formData.append('usageProfile', coverInput.coverUsageProfile);
      }
      if (coverInput.coverFocus) formData.append('coverFocus', coverInput.coverFocus);
      setPhase(
        selectedFile.size > 8 * 1024 * 1024
          ? '正在通过 OpenAI Files/Uploads 读取文件并准备 Cheat Sheet 内容；不会创建笔记本…'
          : '正在读取文件并准备 Cheat Sheet 内容；不会创建笔记本…',
      );
      let promptResponse: SourceCoverPromptResponse;
      try {
        promptResponse = await backendJson<SourceCoverPromptResponse>(
          `/api/courses/${encodeURIComponent(courseId || 'detached-cover-preview')}/source-ingest`,
          { method: 'POST', headers: modelHeaders(), body: formData },
        );
      } catch (promptError) {
        throw new Error(`文件分析失败：${errorMessage(promptError)}`);
      }
      const preview = promptResponse.preview;
      const promptData = {
        title: preview.classification.topic || preview.source.title,
        summary: [
          preview.summary,
          `AI 内容输入：${preview.source.aiSynthesisInput === 'openai_file_id' ? 'OpenAI Files file_id' : '解析文本'}`,
          '本次文本模型与图片模型都只调用一次；没有缓存复用、结果重写或确定性覆盖层。',
        ]
          .filter(Boolean)
          .join(' '),
        prompt: preview.prompt,
        sections: preview.sections.map((section) => section.title),
      };

      const imageConfig = imageProvidersConfig[NOTEBOOK_OVERVIEW_IMAGE_PROVIDER_ID];
      setPhase('正在调用正式 /api/generate/image 图片生成链路…');
      let imageResponse: ImageGenerationResponse;
      try {
        imageResponse = await backendJson<ImageGenerationResponse>('/api/generate/image', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-image-provider': NOTEBOOK_OVERVIEW_IMAGE_PROVIDER_ID,
            'x-image-model': NOTEBOOK_OVERVIEW_IMAGE_MODEL_ID,
            ...(imageConfig?.apiKey ? { 'x-api-key': imageConfig.apiKey } : {}),
            ...(imageConfig?.baseUrl ? { 'x-base-url': imageConfig.baseUrl } : {}),
          },
          body: JSON.stringify({
            prompt: promptData.prompt,
            negativePrompt:
              '乱码、伪汉字、无意义文字、无关公式、写实照片、广告海报、黑色背景、logo、水印',
            width: 1024,
            height: 1448,
            style: 'detailed A4 portrait Chinese study cheat sheet',
            quality: 'medium',
          }),
        });
      } catch (imageError) {
        throw new Error(`图片生成失败：${errorMessage(imageError)}`);
      }
      const imageUrl = imageResultUrl(imageResponse.result);
      if (!imageUrl) throw new Error('图片生成成功，但没有返回可保存的图片数据。');
      await persistRun({
        resultKey,
        input: {
          fileName: selectedFile.name,
          fileType: selectedFile.type,
          fileSize: selectedFile.size,
          ...coverInput,
        },
        output: {
          kind: 'image',
          title: promptData.title,
          summary: `${promptData.summary.replace(/(?:\s*图片已通过正式图片接口生成。)+$/g, '')} 图片已通过正式图片接口生成。`,
          imagePrompt: promptData.prompt,
          imageUrl,
          width: imageResponse.result.width || 1024,
          height: imageResponse.result.height || 1448,
          sections: promptData.sections,
        },
        model: `${NOTEBOOK_OVERVIEW_IMAGE_PROVIDER_ID}:${imageResponse.result.usage?.modelId || NOTEBOOK_OVERVIEW_IMAGE_MODEL_ID}`,
        usage: imageResponse.result.usage,
        costEstimate: imageResponse.costEstimate,
        summaryMetadata: { coverPromptVersion: 6 },
      });
      return;
    }

    formData.append('outputMode', 'notebook_content');
    if (coverUsageProfile !== 'auto') {
      formData.append('usageProfile', coverUsageProfile);
    }
    setPhase(
      selectedFile.size > 8 * 1024 * 1024
        ? '正在上传原始文件、自动路由，并创建一次后台结构化生成任务；页面会轮询同一个任务直到完成…'
        : '正在自动路由，并创建一次后台结构化生成任务；页面会轮询同一个任务直到完成…',
    );
    const response = await backendJson<SourceMarkdownNotebookResponse>(
      `/api/courses/${encodeURIComponent(courseId || 'local-preview')}/source-ingest`,
      { method: 'POST', headers: modelHeaders(), body: formData },
    );
    const preview = response.preview;
    const model = `${providerId}:${modelId}`;
    const resultKey = createTestResultKey('run');
    await persistRun({
      resultKey,
      input: {
        fileName: selectedFile.name,
        fileType: selectedFile.type,
        fileSize: selectedFile.size,
        coverUsageProfile,
      },
      output: {
        kind: 'notebook',
        title: preview.title || preview.source.title,
        routing: preview.routing,
        studyGuide: preview.studyGuide,
        sections: preview.sections,
        answerContract: preview.answerContract,
      },
      model,
    });
  };

  const parseCalendarFile = async () => {
    if (!courseId) throw new Error('请先进入一门课程；测试日历必须使用当前课程上下文。');
    if (!selectedFile) throw new Error('请先在左侧上传 syllabus PDF。');
    if (!selectedFile.name.toLowerCase().endsWith('.pdf')) {
      throw new Error('日历文件解析目前使用正式 PDF 输入，请上传 syllabus PDF。');
    }
    setPhase('AI 正在读取 syllabus 并提取日期…');
    const resultKey = createTestResultKey('run');
    const formData = new FormData();
    formData.append('pdf', selectedFile);
    formData.append('courseName', courseName || '当前课程');
    const response = await backendJson<SyllabusParseResponse>('/api/syllabus/parse', {
      method: 'POST',
      body: formData,
    });
    const parsedEvents: SyllabusCalendarEvent[] = (response.events || []).map((event, index) => ({
      id: event.id || `syllabus-${Date.now()}-${index}`,
      title: event.title,
      date: event.date,
      kind: event.kind,
      rawText: event.rawText,
      sourceName: selectedFile.name,
      origin: 'syllabus',
      sourceRef: { type: 'syllabus', id: selectedFile.name },
      createdAt: Date.now(),
    }));
    const committedEvents = mergeSyllabusEvents(
      readSyllabusEvents(calendarUserId, courseId),
      parsedEvents,
    );
    writeSyllabusEvents(calendarUserId, courseId, committedEvents);
    const events: CalendarTestEvent[] = committedEvents.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.date,
      kind: event.kind,
      rawText: event.rawText,
    }));
    const output: PlatformFlowOutput = {
      kind: 'calendar',
      events,
      changeSummary: `从 ${selectedFile.name} 提取 ${parsedEvents.length} 个事项，并按主链路写入当前课程日历。`,
      warnings: response.warnings,
    };
    await persistRun({
      resultKey,
      input: {
        fileName: selectedFile.name,
        fileType: selectedFile.type,
        fileSize: selectedFile.size,
      },
      output,
      model: response.modelId,
    });
    setSaveMessage('日历提取结果已保存。现在可以继续测试自然语言添加、修改和删除。');
  };

  const productionCalendarEvents = (): SyllabusCalendarEvent[] =>
    calendarEvents.map((event) => ({
      ...event,
      sourceName: event.rawText ? 'Syllabus AI 解析' : '平台测试',
      origin: event.id.startsWith('learning-action-event') ? 'ai_plan' : 'syllabus',
      createdAt: Date.now(),
    }));

  const runCalendarMutation = async () => {
    if (!courseId) throw new Error('请先进入一门课程；日历动作必须使用当前课程上下文。');
    const currentEvents = productionCalendarEvents();
    setPhase('正在调用正式 /api/learn/turn 路由…');
    const turn = await backendJson<LearnTurnClientResponse>('/api/learn/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...modelHeaders() },
      body: JSON.stringify({
        question: instruction,
        courseId,
        courseName,
        hasSyllabus: currentEvents.length > 0,
        progressKnown: false,
        calendarEvents: currentEvents,
      }),
    });
    const rawAction = [...(turn.proposals || []), ...(turn.directCalls || [])].find((action) =>
      ['calendar.propose_add', 'calendar.propose_update', 'calendar.propose_delete'].includes(
        action.kind,
      ),
    );
    if (!rawAction) {
      throw new Error(
        `正式学习路由没有返回日历增删改动作：${turn.replyText || turn.reason || '无原因'}`,
      );
    }
    const action = learnActionToClientAction({
      action: rawAction,
      id: `platform-test-${createTestResultKey('action')}`,
      defaultConfirmation: 'required',
    }) as LearningAction;
    let events: SyllabusCalendarEvent[];
    let changeSummary = action.summary || action.label;
    if (action.kind === 'calendar.propose_add') {
      const added = learningActionCalendarEvents(action);
      events = mergeSyllabusEvents(currentEvents, added);
      changeSummary = `正式学习动作已添加 ${added.length} 个日程：${added.map((item) => item.title).join('、')}`;
    } else if (action.kind === 'calendar.propose_update') {
      const updated = applyLearningCalendarUpdate({ events: currentEvents, action });
      if (!updated) throw new Error('正式日历执行器没有命中唯一可修改事项。');
      events = updated.events;
      changeSummary = `正式学习动作已修改：${updated.updated.title}（${updated.updated.date}）`;
    } else {
      const deleted = applyLearningCalendarDelete({ events: currentEvents, action });
      if (!deleted) throw new Error('正式日历执行器没有命中唯一可删除事项。');
      events = deleted.events;
      changeSummary = `正式学习动作已删除 ${deleted.deletedEvents.length} 项：${deleted.deletedEvents
        .map((event) => event.title)
        .join('、')}`;
    }
    writeSyllabusEvents(calendarUserId, courseId, events);

    const output: PlatformFlowOutput = {
      kind: 'calendar',
      events: events.map((event) => ({
        id: event.id,
        title: event.title,
        date: event.date,
        kind: event.kind,
        rawText: event.rawText,
      })),
      changeSummary,
    };
    await persistRun({
      resultKey: createTestResultKey('run'),
      input: { instruction, currentEvents: calendarEvents },
      output,
      model: `${providerId}:${modelId}`,
    });
  };

  const { runQuestionSourceFlow, runReviewPlan, runExplanation } = createLearningFlows({
    scenario,
    courseId,
    courseName,
    courseAvatarUrl,
    topic,
    questionSourceCase,
    problemBankCourseCode,
    partialBankSize,
    mockNotebookContent,
    requestedQuestionCount,
    questionHistory,
    practiceHistory,
    memory,
    schedule,
    selectedExplanationTestCase,
    providerId,
    modelId,
    modelHeaders,
    setPhase,
    persistRun,
  });

  const runCurrentFlow = async () => {
    if (running) return;
    setRunning(true);
    setError('');
    setSaveMessage('');
    setPhase('正在准备测试…');
    try {
      if (scenario.id === 'notebook-overview-image' || scenario.id === 'notebook-summary-content') {
        await runSourceIngestFlow();
      } else if (scenario.id === 'calendar-natural-language-crud') {
        await runCalendarMutation();
      } else if (isQuestionScenario(scenario.id)) {
        await runQuestionSourceFlow();
      } else if (scenario.id === 'memory-review-plan') {
        await runReviewPlan();
      } else {
        await runExplanation();
      }
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : '测试运行失败。');
    } finally {
      setRunning(false);
      setPhase('');
    }
  };

  const parseCalendar = async () => {
    if (running) return;
    setRunning(true);
    setError('');
    setSaveMessage('');
    try {
      await parseCalendarFile();
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : '日历文件解析失败。');
    } finally {
      setRunning(false);
      setPhase('');
    }
  };

  const selectedQuestionSourceSample =
    QUESTION_SOURCE_SAMPLES.find((sample) => sample.id === selectedQuestionSampleId) ??
    QUESTION_SOURCE_SAMPLES[2]!;

  const remainingQuestionSourceSamples = QUESTION_SOURCE_SAMPLES.filter(
    (sample) =>
      !runs.some((row) => {
        const payload = payloadFromRow(row);
        return (
          payload?.output.kind === 'questions' &&
          payload.input.problemBankCourseCode === sample.courseCode &&
          payload.input.questionSourceCase === sample.sourceCase
        );
      }),
  );

  const selectQuestionSourceSample = (sample: QuestionSourceSample) => {
    const hasNotes =
      sample.sourceCase === 'empty_with_notes' || sample.sourceCase === 'partial_with_notes';
    setSelectedQuestionSampleId(sample.id);
    setQuestionSourceCase(sample.sourceCase);
    setProblemBankCourseCode(sample.courseCode);
    setTopic(sample.topic);
    setPartialBankSize(sample.partialBankSize ?? 2);
    setMockNotebookContent(hasNotes ? MOCK_NOTEBOOK_CONTENT[sample.courseCode] : '');
    setLiveOutput(null);
    setSelectedRunId(null);
  };

  const runRemainingQuestionSourceTests = async () => {
    if (running || !remainingQuestionSourceSamples.length) return;
    const samples = [...remainingQuestionSourceSamples];
    const failures: string[] = [];
    setRunning(true);
    setError('');
    setSaveMessage('');
    try {
      for (const [index, sample] of samples.entries()) {
        const progress = `${index + 1}/${samples.length}`;
        const hasNotes =
          sample.sourceCase === 'empty_with_notes' || sample.sourceCase === 'partial_with_notes';
        setBatchProgress(progress);
        setSelectedQuestionSampleId(sample.id);
        setQuestionSourceCase(sample.sourceCase);
        setProblemBankCourseCode(sample.courseCode);
        setTopic(sample.topic);
        setPartialBankSize(sample.partialBankSize ?? 2);
        setMockNotebookContent(hasNotes ? MOCK_NOTEBOOK_CONTENT[sample.courseCode] : '');
        setLiveOutput(null);
        setSelectedRunId(null);
        setPhase(`${progress} · ${sample.courseCode} · ${sample.title}`);
        try {
          await runQuestionSourceFlow(sample, progress);
        } catch (batchError) {
          const message = errorMessage(batchError);
          failures.push(`${sample.courseCode} · ${sample.title}：${message}`);
          const requestedCount = requestedQuestionCount;
          await persistRun({
            resultKey: createTestResultKey('run'),
            input: {
              topic: sample.topic,
              questionSourceCase: sample.sourceCase,
              problemBankCourseCode: sample.courseCode,
              requestedQuestionCount: requestedCount,
              partialBankSize: sample.partialBankSize,
              mockNotebookContent: hasNotes ? MOCK_NOTEBOOK_CONTENT[sample.courseCode] : undefined,
            },
            output: {
              kind: 'questions',
              topic: sample.topic,
              selectionSummary: `测试请求失败：${message}`,
              questions: [],
              requestedCount,
              sourceCase: sample.sourceCase,
              courseCode: sample.courseCode,
              existingCount: 0,
              generatedCount: 0,
              invalidExistingCount: 0,
              evaluation: {
                passed: false,
                checks: [
                  {
                    id: 'requested_count',
                    label: '返回题量符合请求',
                    passed: false,
                    detail: `请求 ${requestedCount} 题，但测试请求失败，没有返回题目。`,
                  },
                  {
                    id: 'question_format',
                    label: '题目符合正式数据格式',
                    passed: false,
                    detail: `未获得可校验的题目：${message}`,
                  },
                  {
                    id: 'source_provenance',
                    label: '题源与补题依据可追溯',
                    passed: false,
                    detail: '请求失败，无法完成题源检查。',
                  },
                ],
              },
            },
            summaryMetadata: {
              sourceCase: sample.sourceCase,
              courseCode: sample.courseCode,
              requestedCount,
              returnedCount: 0,
              evaluationPassed: false,
              testError: message,
            },
          });
        }
      }
      setSaveMessage(
        failures.length
          ? `剩余 ${samples.length} 个测试已跑完，其中 ${failures.length} 个需要检查。`
          : `剩余 ${samples.length} 个测试已全部生成并保存。`,
      );
      if (failures.length) setError(failures.join('\n'));
    } finally {
      setBatchProgress('');
      setPhase('');
      setRunning(false);
    }
  };

  const selectExplanationTestCase = (testCase: ExplanationTestCase) => {
    setSelectedExplanationTestId(testCase.id);
    setTopic(testCase.topic);
    setLiveOutput(null);
    setSelectedRunId(null);
    setError('');
  };

  const sidebarPresets = courseTopicPresets.length
    ? courseTopicPresets
    : courseName
      ? [courseName]
      : scenario.id === 'concept-ppt-explanation'
        ? CONCEPT_PRESETS
        : TOPIC_PRESETS;

  return (
    <main className="min-h-screen bg-[#f5f6f8] text-slate-950">
      <div className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6">
        <header className="mb-4 rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0">
              <Button asChild variant="ghost" size="sm" className="-ml-3 mb-2 text-slate-500">
                <Link href="/test">
                  <ArrowLeft className="size-4" />
                  返回测试列表
                </Link>
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="rounded-md bg-sky-600 font-mono text-white hover:bg-sky-600">
                  第一阶段 · 流程 {String(scenario.order).padStart(2, '0')}
                </Badge>
                <Badge variant="secondary" className="rounded-md">
                  人工验收
                </Badge>
                <Badge
                  variant="outline"
                  className="rounded-md border-emerald-200 bg-emerald-50 text-emerald-800"
                >
                  生产链路
                </Badge>
                <Badge variant="outline" className="max-w-[280px] truncate rounded-md bg-white">
                  {scenario.id === 'notebook-overview-image' ||
                  scenario.id === 'notebook-summary-content'
                    ? scenario.id === 'notebook-overview-image'
                      ? '独立 Cheat Sheet 测试 · 不绑定课程'
                      : '独立 Markdown 测试 · 不写课程'
                    : isQuestionScenario(scenario.id)
                      ? `本地题库：${problemBankCourseCode} · 平台共享测试历史`
                      : scenario.id === 'concept-text-explanation'
                        ? '受控讲解上下文 · 结果仅存浏览器本地'
                        : `当前课程：${courseName || '未选择'}`}
                </Badge>
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                {scenario.title}
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{scenario.summary}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="rounded-md bg-white font-mono">
                {loadingHistory ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Archive className="size-3.5" />
                )}
                {loadingHistory ? '读取共享历史…' : `${runs.length} runs`}
              </Badge>
              <Badge variant="outline" className="rounded-md bg-white font-mono">
                <Coins className="size-3.5" />
                {runs.some((run) => {
                  const payload = payloadFromRow(run);
                  return (
                    typeof payload?.costUsd === 'number' || typeof run.summary?.costUsd === 'number'
                  );
                })
                  ? `$${totalCost.toFixed(4)}`
                  : '费用见正式用量日志'}
              </Badge>
              <Badge variant="outline" className="rounded-md bg-white">
                {isQuestionScenario(scenario.id) ? '自动检查题量、格式与题源' : '不自动判定通过'}
              </Badge>
            </div>
          </div>
        </header>

        {isQuestionScenario(scenario.id) && loadingHistory ? (
          <section className="mb-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-5 text-sm text-slate-600 shadow-sm sm:px-6">
            <Loader2 className="size-5 animate-spin text-violet-600" />
            正在读取平台共享测试历史，所有用户会看到同一份结果…
          </section>
        ) : null}

        {isQuestionScenario(scenario.id) &&
        !loadingHistory &&
        questionResultSummary.items.length ? (
          <section
            data-testid="question-source-results-summary"
            className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-950 px-5 py-4 text-white sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div>
                <div className="flex items-center gap-2 text-base font-semibold">
                  <ListChecks className="size-5 text-emerald-300" />
                  全部测试结果
                </div>
                <p className="mt-1 text-sm text-slate-300">
                  所有登录用户读取同一份平台历史；点击任意一项会直接打开完整题目和检查详情。
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                <Badge className="rounded-md bg-white text-slate-950 hover:bg-white">
                  已保存 {questionResultSummary.items.length} / {QUESTION_SOURCE_SAMPLES.length}
                </Badge>
                <Badge className="rounded-md bg-emerald-500 text-white hover:bg-emerald-500">
                  通过 {questionResultSummary.passed}
                </Badge>
                {questionResultSummary.needsReview ? (
                  <Badge className="rounded-md bg-rose-500 text-white hover:bg-rose-500">
                    需检查 {questionResultSummary.needsReview}
                  </Badge>
                ) : null}
              </div>
            </div>
            <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
              {questionResultSummary.items.map(({ row, payload, output }) => {
                const passed = output.evaluation?.passed === true;
                const needsReview = output.evaluation?.passed === false;
                return (
                  <button
                    key={row.id}
                    type="button"
                    data-testid={`question-source-result-${row.id}`}
                    onClick={() => chooseRunAndReveal(row)}
                    className={cn(
                      'group rounded-xl border p-3 text-left transition hover:-translate-y-0.5 hover:shadow-sm',
                      selectedRun?.id === row.id && !liveOutput
                        ? 'border-violet-300 bg-violet-50 ring-1 ring-violet-100'
                        : needsReview
                          ? 'border-rose-200 bg-rose-50/50 hover:border-rose-300'
                          : 'border-slate-200 bg-white hover:border-slate-300',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="line-clamp-2 text-sm font-semibold leading-5 text-slate-950">
                          {inputSummary(payload)}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>
                            返回 {output.questions.length} /{' '}
                            {output.requestedCount ?? output.questions.length} 题
                          </span>
                          <span>{formatTime(row.updatedAt)}</span>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold',
                          passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800',
                        )}
                      >
                        {passed ? (
                          <CheckCircle2 className="size-3.5" />
                        ) : (
                          <XCircle className="size-3.5" />
                        )}
                        {passed ? '通过' : '需检查'}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-end gap-1 text-xs font-medium text-violet-700">
                      查看完整结果
                      <ChevronRight className="size-3.5 transition group-hover:translate-x-0.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="h-fit overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]">
            <div className="border-b border-slate-200 px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-950">
                    {isFileScenario(scenario.id)
                      ? '上传过的文件'
                      : scenario.id === 'concept-text-explanation'
                        ? '10 个固定测试'
                        : '测试样本'}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {isFileScenario(scenario.id)
                      ? '选择历史文件或新上传'
                      : isQuestionScenario(scenario.id)
                        ? '选择完整条件后直接运行'
                        : scenario.id === 'concept-text-explanation'
                          ? '知识点 5 个 · 题目 5 个'
                          : '切换主题后重新生成'}
                  </div>
                </div>
                {isFileScenario(scenario.id) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FilePlus2 className="size-4" />
                    新上传
                  </Button>
                ) : null}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept={
                  scenario.id === 'calendar-natural-language-crud'
                    ? '.pdf,application/pdf'
                    : '.pdf,.pptx,.docx,.md,.txt,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                }
                onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  void chooseNewFile(file);
                  event.target.value = '';
                }}
              />
            </div>

            <div className="max-h-[calc(100vh-160px)] overflow-auto p-3">
              {isFileScenario(scenario.id) ? (
                <div className="space-y-2">
                  {selectedFile && !selectedFileId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedRunId(null);
                        setLiveOutput(null);
                      }}
                      className="w-full rounded-xl border border-sky-200 bg-sky-50 px-3 py-3 text-left"
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-sky-700 ring-1 ring-sky-200">
                          <Upload className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-sky-950">
                            {selectedFile.name}
                          </div>
                          <div className="mt-1 text-xs text-sky-700">
                            待运行 · {(selectedFile.size / 1024).toFixed(1)} KB
                          </div>
                        </div>
                      </div>
                    </button>
                  ) : null}
                  {loadingFiles ? (
                    <div className="flex items-center gap-2 px-2 py-6 text-sm text-slate-500">
                      <Loader2 className="size-4 animate-spin" /> 恢复文件历史…
                    </div>
                  ) : localFiles.length ? (
                    localFiles.map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => void chooseLocalFile(row)}
                        className={cn(
                          'w-full rounded-xl border px-3 py-3 text-left transition',
                          selectedFileId === row.id && !selectedRunId
                            ? 'border-sky-300 bg-sky-50'
                            : 'border-slate-200 bg-white hover:bg-slate-50',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                            <Upload className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-slate-900">
                              {row.fileName}
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span>{(row.fileSize / 1024).toFixed(1)} KB</span>
                              <span>{formatTime(row.uploadedAt)}</span>
                            </div>
                          </div>
                        </div>
                      </button>
                    ))
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-sm leading-6 text-slate-500">
                      还没有保存到本地的上传文件。
                    </div>
                  )}
                  {!loadingHistory && fileRuns.length ? (
                    <div className="border-t border-slate-200 pt-3">
                      <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                        生成历史
                      </div>
                      <div className="space-y-2">
                        {fileRuns.map((row) => {
                          const payload = payloadFromRow(row);
                          if (!payload) return null;
                          return (
                            <div
                              key={row.id}
                              className={cn(
                                'flex w-full items-stretch rounded-xl border text-left transition',
                                selectedRun?.id === row.id && !liveOutput
                                  ? 'border-slate-400 bg-slate-100'
                                  : 'border-slate-200 bg-white hover:bg-slate-50',
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => chooseRun(row)}
                                className="min-w-0 flex-1 px-3 py-3 text-left"
                              >
                                <div className="flex items-start gap-3">
                                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                                    <FileText className="size-4" />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-sm font-semibold text-slate-900">
                                      {payload.input.fileName}
                                    </div>
                                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                      <span>{outputKindLabel(payload.output)}</span>
                                      <span>{formatTime(row.updatedAt)}</span>
                                    </div>
                                  </div>
                                </div>
                              </button>
                              <button
                                type="button"
                                aria-label={`删除 ${payload.input.fileName} 的生成历史`}
                                title="删除生成历史"
                                onClick={() => setPendingDeleteRun(row)}
                                disabled={running || deletingRunId === row.id}
                                className="flex w-10 shrink-0 items-center justify-center rounded-r-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {deletingRunId === row.id ? (
                                  <Loader2 className="size-4 animate-spin" />
                                ) : (
                                  <Trash2 className="size-4" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    {scenario.id === 'concept-text-explanation'
                      ? EXPLANATION_TEST_CASES.map((testCase) => (
                          <button
                            key={testCase.id}
                            type="button"
                            onClick={() => selectExplanationTestCase(testCase)}
                            className={cn(
                              'w-full rounded-xl border px-3 py-3 text-left transition',
                              selectedExplanationTestId === testCase.id
                                ? 'border-violet-300 bg-violet-50 text-violet-950 ring-1 ring-violet-100'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                            )}
                          >
                            <div className="text-sm font-semibold leading-5">{testCase.title}</div>
                            <div className="mt-1 flex items-center justify-between gap-2 text-xs leading-5 text-slate-500">
                              <span>{testCase.description}</span>
                              {testCase.notebook ? (
                                <Badge
                                  variant="outline"
                                  className="shrink-0 rounded-md bg-white px-1.5 py-0 text-[10px] text-violet-700"
                                >
                                  {testCase.notebook.sections.length} 节知识
                                </Badge>
                              ) : null}
                            </div>
                          </button>
                        ))
                      : isQuestionScenario(scenario.id)
                        ? QUESTION_SOURCE_SAMPLES.map((sample) => (
                            <button
                              key={sample.id}
                              type="button"
                              data-testid={`question-source-sample-${sample.id}`}
                              onClick={() => selectQuestionSourceSample(sample)}
                              className={cn(
                                'w-full rounded-xl border px-3 py-3 text-left transition',
                                selectedQuestionSampleId === sample.id
                                  ? 'border-violet-200 bg-violet-50 text-violet-950'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold leading-5">
                                  {sample.title}
                                </span>
                                <Badge
                                  variant="outline"
                                  className="shrink-0 rounded-md bg-white font-mono text-[10px]"
                                >
                                  {sample.courseCode}
                                </Badge>
                              </div>
                              <div className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
                                {sample.topic}
                              </div>
                            </button>
                          ))
                        : sidebarPresets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setTopic(preset);
                                setLiveOutput(null);
                                setSelectedRunId(null);
                              }}
                              className={cn(
                                'w-full rounded-xl border px-3 py-3 text-left text-sm font-medium leading-5 transition',
                                topic === preset
                                  ? 'border-violet-200 bg-violet-50 text-violet-950'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                              )}
                            >
                              {preset}
                            </button>
                          ))}
                  </div>
                  <div className="border-t border-slate-200 pt-3">
                    <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      历史结果
                    </div>
                    <div className="space-y-2">
                      {runs.slice(0, 20).map((row) => {
                        const payload = payloadFromRow(row);
                        if (!payload) return null;
                        const questionEvaluation =
                          payload.output.kind === 'questions' ? payload.output.evaluation : null;
                        return (
                          <div
                            key={row.id}
                            className={cn(
                              'flex w-full items-stretch rounded-xl border text-left transition',
                              selectedRun?.id === row.id && !liveOutput
                                ? 'border-slate-400 bg-slate-100'
                                : 'border-slate-200 bg-white hover:bg-slate-50',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => chooseRunAndReveal(row)}
                              className="min-w-0 flex-1 px-3 py-3 text-left"
                            >
                              <div className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900">
                                {inputSummary(payload)}
                              </div>
                              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span>{outputKindLabel(payload.output)}</span>
                                  {questionEvaluation ? (
                                    <span
                                      className={cn(
                                        'rounded px-1.5 py-0.5 font-semibold',
                                        questionEvaluation.passed
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : 'bg-rose-100 text-rose-700',
                                      )}
                                    >
                                      {questionEvaluation.passed ? '通过' : '需检查'}
                                    </span>
                                  ) : null}
                                </span>
                                <span>{formatTime(row.updatedAt)}</span>
                              </div>
                            </button>
                            {row.storage !== 'shared' || row.canDelete ? (
                              <button
                                type="button"
                                aria-label={`删除 ${inputSummary(payload)} 的历史结果`}
                                title="删除历史结果"
                                onClick={() => setPendingDeleteRun(row)}
                                disabled={running || deletingRunId === row.id}
                                className="flex w-10 shrink-0 items-center justify-center rounded-r-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {deletingRunId === row.id ? (
                                  <Loader2 className="size-4 animate-spin" />
                                ) : (
                                  <Trash2 className="size-4" />
                                )}
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>

          <section className="min-w-0 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-950">
                <Sparkles className="size-4 text-violet-600" />
                本次测试输入
              </div>

              <div className="mt-4 grid gap-4">
                {scenario.id === 'memory-review-plan' ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800">
                    该独立记忆测试仍会创建正式课程问答与学习记忆；题源路由测试不会进入这里。
                  </div>
                ) : null}
                {scenario.id === 'notebook-overview-image' ||
                scenario.id === 'notebook-summary-content' ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                      <div className="space-y-2">
                        <Label>当前文件</Label>
                        <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                          {selectedFile?.name || '请从左侧新上传或选择历史文件'}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="size-4" /> 选择文件
                      </Button>
                    </div>
                    {scenario.id === 'notebook-overview-image' ? (
                      <>
                        <div className="grid gap-3 rounded-xl border border-violet-200 bg-violet-50/70 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
                          <div className="space-y-2">
                            <Label>queue 测试文件</Label>
                            <Select value={queueTestFilePath} onValueChange={setQueueTestFilePath}>
                              <SelectTrigger className="bg-white">
                                <SelectValue placeholder="选择仓库 queue 中的测试文件" />
                              </SelectTrigger>
                              <SelectContent>
                                {queueTestFiles.map((filePath) => (
                                  <SelectItem key={filePath} value={filePath}>
                                    {filePath}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void chooseQueueTestFile()}
                            disabled={!queueTestFilePath || running}
                          >
                            <Archive className="size-4" /> 从 queue 载入
                          </Button>
                        </div>
                        <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                          <div className="space-y-2">
                            <Label htmlFor="cover-title">Cheat Sheet 标题（可选）</Label>
                            <Input
                              id="cover-title"
                              value={coverTitle}
                              onChange={(event) => setCoverTitle(event.target.value)}
                              placeholder="例如：09 Series"
                              maxLength={120}
                            />
                            <p className="text-xs leading-5 text-slate-500">
                              留空时才从文件内容自动提取。
                            </p>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="cover-course">课程 / 项目（可选）</Label>
                            <Input
                              id="cover-course"
                              value={coverCourseLabel}
                              onChange={(event) => setCoverCourseLabel(event.target.value)}
                              placeholder="例如：MAT 136"
                              maxLength={80}
                            />
                            <p className="text-xs leading-5 text-slate-500">
                              不会默认使用当前页面课程，避免串课。
                            </p>
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label>资料用途</Label>
                            <Select
                              value={coverUsageProfile}
                              onValueChange={(value) =>
                                setCoverUsageProfile(value as CoverUsageProfile)
                              }
                            >
                              <SelectTrigger className="bg-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="auto">自动识别</SelectItem>
                                <SelectItem value="university_course">大学课程 / 讲义</SelectItem>
                                <SelectItem value="research">科研论文</SelectItem>
                                <SelectItem value="daily_use">日常资料</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="cover-focus">必须出现在图中的核心短语（可选）</Label>
                            <Textarea
                              id="cover-focus"
                              value={coverFocus}
                              onChange={(event) => setCoverFocus(event.target.value)}
                              placeholder={
                                '每行一个，建议 3-8 个。例如：\n发散判别法\n积分判别法\n比较法\n比值判别法'
                              }
                              maxLength={1200}
                              className="min-h-28 resize-y bg-white"
                            />
                            <p className="text-xs leading-5 text-slate-500">
                              填写后会作为内容重点直接交给图片模型，不再由程序叠字或修正结果。
                            </p>
                          </div>
                        </div>
                        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-800">
                          手动填写的字段优先于 AI 分析。流程只读取文件、准备 Cheat Sheet
                          结构，并调用正式 /api/generate/image；不会创建 Notebook、MarkdownSection
                          或课程记忆。图片与运行历史只保存到浏览器本地库。
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                          <Label>生成路径</Label>
                          <Select
                            value={coverUsageProfile}
                            onValueChange={(value) =>
                              setCoverUsageProfile(value as CoverUsageProfile)
                            }
                          >
                            <SelectTrigger className="bg-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="auto">AI 自动路由（测试路由能力）</SelectItem>
                              <SelectItem value="university_course">课程型笔记</SelectItem>
                              <SelectItem value="research">研究型论文笔记</SelectItem>
                              <SelectItem value="daily_use">日常资料索引</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs leading-5 text-slate-500">
                            自动路由会先让 AI
                            根据原文件给出分类和证据，再调用对应生成器；手动选择用于单独验收某条路径。
                          </p>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
                          原始文件通过 OpenAI Files API 直接交给正式结构化生成链路；不会创建
                          Notebook、MarkdownSection、课程记忆或题库数据。为避免长请求断线，OpenAI
                          会临时保留后台响应供轮询；平台侧完成结果和运行历史只保存在浏览器本地库。
                        </div>
                      </>
                    )}
                  </>
                ) : null}

                {scenario.id === 'calendar-natural-language-crud' ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                      <div className="space-y-2">
                        <Label>Syllabus PDF</Label>
                        <div className="flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                          {selectedFile?.name || '尚未选择 PDF'}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void parseCalendar()}
                        disabled={!selectedFile || running}
                      >
                        {running ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <CalendarDays className="size-4" />
                        )}
                        解析文件生成日历
                      </Button>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="calendar-instruction">自然语言日历操作</Label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id="calendar-instruction"
                          value={instruction}
                          onChange={(event) => setInstruction(event.target.value)}
                          placeholder="例如：删除 Test 1，或把周三复习改到周四晚上"
                          className="flex-1"
                        />
                        <Button
                          type="button"
                          onClick={() => void runCurrentFlow()}
                          disabled={running || !instruction.trim()}
                        >
                          {running ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Play className="size-4" />
                          )}
                          执行添加 / 修改 / 删除
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {[
                          `下周三晚上添加 45 分钟「${courseName || '当前课程'}」复习`,
                          '把刚才的复习改到周四晚上 7 点',
                          '删除刚才创建的复习日程',
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setInstruction(preset)}
                            className="rounded-md bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-200"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : null}

                {isQuestionScenario(scenario.id) ? (
                  <>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
                      使用仓库内的 MAT136（177 题）或 CSC148（302 题）脱敏题库快照。题库、Mock
                      笔记都不会写入课程业务数据；Mock
                      笔记只帮助理解检索意图，绝不用于生成题目。测试结果会写入平台共享历史，所有登录用户一致可见。每次运行先由
                      AI 规划检索词，再做本地混合 RAG；候选题由 AI
                      逐题验收，不合格时会改写检索词并重试。题库不足就保留缺口，完整轨迹随结果保存。
                    </div>
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
                      <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-violet-950">
                            {selectedQuestionSourceSample.title}
                          </span>
                          <Badge variant="outline" className="rounded-md bg-white font-mono">
                            {selectedQuestionSourceSample.courseCode}
                          </Badge>
                          <Badge variant="outline" className="rounded-md bg-white">
                            {questionScenarioHasNotes ? '含 Mock 笔记' : '无笔记'}
                          </Badge>
                        </div>
                        <p className="mt-2 text-sm leading-6 text-violet-900">{topic}</p>
                        <p className="mt-1 text-xs leading-5 text-violet-700">
                          {questionSourceCase === 'sufficient_bank'
                            ? '使用完整本地题库。'
                            : questionSourceCase.startsWith('empty_')
                              ? '模拟候选题库为空。'
                              : `模拟现有 ${Math.min(partialBankSize, Math.max(0, requestedQuestionCount - 1))} 题，其余缺口交给路由补足。`}
                          {questionScenarioHasNotes
                            ? ' Mock 笔记已随样本带入。'
                            : ' 不提供 Mock 笔记。'}
                        </p>
                      </div>
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <Label>请求题量</Label>
                        <Select
                          value={String(requestedQuestionCount)}
                          onValueChange={(value) => {
                            setRequestedQuestionCount(Number(value));
                            setLiveOutput(null);
                            setSelectedRunId(null);
                          }}
                        >
                          <SelectTrigger className="bg-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Array.from({ length: 12 }, (_, index) => index + 1).map((count) => (
                              <SelectItem key={count} value={String(count)}>
                                {count} 道
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs leading-5 text-slate-500">
                          其余测试条件由左侧样本固定。
                        </p>
                      </div>
                    </div>
                  </>
                ) : null}

                {scenario.id === 'concept-text-explanation' ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900">
                      左侧 10 条是完整、固定的测试样本，不需要再用下拉菜单组装条件。
                      “无笔记”不会读取当前课程资料或记忆；“有模拟笔记”只注入本页完整展示的提取知识。
                    </div>

                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <Badge className="rounded-md bg-slate-950 text-white hover:bg-slate-950">
                        {explanationKind === 'concept' ? '知识点讲解' : '题目讲解'}
                      </Badge>
                      <Badge
                        className={cn(
                          'rounded-md',
                          explanationNoteMode === 'with_extracted_notes'
                            ? 'bg-violet-600 text-white hover:bg-violet-600'
                            : 'bg-amber-500 text-white hover:bg-amber-500',
                        )}
                      >
                        {explanationNoteMode === 'with_extracted_notes'
                          ? '有模拟笔记提取'
                          : '无笔记 · 仅一般知识'}
                      </Badge>
                      <span className="text-sm font-semibold text-slate-800">
                        {selectedExplanationTestCase.title}
                      </span>
                    </div>

                    {selectedExplanationTestCase.notebook ? (
                      <section className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/60 p-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <div className="text-sm font-semibold text-violet-950">
                              模拟笔记提取到的知识
                            </div>
                            <div className="mt-1 text-xs leading-5 text-violet-700">
                              {selectedExplanationTestCase.notebook.title} ·{' '}
                              {selectedExplanationTestCase.notebook.fileName}
                            </div>
                          </div>
                          <Badge variant="outline" className="w-fit rounded-md bg-white">
                            {selectedExplanationTestCase.notebook.sections.length} 个提取章节
                          </Badge>
                        </div>
                        <div className="grid gap-3 xl:grid-cols-3">
                          {selectedExplanationTestCase.notebook.sections.map((section, index) => (
                            <article
                              key={section.key}
                              className="rounded-xl border border-violet-100 bg-white p-4"
                            >
                              <div className="flex items-start gap-2">
                                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-violet-100 font-mono text-[11px] font-semibold text-violet-700">
                                  {index + 1}
                                </span>
                                <div className="font-semibold leading-6 text-slate-950">
                                  {section.title}
                                </div>
                              </div>
                              <p className="mt-3 text-sm font-medium leading-6 text-violet-900">
                                {section.summary}
                              </p>
                              <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-slate-600">
                                {section.markdown}
                              </p>
                            </article>
                          ))}
                        </div>
                      </section>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
                        这条测试不注入任何笔记知识，可用于检查讲解是否诚实标注“仅依据一般知识”。
                      </div>
                    )}

                    <div className="space-y-2">
                      <Label htmlFor={`${scenario.id}-topic`}>
                        {explanationKind === 'problem' ? '完整题面' : '知识点'}
                      </Label>
                      <Textarea
                        id={`${scenario.id}-topic`}
                        value={topic}
                        onChange={(event) => setTopic(event.target.value)}
                        className={cn(
                          'resize-y',
                          explanationKind === 'problem' ? 'min-h-48 font-mono text-sm' : 'min-h-24',
                        )}
                        placeholder={
                          explanationKind === 'problem'
                            ? '粘贴完整题面；不要只写一个无法定位的题目标题。'
                            : '输入要讲解的知识点'
                        }
                      />
                      <p className="text-xs leading-5 text-slate-500">
                        {explanationKind === 'problem'
                          ? '题目讲解会检查题意重述、方法选择、逐步解答、最终结论和答案检查。'
                          : '知识点讲解会检查直觉、准确表述、条件边界、例子、误区和自检。'}
                      </p>
                    </div>
                  </div>
                ) : null}

                {scenario.id === 'concept-ppt-explanation' ? (
                  <div className="space-y-2">
                    <Label htmlFor={`${scenario.id}-topic`}>知识点</Label>
                    <Textarea
                      id={`${scenario.id}-topic`}
                      value={topic}
                      onChange={(event) => setTopic(event.target.value)}
                      className="min-h-24 resize-y"
                    />
                  </div>
                ) : null}

                {scenario.id === 'memory-review-plan' ? (
                  <div className="grid gap-4 xl:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="memory-practice">模拟刷题记录</Label>
                      <Textarea
                        id="memory-practice"
                        value={practiceHistory}
                        onChange={(event) => setPracticeHistory(event.target.value)}
                        className="min-h-32 resize-y bg-slate-50"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="memory-questions">模拟问答记录</Label>
                      <Textarea
                        id="memory-questions"
                        value={questionHistory}
                        onChange={(event) => setQuestionHistory(event.target.value)}
                        className="min-h-32 resize-y bg-slate-50"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="memory-facts">模拟学习记忆</Label>
                      <Textarea
                        id="memory-facts"
                        value={memory}
                        onChange={(event) => setMemory(event.target.value)}
                        className="min-h-32 resize-y bg-slate-50"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="memory-schedule">可用时间 / 日程</Label>
                      <Textarea
                        id="memory-schedule"
                        value={schedule}
                        onChange={(event) => setSchedule(event.target.value)}
                        className="min-h-32 resize-y bg-slate-50"
                      />
                    </div>
                  </div>
                ) : null}

                {scenario.id !== 'calendar-natural-language-crud' ? (
                  <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-sm text-slate-500">
                      {phase ||
                        saveMessage ||
                        (scenario.id === 'notebook-overview-image'
                          ? `文本模型：${providerId}:${modelId} · 图片模型：${NOTEBOOK_OVERVIEW_IMAGE_PROVIDER_ID}:${NOTEBOOK_OVERVIEW_IMAGE_MODEL_ID}`
                          : `当前模型：${providerId}:${modelId}`)}
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      {isQuestionScenario(scenario.id) ? (
                        <Button
                          type="button"
                          size="lg"
                          variant="outline"
                          data-testid="question-source-run-remaining"
                          onClick={() => void runRemainingQuestionSourceTests()}
                          disabled={running || !remainingQuestionSourceSamples.length}
                          className="rounded-xl"
                        >
                          {running && batchProgress ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <ListChecks className="size-4" />
                          )}
                          {running && batchProgress
                            ? `批量测试 ${batchProgress}`
                            : remainingQuestionSourceSamples.length
                              ? `运行剩余 ${remainingQuestionSourceSamples.length} 个测试`
                              : '10 个测试已全部保存'}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="lg"
                        data-testid={
                          isQuestionScenario(scenario.id) ? 'question-source-run' : undefined
                        }
                        onClick={() => void runCurrentFlow()}
                        disabled={
                          running ||
                          (isFileScenario(scenario.id) && !selectedFile) ||
                          (scenario.id === 'concept-text-explanation' &&
                            explanationNoteMode === 'with_extracted_notes' &&
                            !selectedExplanationTestCase.notebook)
                        }
                        className="rounded-xl bg-slate-950 hover:bg-slate-800"
                      >
                        {running ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Sparkles className="size-4" />
                        )}
                        {running
                          ? isQuestionScenario(scenario.id)
                            ? '选题中'
                            : '生成中'
                          : scenarioActionLabel(scenario.id)}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-slate-500">{phase || saveMessage}</div>
                )}

                {error ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-700">
                    {error}
                  </div>
                ) : null}
              </div>
            </div>

            <div
              id="platform-flow-result-details"
              className="min-h-[560px] scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="mb-5 flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-950">
                    {visibleOutput?.kind === 'image' ? (
                      <ImageIcon className="size-4 text-violet-600" />
                    ) : visibleOutput?.kind === 'calendar' ? (
                      <CalendarDays className="size-4 text-sky-600" />
                    ) : visibleOutput?.kind === 'text' || visibleOutput?.kind === 'explanation' ? (
                      <MessageSquareText className="size-4 text-emerald-600" />
                    ) : (
                      <BookOpenCheck className="size-4 text-violet-600" />
                    )}
                    {isQuestionScenario(scenario.id) ? '选题结果' : '生成结果'}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {isQuestionScenario(scenario.id)
                      ? '页面会自动检查题量、正式题目格式与题源；题目内容质量仍需人眼复核。'
                      : '结果只供人眼检查，页面不会自动给出通过或失败结论。'}
                  </p>
                </div>
                {selectedRun && !liveOutput ? (
                  <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-slate-500">
                    {scenario.id === 'notebook-overview-image' &&
                    selectedPayload?.output.kind === 'image' &&
                    selectedRun &&
                    !liveOutput ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void prepareImageRegeneration()}
                        disabled={running}
                        title="恢复原文件和当时的输入；确认后再次生成，会产生新的图片费用"
                      >
                        <RefreshCw className="size-3.5" />
                        重新生成
                      </Button>
                    ) : null}
                    {selectedRun ? (
                      <>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="size-3" /> {formatTime(selectedRun.updatedAt)}
                        </span>
                        <span className="font-mono">${runCost(selectedRun).toFixed(4)}</span>
                        <ChevronRight className="size-4" />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {running && !visibleOutput ? (
                <div className="flex min-h-[440px] flex-col items-center justify-center gap-4 text-center">
                  <Loader2 className="size-10 animate-spin text-violet-600" />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {phase ||
                        (isQuestionScenario(scenario.id)
                          ? 'AI 正在检索并验收题库候选'
                          : 'AI 正在生成结果')}
                    </div>
                    <div className="mt-1 text-sm text-slate-500">
                      {isQuestionScenario(scenario.id)
                        ? '完成后会立即保存到本地与平台共享历史。'
                        : '完成后会立即保存，不需要再次付费生成。'}
                    </div>
                  </div>
                </div>
              ) : visibleOutput ? (
                <PlatformFlowResultPreview output={visibleOutput} />
              ) : (
                <div className="flex min-h-[440px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-8 text-center">
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
                    <Sparkles className="size-5" />
                  </span>
                  <div>
                    <div className="font-semibold text-slate-900">还没有可检查的结果</div>
                    <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">
                      {isQuestionScenario(scenario.id)
                        ? '从左侧选择题源样本并开始选题；以前保存的结果也可以从左侧重新打开。'
                        : '从左侧选择样本或上传文件，设置本次输入后开始生成；以前的付费结果也可以从左侧重新打开。'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
      <DeleteTestRunDialog
        open={Boolean(pendingDeleteRun)}
        runLabel={
          pendingDeletePayload
            ? inputSummary(pendingDeletePayload)
            : pendingDeleteRun?.title || '未命名运行'
        }
        deleting={Boolean(deletingRunId)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteRun(null);
        }}
        onConfirm={deleteRun}
      />
    </main>
  );
}
