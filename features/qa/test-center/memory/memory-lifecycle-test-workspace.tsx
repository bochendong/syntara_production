'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Loader2,
  RefreshCw,
  UserRound,
  UserRoundPlus,
  CalendarDays,
  PencilLine,
  Trash2,
  Layers3,
  Search,
  BrainCircuit,
  Sparkles,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  HardDrive,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  LOCAL_PROBLEM_WRITEBACK_CASES,
  LOCAL_MEMORY_TEST_USER_FIXTURES,
  ensureLocalMemoryTestUserCohort,
  prepareLocalMemoryTestScenarioRun,
  disposeLocalMemoryTestScenarioRun,
  runLocalMemoryTestAction,
  queryLocalMemoryTest,
  buildLocalMemoryEvidence,
  type LocalProblemWritebackCase,
} from '@/features/qa/test-center/memory/local-memory-test-store';
import {
  CSC148_SOURCE_UPLOAD_CASES,
  type Csc148SourceUploadCase,
} from '@/features/qa/test-center/memory/csc148-source-upload-cases';
import {
  CSC148_QUESTION_WRITEBACK_CASES,
  type LocalQuestionDiagnosisResponse,
  type LocalQuestionWritebackCase,
} from '@/features/qa/test-center/memory/csc148-question-writeback-cases';
import {
  type LocalMemoryActivityLatestResult,
  loadLocalMemoryActivityLatestResults,
  type LocalMemoryActivityScenarioId,
  saveLocalMemoryActivityLatestResult,
} from '@/features/qa/test-center/memory/local-memory-activity-result-store';
import {
  type LocalSourceUploadLatestResult,
  loadLocalSourceUploadLatestResults,
  createLocalSourceUploadLatestResult,
  saveLocalSourceUploadLatestResult,
} from '@/features/qa/test-center/memory/local-memory-source-test-result-store';
import { MEMORY_SYSTEM_TEST_SCENARIOS } from '@/features/qa/test-center/registry';
import type {
  NotebookRouteDecision,
  NotebookStudyGuide,
  NotebookAnswerContract,
  PlatformFlowOutput,
} from '@/features/qa/test-center/workspace/types';
import type { ImageGenerationResult, ImageGenerationCostEstimate } from '@/lib/media/types';
import { useSettingsStore } from '@/lib/store/settings';
import { backendJson } from '@/lib/utils/backend-api';
import {
  type Snapshot,
  type MutationResponse,
  type SourceResultView,
  completedSourceStageCount,
  learnerProfileFromSnapshot,
  usageSummaryFromSnapshot,
  exactFactValue,
  formatLocalDate,
  CountCard,
  SourceHistoryPreview,
  StudyMemoryList,
  JsonBlock,
  MutationEvidence,
  TestSteps,
  SnapshotCounts,
} from './memory-lifecycle-evidence';
import {
  GROUP_LABELS,
  ProblemWritebackCaseSidebar,
  QuestionWritebackCaseSidebar,
  SourceUploadCaseSidebar,
  CurrentTestSidebar,
} from './memory-lifecycle-sidebars';
import { ProblemWritebackPanel } from './problem-writeback-panel';
import { QuestionWritebackPanel } from './question-writeback-panel';
import { SourceUploadPanel } from './source-upload-panel';

type AiTask = 'questions' | 'explanation' | 'review_plan' | 'next_action';

const SOURCE_COVER_IMAGE_PROVIDER_ID = 'openai-image' as const;

const SOURCE_COVER_IMAGE_MODEL_ID = 'gpt-image-2';

type QueueSourceResponse = {
  sourceId: string;
  filename: string;
  queuePath: string;
  content: string;
  size: number;
  modifiedAt: number;
};

type SourceMarkdownNotebookResponse = {
  storage: 'none';
  preview: {
    source: {
      title: string;
      hash: string;
      openaiFileId: string | null;
      aiSynthesisInput: 'openai_file_id' | 'extracted_text' | 'not_used';
    };
    classification: {
      documentType: string;
      usageProfile: string;
      topic: string;
      courseCode: string | null;
    };
    title: string;
    routing: NotebookRouteDecision;
    studyGuide: NotebookStudyGuide;
    sections: Array<{ key: string; title: string; summary: string; markdown: string }>;
    answerContract: NotebookAnswerContract | null;
  };
};

type SourceCoverPromptResponse = {
  storage: 'none';
  preview: {
    source: {
      title: string;
      hash: string;
      openaiFileId: string | null;
      aiSynthesisInput: 'openai_file_id' | 'extracted_text' | 'not_used';
    };
    classification: { documentType: string; usageProfile: string; topic: string };
    prompt: string;
    summary: string;
    sections: Array<{ title: string; summary: string }>;
  };
};

type ImageGenerationResponse = {
  result: ImageGenerationResult;
  costEstimate?: ImageGenerationCostEstimate;
};

type AiResponse = {
  action: 'generate';
  task: AiTask;
  model: string;
  usage: unknown;
  context: {
    instruction: string;
    evidence: Array<{ id: string; layer: string; title: string; content: string }>;
    recall: unknown;
  };
  output: {
    title: string;
    summary: string;
    items: Array<{
      title: string;
      content: string;
      evidenceIds: string[];
      difficulty: string | null;
      minutes: number | null;
    }>;
    adaptations: string[];
    uncertainty: string[];
  };
  evidenceChecks: Array<{
    title: string;
    passed: boolean;
    citedIds: string[];
    unknownIds: string[];
  }>;
  passedMachineCheck: boolean;
};

const AI_API = '/api/platform-tests/memory-local-ai';

const CHECK_STORAGE_KEY = 'syntara-memory-phase2-manual-checks';

const COHORT_SCENARIO_ID = 'memory-simulated-user';

const SOURCE_UPLOAD_SCENARIO_ID = 'memory-source-upload-writeback';

const AI_TASK_BY_SCENARIO: Record<string, AiTask> = {
  'memory-ai-question-generation': 'questions',
  'memory-ai-explanation': 'explanation',
  'memory-ai-review-plan': 'review_plan',
  'memory-ai-next-action': 'next_action',
};

const AI_TASK_LABELS: Record<AiTask, string> = {
  questions: '基于记忆生成三道递进题',
  explanation: '基于记忆进行个性化讲解',
  review_plan: '基于记忆制定三天复习计划',
  next_action: '基于记忆推荐下一学习动作',
};

function imageResultUrl(result: ImageGenerationResult) {
  if (result.url) return result.url;
  if (!result.base64) return '';
  return result.base64.startsWith('data:')
    ? result.base64
    : `data:image/png;base64,${result.base64}`;
}

export function MemoryLifecycleTestWorkspace({ activeScenarioId }: { activeScenarioId: string }) {
  const activeScenario =
    MEMORY_SYSTEM_TEST_SCENARIOS.find((scenario) => scenario.id === activeScenarioId) ||
    MEMORY_SYSTEM_TEST_SCENARIOS[0];
  const activeScenarioIndex = MEMORY_SYSTEM_TEST_SCENARIOS.findIndex(
    (scenario) => scenario.id === activeScenario.id,
  );
  const previousScenario = MEMORY_SYSTEM_TEST_SCENARIOS[activeScenarioIndex - 1] || null;
  const nextScenario = MEMORY_SYSTEM_TEST_SCENARIOS[activeScenarioIndex + 1] || null;
  const activeTestNumber = String(activeScenarioIndex + 1).padStart(2, '0');
  const activeAiTask = AI_TASK_BY_SCENARIO[activeScenario.id];
  const providerId = useSettingsStore((state) => state.providerId);
  const modelId = useSettingsStore((state) => state.modelId);
  const imageProvidersConfig = useSettingsStore((state) => state.imageProvidersConfig);

  const [personaSelections, setPersonaSelections] = useState<Record<string, string>>({});
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [cohortSnapshots, setCohortSnapshots] = useState<Snapshot[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [lastMutation, setLastMutation] = useState<MutationResponse | null>(null);
  const [query, setQuery] = useState('我目前在递归上掌握了什么、薄弱在哪里，今晚应该复习什么？');
  const [queryResult, setQueryResult] = useState<unknown>(null);
  const [aiRuns, setAiRuns] = useState<AiResponse[]>([]);
  const [factNamespace, setFactNamespace] = useState('preference');
  const [factKey, setFactKey] = useState('language');
  const [factValue, setFactValue] = useState('"zh-CN"');
  const [calendarStartsAt, setCalendarStartsAt] = useState('2026-07-16T20:00');
  const [manualChecks, setManualChecks] = useState<Record<string, boolean>>({});
  const [selectedProblemCaseId, setSelectedProblemCaseId] = useState(
    LOCAL_PROBLEM_WRITEBACK_CASES[0].id,
  );
  const [selectedQuestionCaseId, setSelectedQuestionCaseId] = useState(
    CSC148_QUESTION_WRITEBACK_CASES[0].id,
  );
  const [selectedSourceCaseId, setSelectedSourceCaseId] = useState(
    CSC148_SOURCE_UPLOAD_CASES[0].id,
  );
  const [sourceResultView, setSourceResultView] = useState<SourceResultView>('memory');
  const [sourceRunPhase, setSourceRunPhase] = useState('');
  const [sourceMemoryMutation, setSourceMemoryMutation] = useState<MutationResponse | null>(null);
  const [sourceNotebookMutation, setSourceNotebookMutation] = useState<MutationResponse | null>(
    null,
  );
  const [sourceCoverMutation, setSourceCoverMutation] = useState<MutationResponse | null>(null);
  const [sourceStageErrors, setSourceStageErrors] = useState<
    Partial<Record<SourceResultView, string>>
  >({});
  const [sourceLatestResults, setSourceLatestResults] = useState<
    Record<string, LocalSourceUploadLatestResult>
  >({});
  const [activityLatestResults, setActivityLatestResults] = useState<
    Record<string, LocalMemoryActivityLatestResult>
  >({});
  const selectedProblemCase =
    LOCAL_PROBLEM_WRITEBACK_CASES.find((item) => item.id === selectedProblemCaseId) ||
    LOCAL_PROBLEM_WRITEBACK_CASES[0];
  const selectedSourceCase =
    CSC148_SOURCE_UPLOAD_CASES.find((item) => item.id === selectedSourceCaseId) ||
    CSC148_SOURCE_UPLOAD_CASES[0];
  const selectedQuestionCase =
    CSC148_QUESTION_WRITEBACK_CASES.find((item) => item.id === selectedQuestionCaseId) ||
    CSC148_QUESTION_WRITEBACK_CASES[0];
  const selectedSourceLatestResult = sourceLatestResults[selectedSourceCase.id] || null;
  const selectedFixtureUserId =
    activeScenario.id === 'memory-problem-writeback'
      ? selectedProblemCase.fixtureUserId
      : activeScenario.id === 'memory-source-upload-writeback'
        ? selectedSourceCase.fixtureUserId
        : activeScenario.id === 'memory-question-writeback'
          ? selectedQuestionCase.fixtureUserId
          : personaSelections[activeScenario.id] || LOCAL_MEMORY_TEST_USER_FIXTURES[0].userId;
  const selectedFixture =
    LOCAL_MEMORY_TEST_USER_FIXTURES.find((fixture) => fixture.userId === selectedFixtureUserId) ||
    LOCAL_MEMORY_TEST_USER_FIXTURES[0];

  useEffect(() => {
    try {
      const savedChecks = localStorage.getItem(CHECK_STORAGE_KEY);
      if (savedChecks) setManualChecks(JSON.parse(savedChecks) as Record<string, boolean>);
    } catch {
      // Keep the manual test UI usable when local history is malformed.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setBusy('prepare_run');
    setError('');
    setSnapshot(null);
    setLastMutation(null);
    setQueryResult(null);
    setSourceResultView('memory');
    setSourceRunPhase('');
    setSourceMemoryMutation(null);
    setSourceNotebookMutation(null);
    setSourceCoverMutation(null);
    setSourceStageErrors({});
    if (activeAiTask) {
      setAiRuns((current) => current.filter((runItem) => runItem.task !== activeAiTask));
    }
    void (async () => {
      const snapshots = await ensureLocalMemoryTestUserCohort();
      if (cancelled) return;
      setCohortSnapshots(snapshots);
      if (activeScenario.id === COHORT_SCENARIO_ID) {
        const selected =
          snapshots.find((item) => item.user.id === selectedFixtureUserId) || snapshots[0] || null;
        if (selected) setSnapshot(selected);
        return;
      }

      let latestSourceResult: LocalSourceUploadLatestResult | null = null;
      if (activeScenario.id === SOURCE_UPLOAD_SCENARIO_ID) {
        const latestResults = await loadLocalSourceUploadLatestResults();
        if (cancelled) return;
        setSourceLatestResults(
          Object.fromEntries(latestResults.map((result) => [result.testCaseId, result])),
        );
        latestSourceResult =
          latestResults.find((result) => result.testCaseId === selectedSourceCaseId) || null;
      }

      let latestActivityResult: LocalMemoryActivityLatestResult | null = null;
      if (
        activeScenario.id === 'memory-problem-writeback' ||
        activeScenario.id === 'memory-question-writeback'
      ) {
        const latestResults = await loadLocalMemoryActivityLatestResults(
          activeScenario.id as LocalMemoryActivityScenarioId,
        );
        if (cancelled) return;
        setActivityLatestResults(
          Object.fromEntries(latestResults.map((result) => [result.caseId, result])),
        );
        const selectedCaseId =
          activeScenario.id === 'memory-problem-writeback'
            ? selectedProblemCaseId
            : selectedQuestionCaseId;
        latestActivityResult =
          latestResults.find((result) => result.caseId === selectedCaseId) || null;
      }

      const runSnapshot = await prepareLocalMemoryTestScenarioRun({
        scenarioId: activeScenario.id,
        fixtureUserId: selectedFixtureUserId,
      });
      try {
        if (cancelled) return;
        const latestSnapshot =
          latestSourceResult?.coverMutation?.snapshot ||
          latestSourceResult?.notebookMutation?.snapshot ||
          latestSourceResult?.memoryMutation?.snapshot ||
          latestActivityResult?.mutation?.snapshot ||
          runSnapshot;
        setSnapshot(latestSnapshot);
        if (latestActivityResult) setLastMutation(latestActivityResult.mutation);
        if (latestSourceResult) {
          setSourceMemoryMutation(latestSourceResult.memoryMutation);
          setSourceNotebookMutation(latestSourceResult.notebookMutation);
          setSourceCoverMutation(latestSourceResult.coverMutation);
          setSourceStageErrors(latestSourceResult.stageErrors);
          setSourceRunPhase(
            latestSourceResult.status === 'running'
              ? `上次运行未完成；已保留 ${completedSourceStageCount(latestSourceResult)}/3 项。`
              : latestSourceResult.phase,
          );
        }
      } finally {
        await disposeLocalMemoryTestScenarioRun(runSnapshot.user.id);
      }
    })()
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught));
      })
      .finally(() => {
        if (!cancelled) setBusy(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeAiTask,
    activeScenario.id,
    selectedFixtureUserId,
    selectedProblemCaseId,
    selectedQuestionCaseId,
    selectedSourceCaseId,
  ]);

  const latestAi = activeAiTask
    ? aiRuns.find((runItem) => runItem.task === activeAiTask) || null
    : null;
  async function run(label: string, operation: () => Promise<void>) {
    setBusy(label);
    setError('');
    try {
      await operation();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
    }
  }

  async function prepareDisposableRun() {
    return prepareLocalMemoryTestScenarioRun({
      scenarioId: activeScenario.id,
      fixtureUserId: selectedFixtureUserId,
    });
  }

  async function mutate(
    action: string,
    extra: Record<string, unknown> | ((prepared: Snapshot) => Record<string, unknown>) = {},
  ) {
    await run(action, async () => {
      const prepared = await prepareDisposableRun();
      try {
        const resolvedExtra = typeof extra === 'function' ? extra(prepared) : extra;
        const response = await runLocalMemoryTestAction({
          action,
          userId: prepared.user.id,
          ...resolvedExtra,
        });
        setSnapshot(response.snapshot);
        setLastMutation(response);
        if (
          activeScenario.id === 'memory-problem-writeback' &&
          action === 'record_problem_attempts'
        ) {
          const saved = await saveLocalMemoryActivityLatestResult({
            scenarioId: 'memory-problem-writeback',
            caseId: selectedProblemCase.id,
            fixtureUserId: selectedProblemCase.fixtureUserId,
            mutation: response,
          });
          setActivityLatestResults((current) => ({
            ...current,
            [saved.caseId]: saved,
          }));
        }
      } finally {
        await disposeLocalMemoryTestScenarioRun(prepared.user.id);
      }
    });
  }

  async function reloadScenario() {
    await run('prepare_run', async () => {
      const snapshots = await ensureLocalMemoryTestUserCohort();
      setCohortSnapshots(snapshots);
      setLastMutation(null);
      setQueryResult(null);
      if (activeScenario.id === COHORT_SCENARIO_ID) {
        const baseline =
          snapshots.find((item) => item.user.id === selectedFixtureUserId) || snapshots[0];
        if (baseline) setSnapshot(baseline);
        return;
      }
      const prepared = await prepareDisposableRun();
      try {
        setSnapshot(prepared);
      } finally {
        await disposeLocalMemoryTestScenarioRun(prepared.user.id);
      }
    });
  }

  async function runQuery() {
    await run('query', async () => {
      const prepared = await prepareDisposableRun();
      try {
        setQueryResult(await queryLocalMemoryTest(prepared.user.id, query));
        setSnapshot(prepared);
      } finally {
        await disposeLocalMemoryTestScenarioRun(prepared.user.id);
      }
    });
  }

  async function generate(task: AiTask) {
    await run(`generate:${task}`, async () => {
      const prepared = await prepareDisposableRun();
      try {
        const localContext = await buildLocalMemoryEvidence(prepared.user.id);
        const response = await backendJson<AiResponse>(AI_API, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-generation-test-no-charge': 'true',
          },
          body: JSON.stringify({
            action: 'generate',
            userId: prepared.user.id,
            task,
            context: {
              instruction: localContext.instruction,
              evidence: localContext.evidence,
            },
          }),
        });
        setAiRuns([response, ...aiRuns].slice(0, 20));
        setSnapshot(localContext.snapshot);
      } finally {
        await disposeLocalMemoryTestScenarioRun(prepared.user.id);
      }
    });
  }

  async function runQuestionWritebackCase() {
    await run('record_question_case', async () => {
      const prepared = await prepareDisposableRun();
      try {
        const baselineProfile = learnerProfileFromSnapshot(prepared);
        const modelHeaders: Record<string, string> =
          providerId === 'openai' && modelId ? { 'x-model': `openai:${modelId}` } : {};
        const diagnosisResponse = await backendJson<LocalQuestionDiagnosisResponse>(
          '/api/platform-tests/memory-local-question-diagnosis',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-generation-test-no-charge': 'true',
              ...modelHeaders,
            },
            body: JSON.stringify({
              action: 'diagnose_question',
              caseId: selectedQuestionCase.id,
              question: selectedQuestionCase.userMessage,
              source: selectedQuestionCase.sourceFilename
                ? {
                    filename: selectedQuestionCase.sourceFilename,
                    title: selectedQuestionCase.sourceTitle,
                  }
                : null,
              baseline: {
                userId: selectedFixture.userId,
                name: selectedFixture.name,
                level: baselineProfile?.levelLabel || selectedFixture.learnerProfile.levelLabel,
                summary: baselineProfile?.summary || selectedFixture.learnerProfile.summary,
                mastered: baselineProfile?.mastered || selectedFixture.learnerProfile.mastered,
                weaknesses:
                  baselineProfile?.weaknesses || selectedFixture.learnerProfile.weaknesses,
              },
            }),
          },
        );
        const response = await runLocalMemoryTestAction({
          action: 'record_question_case',
          userId: prepared.user.id,
          testCaseId: selectedQuestionCase.id,
          diagnosisResponse,
        });
        const saved = await saveLocalMemoryActivityLatestResult({
          scenarioId: 'memory-question-writeback',
          caseId: selectedQuestionCase.id,
          fixtureUserId: selectedQuestionCase.fixtureUserId,
          mutation: response,
        });
        setSnapshot(response.snapshot);
        setLastMutation(response);
        setActivityLatestResults((current) => ({
          ...current,
          [saved.caseId]: saved,
        }));
      } finally {
        await disposeLocalMemoryTestScenarioRun(prepared.user.id);
      }
    });
  }

  function toggleManualCheck(label: string, checked: boolean) {
    const key = `${activeScenario.id}:${label}`;
    const next = { ...manualChecks, [key]: checked };
    setManualChecks(next);
    localStorage.setItem(CHECK_STORAGE_KEY, JSON.stringify(next));
  }

  function toggleCaseManualCheck(caseId: string, label: string, checked: boolean) {
    const key = `${activeScenario.id}:${caseId}:${label}`;
    const next = { ...manualChecks, [key]: checked };
    setManualChecks(next);
    localStorage.setItem(CHECK_STORAGE_KEY, JSON.stringify(next));
  }

  function selectCohortUser(selectedSnapshot: Snapshot) {
    setPersonaSelections((current) => ({
      ...current,
      [activeScenario.id]: selectedSnapshot.user.id,
    }));
    setLastMutation(null);
    setQueryResult(null);
  }

  function selectProblemWritebackCase(testCase: LocalProblemWritebackCase) {
    const latestResult = activityLatestResults[testCase.id] || null;
    setSelectedProblemCaseId(testCase.id);
    setLastMutation(latestResult?.mutation || null);
    if (latestResult?.mutation) setSnapshot(latestResult.mutation.snapshot);
    setQueryResult(null);
    setError('');
  }

  function selectQuestionWritebackCase(testCase: LocalQuestionWritebackCase) {
    const latestResult = activityLatestResults[testCase.id] || null;
    setSelectedQuestionCaseId(testCase.id);
    setLastMutation(latestResult?.mutation || null);
    if (latestResult?.mutation) setSnapshot(latestResult.mutation.snapshot);
    setQueryResult(null);
    setError('');
  }

  function selectSourceUploadCase(testCase: Csc148SourceUploadCase) {
    const latestResult = sourceLatestResults[testCase.id] || null;
    setSelectedSourceCaseId(testCase.id);
    setLastMutation(null);
    setQueryResult(null);
    setSourceResultView('memory');
    setSourceRunPhase(
      latestResult?.status === 'running'
        ? `上次运行未完成；已保留 ${completedSourceStageCount(latestResult)}/3 项。`
        : latestResult?.phase || '',
    );
    setSourceMemoryMutation(latestResult?.memoryMutation || null);
    setSourceNotebookMutation(latestResult?.notebookMutation || null);
    setSourceCoverMutation(latestResult?.coverMutation || null);
    setSourceStageErrors(latestResult?.stageErrors || {});
    const latestSnapshot =
      latestResult?.coverMutation?.snapshot ||
      latestResult?.notebookMutation?.snapshot ||
      latestResult?.memoryMutation?.snapshot;
    if (latestSnapshot) setSnapshot(latestSnapshot);
    setError('');
  }

  async function runSourceUploadCase() {
    await run('record_source_upload_case', async () => {
      const prepared = await prepareDisposableRun();
      const startedAt = Date.now();
      let latestResult = createLocalSourceUploadLatestResult({
        testCaseId: selectedSourceCase.id,
        fixtureUserId: selectedSourceCase.fixtureUserId,
        runId:
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${selectedSourceCase.id}-${startedAt}`,
        startedAt,
      });
      const persistLatestResult = async (
        patch: Partial<LocalSourceUploadLatestResult>,
      ): Promise<void> => {
        latestResult = { ...latestResult, ...patch, updatedAt: Date.now() };
        await saveLocalSourceUploadLatestResult(latestResult);
        setSourceLatestResults((current) => ({
          ...current,
          [latestResult.testCaseId]: latestResult,
        }));
      };
      const stageErrors: Partial<Record<SourceResultView, string>> = {};
      try {
        setLastMutation(null);
        setSourceResultView('memory');
        setSourceMemoryMutation(null);
        setSourceNotebookMutation(null);
        setSourceCoverMutation(null);
        setSourceStageErrors({});
        setSourceRunPhase('正在读取本地教师笔记本…');
        await persistLatestResult({ phase: '正在读取本地教师笔记本…' });
        const source = await backendJson<QueueSourceResponse>(
          `/api/platform-tests/memory-local-source?caseId=${encodeURIComponent(selectedSourceCase.id)}`,
          { cache: 'no-store' },
        );
        const sourceFile = new File([source.content], source.filename, { type: 'text/markdown' });
        const sourceFormData = (outputMode: 'notebook_content' | 'cover_prompt') => {
          const formData = new FormData();
          formData.append('file', sourceFile);
          formData.append('sourceTitle', source.filename);
          formData.append('sourceKind', 'markdown');
          formData.append('language', 'zh-CN');
          formData.append('usageProfile', 'university_course');
          formData.append('outputMode', outputMode);
          if (outputMode === 'cover_prompt') {
            formData.append('coverTitle', selectedSourceCase.title);
            formData.append('coverCourseLabel', `CSC148 · ${selectedSourceCase.chapter}`);
            formData.append('coverFocus', selectedSourceCase.topics.join('、'));
          }
          return formData;
        };
        const modelHeaders: Record<string, string> =
          providerId === 'openai' && modelId ? { 'x-model': `openai:${modelId}` } : {};
        const recordStageError = (stage: SourceResultView, caught: unknown) => {
          const message = caught instanceof Error ? caught.message : String(caught);
          stageErrors[stage] = message;
          setSourceStageErrors({ ...stageErrors });
          return message;
        };

        setSourceRunPhase('正在写入或合并课程记忆…');
        try {
          const memoryResponse = await runLocalMemoryTestAction({
            action: 'record_source_upload_memory_case',
            userId: prepared.user.id,
            testCaseId: selectedSourceCase.id,
          });
          setSnapshot(memoryResponse.snapshot);
          setLastMutation(memoryResponse);
          setSourceMemoryMutation(memoryResponse);
          await persistLatestResult({
            memoryMutation: memoryResponse,
            phase: '记忆更新已完成；正在生成学习笔记本…',
          });
        } catch (caught) {
          recordStageError('memory', caught);
          await persistLatestResult({
            stageErrors: { ...stageErrors },
            phase: '记忆更新失败；继续生成学习笔记本…',
          });
        }

        setSourceRunPhase('正在使用第一阶段结构化生成器创建课程学习笔记…');
        try {
          const notebookResponse = await backendJson<SourceMarkdownNotebookResponse>(
            '/api/courses/memory-local-preview/source-ingest',
            {
              method: 'POST',
              headers: modelHeaders,
              body: sourceFormData('notebook_content'),
            },
          );
          const notebookOutput: Extract<PlatformFlowOutput, { kind: 'notebook' }> = {
            kind: 'notebook',
            title: notebookResponse.preview.title || notebookResponse.preview.source.title,
            routing: notebookResponse.preview.routing,
            studyGuide: notebookResponse.preview.studyGuide,
            sections: notebookResponse.preview.sections,
            answerContract: notebookResponse.preview.answerContract,
          };
          const notebookMutation = await runLocalMemoryTestAction({
            action: 'save_source_upload_notebook',
            userId: prepared.user.id,
            testCaseId: selectedSourceCase.id,
            generatedNotebook: notebookOutput,
          });
          setSnapshot(notebookMutation.snapshot);
          setSourceNotebookMutation(notebookMutation);
          await persistLatestResult({
            notebookMutation,
            phase: '学习笔记本已完成；正在生成封面图…',
          });
        } catch (caught) {
          recordStageError('notebook', caught);
          await persistLatestResult({
            stageErrors: { ...stageErrors },
            phase: '学习笔记本生成失败；继续生成封面图…',
          });
        }

        setSourceRunPhase('正在使用第一阶段封面提示生成器分析资料…');
        try {
          const coverPromptResponse = await backendJson<SourceCoverPromptResponse>(
            '/api/courses/memory-local-preview/source-ingest',
            {
              method: 'POST',
              headers: modelHeaders,
              body: sourceFormData('cover_prompt'),
            },
          );
          const coverPreview = coverPromptResponse.preview;
          const imageConfig = imageProvidersConfig[SOURCE_COVER_IMAGE_PROVIDER_ID];
          setSourceRunPhase('正在调用第一阶段正式图片生成链路…');
          const imageResponse = await backendJson<ImageGenerationResponse>('/api/generate/image', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-image-provider': SOURCE_COVER_IMAGE_PROVIDER_ID,
              'x-image-model': SOURCE_COVER_IMAGE_MODEL_ID,
              'x-generation-test-no-charge': 'true',
              ...(imageConfig?.apiKey ? { 'x-api-key': imageConfig.apiKey } : {}),
              ...(imageConfig?.baseUrl ? { 'x-base-url': imageConfig.baseUrl } : {}),
            },
            body: JSON.stringify({
              prompt: coverPreview.prompt,
              negativePrompt:
                '乱码、伪汉字、无意义文字、无关公式、写实照片、广告海报、黑色背景、logo、水印、稀疏封面、巨大留白、UI界面',
              width: 1024,
              height: 1448,
              style: 'detailed A4 portrait Chinese study cheat sheet',
              quality: 'medium',
            }),
          });
          const imageUrl = imageResultUrl(imageResponse.result);
          if (!imageUrl) throw new Error('图片生成成功，但没有返回可保存的封面图。');
          const coverOutput: Extract<PlatformFlowOutput, { kind: 'image' }> = {
            kind: 'image',
            title: coverPreview.classification.topic || selectedSourceCase.title,
            summary: `${coverPreview.summary} 图片已通过第一阶段正式图片接口生成。`,
            imagePrompt: coverPreview.prompt,
            imageUrl,
            width: imageResponse.result.width || 1024,
            height: imageResponse.result.height || 1448,
            sections: coverPreview.sections.map((section) => section.title),
          };
          const coverMutation = await runLocalMemoryTestAction({
            action: 'save_source_upload_cover',
            userId: prepared.user.id,
            testCaseId: selectedSourceCase.id,
            generatedCover: coverOutput,
          });
          setSnapshot(coverMutation.snapshot);
          setSourceCoverMutation(coverMutation);
          await persistLatestResult({
            coverMutation,
            phase: '封面图已完成；正在保存最新测试结果…',
          });
        } catch (caught) {
          recordStageError('cover', caught);
          await persistLatestResult({
            stageErrors: { ...stageErrors },
            phase: '封面图生成失败；正在保存最新测试结果…',
          });
        }

        const completedCount = 3 - Object.keys(stageErrors).length;
        if (Object.keys(stageErrors).length) {
          const failureMessage = Object.entries(stageErrors)
            .map(([stage, message]) => `${stage}: ${message}`)
            .join('；');
          const phase = `${completedCount}/3 项已完成；最新结果与失败项均已保留。`;
          setSourceRunPhase(phase);
          await persistLatestResult({
            status: 'partial',
            phase,
            completedAt: Date.now(),
            runError: failureMessage,
            stageErrors: { ...stageErrors },
          });
          throw new Error(failureMessage);
        }
        const completedPhase = '3/3 项均已完成；这是该测试保留的最新结果。';
        setSourceRunPhase(completedPhase);
        await persistLatestResult({
          status: 'completed',
          phase: completedPhase,
          completedAt: Date.now(),
          runError: null,
          stageErrors: {},
        });
      } catch (caught) {
        if (latestResult.status === 'running') {
          const message = caught instanceof Error ? caught.message : String(caught);
          const phase = `${completedSourceStageCount(latestResult)}/3 项已完成；最新结果已保留。`;
          setSourceRunPhase(phase);
          await persistLatestResult({
            status: 'partial',
            phase,
            completedAt: Date.now(),
            runError: message,
            stageErrors: { ...stageErrors },
          });
        }
        throw caught;
      } finally {
        await disposeLocalMemoryTestScenarioRun(prepared.user.id);
      }
    });
  }

  async function reloadCohort() {
    await reloadScenario();
  }

  function renderCohortSelector() {
    return (
      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader className="px-4 pb-2 pt-4">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">选择测试用户</CardTitle>
            <Badge variant="outline">4 个水平</Badge>
          </div>
          <p className="text-xs leading-5 text-slate-500">
            {activeScenario.id === COHORT_SCENARIO_ID
              ? '选择后只查看该用户的只读基线。'
              : '每次运行都会从所选人物基线创建一次性副本。'}
          </p>
        </CardHeader>
        <CardContent className="space-y-1.5 px-3 pb-3">
          {LOCAL_MEMORY_TEST_USER_FIXTURES.map((fixture) => {
            const userSnapshot = cohortSnapshots.find((item) => item.user.id === fixture.userId);
            const profile = userSnapshot ? learnerProfileFromSnapshot(userSnapshot) : null;
            const usage = userSnapshot ? usageSummaryFromSnapshot(userSnapshot) : null;
            const selected = selectedFixtureUserId === fixture.userId;
            return (
              <label
                key={fixture.userId}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition ${
                  selected
                    ? 'border-slate-950 bg-slate-950 text-white'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="memory-cohort-user"
                  checked={selected}
                  disabled={!userSnapshot || busy !== null}
                  onChange={() => userSnapshot && selectCohortUser(userSnapshot)}
                  className="mt-0.5 size-4"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{fixture.name}</span>
                    <span
                      className={`font-mono text-xs ${selected ? 'text-slate-300' : 'text-slate-400'}`}
                    >
                      {profile?.masteryPercent ?? '--'}%
                    </span>
                  </span>
                  <span
                    className={`mt-1 block text-xs ${selected ? 'text-slate-300' : 'text-slate-500'}`}
                  >
                    {usage?.usageLabel || fixture.usageProfile.usageLabel} ·{' '}
                    {profile?.levelLabel || fixture.learnerProfile.levelLabel}
                  </span>
                  <span
                    className={`mt-1 block font-mono text-[10px] ${selected ? 'text-slate-400' : 'text-slate-400'}`}
                  >
                    {userSnapshot?.counts.problems ?? fixture.usageProfile.problemCount} 题 /{' '}
                    {userSnapshot?.counts.attempts ?? fixture.usageProfile.attemptCount} 作答 /{' '}
                    {userSnapshot?.counts.conversations ?? fixture.usageProfile.conversationCount}{' '}
                    对话
                  </span>
                </span>
              </label>
            );
          })}
          <Button
            variant="outline"
            size="sm"
            className="mt-2 w-full rounded-xl"
            onClick={reloadCohort}
            disabled={busy !== null}
          >
            {busy === 'prepare_run' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            {activeScenario.id === COHORT_SCENARIO_ID
              ? '重新读取四个人物基线'
              : '从人物基线重置本测试'}
          </Button>
        </CardContent>
      </Card>
    );
  }

  function renderCohortComparison() {
    const userSnapshot = cohortSnapshots.find((item) => item.user.id === selectedFixtureUserId);
    const profile = userSnapshot ? learnerProfileFromSnapshot(userSnapshot) : null;
    const preference = userSnapshot
      ? exactFactValue(userSnapshot, 'preference', 'explanation_style')
      : null;
    const habit = userSnapshot ? exactFactValue(userSnapshot, 'habit', 'study_session') : null;
    const usage = userSnapshot ? usageSummaryFromSnapshot(userSnapshot) : null;
    const memories = userSnapshot?.studyMemories || [];
    const privateLongTermCount = memories.filter(
      (memory) => memory.scope === 'private' && memory.kind !== 'working_state',
    ).length;
    const publicMemoryCount = memories.filter((memory) => memory.scope === 'public').length;
    const archivedMemoryCount = memories.filter((memory) => memory.status === 'archived').length;
    const recentMemories = [...memories].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 12);
    const accuracy = userSnapshot?.counts.attempts
      ? Math.round(((usage?.passedAttempts || 0) / userSnapshot.counts.attempts) * 100)
      : 0;

    return (
      <section className="space-y-4">
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-950">
              {userSnapshot?.user.name || selectedFixture.name}的只读人物基线
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              第一条测试只负责加载和查看人物，不会改变其他测试选择，也不会修改人物记忆。
            </p>
          </div>
          <Badge variant="outline" className="w-fit">
            {usage?.usageLabel || selectedFixture.usageProfile.usageLabel} ·{' '}
            {profile?.levelLabel || selectedFixture.learnerProfile.levelLabel}
          </Badge>
        </div>

        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-xl">
                    {userSnapshot?.user.name || selectedFixture.name}
                  </CardTitle>
                  <Badge className="bg-slate-950 hover:bg-slate-950">
                    {profile?.levelLabel || selectedFixture.learnerProfile.levelLabel}
                  </Badge>
                  <Badge variant="outline">
                    {usage?.usageLabel || selectedFixture.usageProfile.usageLabel}
                  </Badge>
                </div>
                <div className="mt-2 font-mono text-[11px] text-slate-400">
                  {selectedFixture.userId}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-3xl font-semibold text-slate-950">
                  {profile?.masteryPercent ?? '--'}%
                </div>
                <div className="text-[10px] text-slate-400">模拟掌握度</div>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500"
                style={{ width: `${profile?.masteryPercent ?? 0}%` }}
              />
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              {profile?.summary || '正在读取本地用户信息。'}
            </p>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-emerald-50 p-4">
                <div className="text-xs font-semibold text-emerald-700">已掌握</div>
                <ul className="mt-2 space-y-1 text-sm leading-5 text-emerald-950">
                  {(profile?.mastered || []).map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl bg-rose-50 p-4">
                <div className="text-xs font-semibold text-rose-700">当前薄弱点</div>
                <ul className="mt-2 space-y-1 text-sm leading-5 text-rose-950">
                  {(profile?.weaknesses || []).map((item) => (
                    <li key={item}>· {item}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="rounded-xl bg-sky-50 p-4 text-sm leading-6 text-sky-950">
              <span className="font-semibold text-sky-700">下一教学动作：</span>
              {profile?.nextTeachingMove || '等待本地学习状态。'}
            </div>

            <div>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-950">平台使用历史</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    以下数字来自这个用户实际生成的本地题目、作答、对话、资料和事实记录。
                  </p>
                </div>
                <span className="text-xs text-slate-400">
                  最近活跃 {formatLocalDate(usage?.lastActiveAt)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                <CountCard label="注册天数" value={usage?.accountAgeDays || 0} />
                <CountCard label="活跃天数" value={usage?.activeDays || 0} />
                <CountCard label="学习会话" value={usage?.studySessions || 0} />
                <CountCard label="题目" value={userSnapshot?.counts.problems || 0} />
                <CountCard label="逐次作答" value={userSnapshot?.counts.attempts || 0} />
                <CountCard label="通过率 %" value={accuracy} />
                <CountCard label="聊天" value={userSnapshot?.counts.conversations || 0} />
                <CountCard label="聊天消息" value={usage?.messageCount || 0} />
                <CountCard label="上传资料" value={userSnapshot?.counts.materials || 0} />
                <CountCard label="日历事项" value={userSnapshot?.counts.calendarEvents || 0} />
                <CountCard label="错题复习" value={usage?.reviewCount || 0} />
                <CountCard label="事实变更" value={userSnapshot?.counts.factEvents || 0} />
              </div>
            </div>

            {userSnapshot ? <SourceHistoryPreview snapshot={userSnapshot} /> : null}

            <div>
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-slate-950">从来源记录提炼出的分层记忆</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  一次作答不会机械生成一条长期记忆；系统保留原始业务记录，再把跨多次证据稳定出现的掌握、薄弱点和教学动作提炼出来。
                </p>
              </div>
              <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                <CountCard label="当前短期状态" value={userSnapshot?.workingMemory ? 1 : 0} />
                <CountCard label="私有长期记忆" value={privateLongTermCount} />
                <CountCard label="共有课程记忆" value={publicMemoryCount} />
                <CountCard label="精确当前事实" value={userSnapshot?.counts.activeFacts || 0} />
                <CountCard
                  label="原始来源记录"
                  value={
                    (userSnapshot?.counts.problems || 0) +
                    (userSnapshot?.counts.attempts || 0) +
                    (userSnapshot?.counts.conversations || 0) +
                    (userSnapshot?.counts.materials || 0)
                  }
                />
                <CountCard label="已归档记忆" value={archivedMemoryCount} />
              </div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-700">最近更新的 12 条记忆</h4>
                <span className="text-xs text-slate-400">共 {memories.length} 条</span>
              </div>
              <StudyMemoryList memories={recentMemories} />
              {memories.length > recentMemories.length ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-500">
                    展开全部 {memories.length} 条记忆
                  </summary>
                  <div className="mt-3">
                    <StudyMemoryList
                      memories={[...memories].sort((a, b) => b.updatedAt - a.updatedAt)}
                    />
                  </div>
                </details>
              ) : null}
            </div>
            <details>
              <summary className="cursor-pointer text-xs font-semibold text-slate-500">
                查看全部精确事实、讲解偏好与学习习惯 JSON
              </summary>
              <div className="mt-2">
                <JsonBlock
                  value={{ facts: userSnapshot?.facts || [], preference, habit }}
                  maxHeight="max-h-80"
                />
              </div>
            </details>
          </CardContent>
        </Card>
      </section>
    );
  }

  function renderManualCriteria() {
    return (
      <Card className="rounded-2xl border-emerald-200 bg-emerald-50/40 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">本条测试的人工通过标准</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {activeScenario.passCriteria.map((label) => {
            const key = `${activeScenario.id}:${label}`;
            return (
              <label
                key={label}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm leading-6"
              >
                <input
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={Boolean(manualChecks[key])}
                  onChange={(event) => toggleManualCheck(label, event.target.checked)}
                />
                <span>{label}</span>
              </label>
            );
          })}
          <p className="text-xs leading-5 text-emerald-700">
            勾选状态只记录人工验收，不会替代本地存储结果或机器 evidenceId 校验。
          </p>
        </CardContent>
      </Card>
    );
  }

  function renderUserSidebar() {
    const activeProfile = snapshot ? learnerProfileFromSnapshot(snapshot) : null;
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 font-semibold text-slate-950">
          <UserRound className="size-4" /> 本次测试临时用户
        </div>
        {snapshot ? (
          <div className="mt-3 space-y-3">
            <div>
              <div className="text-base font-semibold">{selectedFixture.name}</div>
              <div className="mt-1 break-all font-mono text-[11px] text-slate-500">
                基线：{selectedFixture.userId}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeProfile ? (
                  <Badge className="bg-slate-950 text-[10px] hover:bg-slate-950">
                    {activeProfile.levelLabel} · {activeProfile.masteryPercent}%
                  </Badge>
                ) : null}
                <Badge variant="outline" className="text-[10px] text-amber-700">
                  一次性副本 · 不回写基线
                </Badge>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <div className="font-mono text-[10px] text-slate-400">
                临时运行：{snapshot.user.id}
              </div>
              <div className="font-semibold text-slate-900">
                {snapshot.course.courseCode} · {snapshot.course.name}
              </div>
              <div className="mt-1">笔记本：{snapshot.notebook.name}</div>
              <div className="mt-1 break-all font-mono text-[10px]">{snapshot.course.id}</div>
              <div className="break-all font-mono text-[10px]">{snapshot.notebook.id}</div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-violet-50 px-2 py-2">
                <div className="font-mono font-semibold text-violet-800">
                  {snapshot.counts.studyMemories}
                </div>
                <div className="text-[10px] text-violet-600">记忆</div>
              </div>
              <div className="rounded-lg bg-sky-50 px-2 py-2">
                <div className="font-mono font-semibold text-sky-800">
                  {snapshot.counts.activeFacts}
                </div>
                <div className="text-[10px] text-sky-600">事实</div>
              </div>
              <div className="rounded-lg bg-emerald-50 px-2 py-2">
                <div className="font-mono font-semibold text-emerald-800">
                  {snapshot.counts.factEvents}
                </div>
                <div className="text-[10px] text-emerald-600">事件</div>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={reloadScenario}
              disabled={busy !== null}
            >
              <RefreshCw className="size-3.5" /> 从人物基线重新开始
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> 正在从人物基线准备临时副本
          </div>
        )}
      </div>
    );
  }

  function renderWriteTest() {
    if (activeScenario.id === 'memory-problem-writeback') {
      return (
        <ProblemWritebackPanel
          selectedProblemCase={selectedProblemCase}
          selectedFixture={selectedFixture}
          snapshot={snapshot}
          lastMutation={lastMutation}
          latestResult={activityLatestResults[selectedProblemCase.id] || null}
          busy={busy}
          onRun={() =>
            mutate('record_problem_attempts', {
              testCaseId: selectedProblemCase.id,
              modelString: providerId === 'openai' && modelId ? `openai:${modelId}` : undefined,
            })
          }
        />
      );
    }
    if (activeScenario.id === 'memory-source-upload-writeback') {
      return (
        <SourceUploadPanel
          selectedSourceCase={selectedSourceCase}
          selectedFixture={selectedFixture}
          snapshot={snapshot}
          sourceMemoryMutation={sourceMemoryMutation}
          sourceNotebookMutation={sourceNotebookMutation}
          sourceCoverMutation={sourceCoverMutation}
          sourceResultView={sourceResultView}
          setSourceResultView={setSourceResultView}
          sourceStageErrors={sourceStageErrors}
          selectedSourceLatestResult={selectedSourceLatestResult}
          sourceRunPhase={sourceRunPhase}
          busy={busy}
          onRun={runSourceUploadCase}
        />
      );
    }
    if (activeScenario.id === 'memory-question-writeback') {
      return (
        <QuestionWritebackPanel
          selectedQuestionCase={selectedQuestionCase}
          selectedFixture={selectedFixture}
          lastMutation={lastMutation}
          latestResult={activityLatestResults[selectedQuestionCase.id] || null}
          busy={busy}
          activeScenario={activeScenario}
          manualChecks={manualChecks}
          toggleCaseManualCheck={toggleCaseManualCheck}
          onRun={runQuestionWritebackCase}
        />
      );
    }
    return null;
  }

  function renderStructuredFacts() {
    if (!snapshot) return null;
    return (
      <div className="space-y-5">
        <section className="grid gap-5 xl:grid-cols-2">
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">个人资料、语言、讲解与学习习惯</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6 text-slate-600">
                一次写入姓名、专业、语言、讲解顺序与 35 分钟学习习惯，随后可逐条查看和修改。
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => mutate('seed_preferences')}
                disabled={busy !== null}
              >
                <UserRoundPlus className="size-4" /> 写入模拟用户资料与偏好
              </Button>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="size-4" /> 日历作为特殊记忆
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="calendar-start">复习开始时间</Label>
                <Input
                  id="calendar-start"
                  type="datetime-local"
                  value={calendarStartsAt}
                  onChange={(event) => setCalendarStartsAt(event.target.value)}
                />
              </div>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() =>
                  mutate('upsert_calendar_roundtrip', {
                    eventId: 'recursion-review',
                    startsAt: new Date(calendarStartsAt).toISOString(),
                    durationMinutes: 35,
                  })
                }
              >
                <CalendarDays className="size-4" />
                创建并修改同一日历记忆
              </Button>
              <p className="text-xs leading-5 text-slate-500">
                一次临时运行中先创建再修改同一 event key；重跑仍从人物基线开始。
              </p>
            </CardContent>
          </Card>
        </section>

        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PencilLine className="size-4" /> 单条事实新增或覆盖
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 lg:grid-cols-[180px_220px_1fr_auto] lg:items-end">
            <div className="space-y-2">
              <Label>namespace</Label>
              <Input
                value={factNamespace}
                onChange={(event) => setFactNamespace(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>key</Label>
              <Input value={factKey} onChange={(event) => setFactKey(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>JSON value</Label>
              <Input value={factValue} onChange={(event) => setFactValue(event.target.value)} />
            </div>
            <Button
              disabled={busy !== null}
              onClick={() => {
                try {
                  void mutate('upsert_fact', {
                    namespace: factNamespace,
                    key: factKey,
                    valueJson: JSON.parse(factValue),
                    contentType: factNamespace === 'profile' ? 'profile' : 'preference',
                  });
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : 'JSON 无效');
                }
              }}
            >
              写入 / 覆盖
            </Button>
          </CardContent>
        </Card>

        <section className="grid gap-5 xl:grid-cols-2">
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">当前结构化事实</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {snapshot.facts.length ? (
                snapshot.facts.map((fact) => (
                  <article key={fact.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-mono text-sm font-semibold">
                          {fact.namespace}:{fact.key}
                        </div>
                        <div className="mt-1 break-all text-xs text-slate-500">{fact.id}</div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="删除事实"
                        onClick={() =>
                          mutate('delete_memory', (prepared) => ({
                            layer: 'structured_fact',
                            memoryId:
                              prepared.facts.find(
                                (item) =>
                                  item.namespace === fact.namespace && item.key === fact.key,
                              )?.id || '',
                          }))
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    <div className="mt-3">
                      <JsonBlock value={fact.valueJson} maxHeight="max-h-40" />
                    </div>
                  </article>
                ))
              ) : (
                <p className="text-sm text-slate-500">尚无结构化事实。</p>
              )}
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">事实事件账本</CardTitle>
            </CardHeader>
            <CardContent>
              <JsonBlock value={snapshot.factEvents} maxHeight="max-h-[520px]" />
            </CardContent>
          </Card>
        </section>
        <MutationEvidence mutation={lastMutation} />
      </div>
    );
  }

  function renderQueryTest() {
    return (
      <Card className="rounded-2xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers3 className="size-4" /> 分层记忆查询
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input value={query} onChange={(event) => setQuery(event.target.value)} />
            <Button onClick={runQuery} disabled={busy !== null}>
              {busy === 'query' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Search className="size-4" />
              )}
              运行查询
            </Button>
          </div>
          <p className="text-xs leading-5 text-slate-500">
            每次从当前人物基线准备查询证据；不会读取其他测试的结果，也不会访问服务端向量库或数据库。
          </p>
          {queryResult ? <JsonBlock value={queryResult} maxHeight="max-h-[620px]" /> : null}
        </CardContent>
      </Card>
    );
  }

  function renderDeleteTest() {
    if (!snapshot) return null;
    return (
      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">本次临时副本中的可删除来源</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.sources.problems.map((source) => (
              <div key={source.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                <div className="font-medium">题目 · {source.title}</div>
                <div className="mt-1 break-all text-xs text-slate-500">
                  {source.attemptCount} 次作答 · {source.id}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() =>
                    mutate('delete_source', (prepared) => ({
                      sourceType: 'problem',
                      sourceId:
                        prepared.sources.problems.find((item) => item.title === source.title)?.id ||
                        prepared.sources.problems[0]?.id ||
                        '',
                    }))
                  }
                >
                  <Trash2 className="size-4" /> 删除题目并清理记忆
                </Button>
              </div>
            ))}
            {snapshot.sources.conversations.map((source) => (
              <div key={source.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                <div className="font-medium">对话 · {source.title || '无标题'}</div>
                <div className="mt-1 break-all text-xs text-slate-500">
                  {source.messageCount} 条消息 · {source.id}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() =>
                    mutate('delete_source', (prepared) => ({
                      sourceType: 'conversation',
                      sourceId:
                        prepared.sources.conversations.find((item) => item.title === source.title)
                          ?.id ||
                        prepared.sources.conversations[0]?.id ||
                        '',
                    }))
                  }
                >
                  <Trash2 className="size-4" /> 删除聊天并清理记忆
                </Button>
              </div>
            ))}
            {snapshot.sources.materials.map((source) => (
              <div key={source.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                <div className="font-medium">资料 · {source.name}</div>
                <div className="mt-1 break-all text-xs text-slate-500">IndexedDB · {source.id}</div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() =>
                    mutate('delete_source', (prepared) => ({
                      sourceType: 'uploaded_material',
                      sourceId:
                        prepared.sources.materials.find((item) => item.name === source.name)?.id ||
                        prepared.sources.materials[0]?.id ||
                        '',
                    }))
                  }
                >
                  <Trash2 className="size-4" /> 删除资料并清理记忆
                </Button>
              </div>
            ))}
            {!snapshot.sources.problems.length &&
            !snapshot.sources.conversations.length &&
            !snapshot.sources.materials.length ? (
              <p className="text-sm leading-6 text-slate-500">
                临时删除测试数据尚未准备好，请点击“从人物基线重置本测试”。
              </p>
            ) : null}
          </CardContent>
        </Card>
        <div className="space-y-5">
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">删除后仍存在的记忆</CardTitle>
            </CardHeader>
            <CardContent>
              <StudyMemoryList
                memories={snapshot.studyMemories}
                onDelete={(memoryId) => {
                  const displayed = snapshot.studyMemories.find((item) => item.id === memoryId);
                  void mutate('delete_memory', (prepared) => ({
                    layer: 'study_memory',
                    memoryId:
                      prepared.studyMemories.find(
                        (item) =>
                          item.title === displayed?.title &&
                          item.kind === displayed?.kind &&
                          item.scope === displayed?.scope,
                      )?.id || '',
                  }));
                }}
              />
            </CardContent>
          </Card>
          <MutationEvidence mutation={lastMutation} />
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
            删除结果只存在于本次页面快照；临时副本已经销毁，不会影响人物基线或其他测试。
          </p>
        </div>
      </div>
    );
  }

  function renderAiTest() {
    if (!activeAiTask) return null;
    return (
      <Card className="rounded-2xl border-violet-200 bg-violet-50/40 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BrainCircuit className="size-4 text-violet-600" /> {AI_TASK_LABELS[activeAiTask]}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-3 rounded-xl border border-violet-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm leading-6 text-slate-600">
              模型只接收下方展示的浏览器本地证据；生成接口不读取或写入数据库，只校验返回的
              evidenceId。
            </p>
            <Button onClick={() => generate(activeAiTask)} disabled={busy !== null}>
              {busy === `generate:${activeAiTask}` ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              运行本条 AI 测试
            </Button>
          </div>

          {latestAi ? (
            <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-semibold">实际送入模型的证据</h3>
                  <Badge variant={latestAi.passedMachineCheck ? 'secondary' : 'destructive'}>
                    {latestAi.passedMachineCheck ? 'evidenceId 全部有效' : '存在未知 evidenceId'}
                  </Badge>
                </div>
                {latestAi.context.evidence.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-violet-200 bg-white p-3 text-sm"
                  >
                    <div className="break-all font-mono text-xs text-violet-700">{item.id}</div>
                    <div className="mt-1 font-semibold">{item.title}</div>
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">
                      {item.content}
                    </p>
                  </article>
                ))}
              </div>
              <div className="space-y-3">
                <div>
                  <div className="text-xs font-medium text-violet-700">
                    {latestAi.task} · {latestAi.model}
                  </div>
                  <h3 className="mt-1 text-xl font-semibold">{latestAi.output.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{latestAi.output.summary}</p>
                </div>
                {latestAi.output.items.map((item) => (
                  <article
                    key={`${latestAi.task}-${item.title}`}
                    className="rounded-xl border border-violet-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-semibold">{item.title}</h4>
                      {item.difficulty ? <Badge variant="outline">{item.difficulty}</Badge> : null}
                      {item.minutes ? <Badge variant="outline">{item.minutes} 分钟</Badge> : null}
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {item.content}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {item.evidenceIds.map((id) => (
                        <Badge key={id} variant="secondary" className="font-mono text-[10px]">
                          {id}
                        </Badge>
                      ))}
                    </div>
                  </article>
                ))}
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-slate-600">
                    查看适配说明、缺口与机器校验
                  </summary>
                  <div className="mt-2">
                    <JsonBlock
                      value={{
                        adaptations: latestAi.output.adaptations,
                        uncertainty: latestAi.output.uncertainty,
                        evidenceChecks: latestAi.evidenceChecks,
                        usage: latestAi.usage,
                      }}
                    />
                  </div>
                </details>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              尚未运行本条 AI 测试。本条会自行从人物基线准备所需证据，不依赖其他测试。
            </p>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f8fb] text-slate-950">
      <div className="mx-auto max-w-[1580px] px-4 py-6 sm:px-6">
        <header className="mb-5 rounded-3xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-7">
          <Button asChild variant="ghost" className="-ml-3 rounded-lg text-slate-600">
            <Link href="/test#phase-two-memory-title">
              <ArrowLeft className="size-4" /> 返回第二阶段测试列表
            </Link>
          </Button>
          <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-4xl">
              <div className="flex flex-wrap gap-2">
                <Badge className="rounded-md bg-violet-600 hover:bg-violet-600">第二阶段</Badge>
                <Badge variant="outline" className="font-mono">
                  测试 {activeTestNumber} / {MEMORY_SYSTEM_TEST_SCENARIOS.length}
                </Badge>
                <Badge variant="outline">{GROUP_LABELS[activeScenario.phaseTwoGroup]}</Badge>
                <Badge variant="outline">只读人物 · 一次性测试副本</Badge>
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                {activeScenario.title}
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
                {activeScenario.summary}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              {previousScenario ? (
                <Button asChild variant="outline" className="rounded-xl">
                  <Link href={`/test/${previousScenario.id}`}>
                    <ChevronLeft className="size-4" /> 上一条
                  </Link>
                </Button>
              ) : null}
              {nextScenario ? (
                <Button asChild className="rounded-xl bg-slate-950 hover:bg-slate-800">
                  <Link href={`/test/${nextScenario.id}`}>
                    下一条 <ChevronRight className="size-4" />
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="space-y-4 lg:sticky lg:top-5">
            {activeScenario.id === COHORT_SCENARIO_ID ? (
              renderCohortSelector()
            ) : activeScenario.id === 'memory-problem-writeback' ? (
              <ProblemWritebackCaseSidebar
                selectedCaseId={selectedProblemCase.id}
                disabled={busy !== null}
                latestResults={activityLatestResults}
                onSelect={selectProblemWritebackCase}
              />
            ) : activeScenario.id === 'memory-question-writeback' ? (
              <QuestionWritebackCaseSidebar
                selectedCaseId={selectedQuestionCase.id}
                disabled={busy !== null}
                latestResults={activityLatestResults}
                onSelect={selectQuestionWritebackCase}
              />
            ) : activeScenario.id === 'memory-source-upload-writeback' ? (
              <SourceUploadCaseSidebar
                selectedCaseId={selectedSourceCase.id}
                disabled={busy !== null}
                latestResults={sourceLatestResults}
                onSelect={selectSourceUploadCase}
              />
            ) : (
              <>
                <CurrentTestSidebar scenario={activeScenario} />
                {renderCohortSelector()}
                {renderUserSidebar()}
              </>
            )}
          </aside>

          <div className="min-w-0 space-y-5">
            {activeScenario.id !== COHORT_SCENARIO_ID &&
            activeScenario.id !== 'memory-problem-writeback' &&
            activeScenario.id !== 'memory-question-writeback' &&
            activeScenario.id !== 'memory-source-upload-writeback' ? (
              <section className="rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-slate-950 hover:bg-slate-950">测试内容</Badge>
                    <Badge variant="outline">{activeScenario.steps.length} 个小测试</Badge>
                  </div>
                  <span className="text-xs text-slate-400">左侧目录仅属于当前测试</span>
                </div>
                <div className="mt-4 grid gap-3 xl:grid-cols-3">
                  <div className="rounded-xl bg-slate-50 p-4">
                    <div className="text-xs font-semibold text-slate-500">测试前置</div>
                    <ul className="mt-2 space-y-1.5 text-sm leading-5 text-slate-700">
                      {activeScenario.setup.map((item) => (
                        <li key={item}>· {item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl bg-sky-50 p-4">
                    <div className="text-xs font-semibold text-sky-700">本条输入</div>
                    <ul className="mt-2 space-y-1.5 text-sm leading-5 text-sky-950">
                      {activeScenario.inputs.map((item) => (
                        <li key={item}>· {item}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl bg-emerald-50 p-4">
                    <div className="text-xs font-semibold text-emerald-700">预期输出</div>
                    <ul className="mt-2 space-y-1.5 text-sm leading-5 text-emerald-950">
                      {activeScenario.outputs.map((item) => (
                        <li key={item}>· {item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            ) : null}

            {error ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
                {error}
              </div>
            ) : null}

            {activeScenario.id !== COHORT_SCENARIO_ID &&
            activeScenario.id !== 'memory-problem-writeback' &&
            activeScenario.id !== 'memory-question-writeback' &&
            activeScenario.id !== 'memory-source-upload-writeback' ? (
              <TestSteps steps={activeScenario.steps} />
            ) : null}

            {activeScenario.id === COHORT_SCENARIO_ID ? (
              <>
                {renderCohortComparison()}
                {renderManualCriteria()}
              </>
            ) : !snapshot ? (
              <Card className="rounded-2xl border-amber-200 bg-amber-50 shadow-sm">
                <CardContent className="flex items-start gap-3 py-5 text-sm leading-6 text-amber-900">
                  <HardDrive className="mt-1 size-4 shrink-0" />
                  <p>
                    请先在左侧创建或加载本地模拟用户。用户建立后，本条测试的本地操作区和结果证据才会显示。
                  </p>
                </CardContent>
              </Card>
            ) : (
              <>
                {activeScenario.id !== 'memory-problem-writeback' &&
                activeScenario.id !== 'memory-question-writeback' &&
                activeScenario.id !== 'memory-source-upload-writeback' ? (
                  <SnapshotCounts snapshot={snapshot} />
                ) : null}

                {renderWriteTest()}
                {activeScenario.id === 'memory-structured-facts-calendar'
                  ? renderStructuredFacts()
                  : null}
                {activeScenario.id === 'memory-layered-query' ? renderQueryTest() : null}
                {activeScenario.id === 'memory-source-cascade-delete' ? renderDeleteTest() : null}
                {activeScenario.phaseTwoGroup === 'ai' ? renderAiTest() : null}

                {activeScenario.id !== 'memory-problem-writeback' &&
                activeScenario.id !== 'memory-question-writeback' &&
                activeScenario.id !== 'memory-source-upload-writeback'
                  ? renderManualCriteria()
                  : null}
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
