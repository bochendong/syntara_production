import Link from 'next/link';
import { ChevronRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  type LocalProblemWritebackCase,
  LOCAL_PROBLEM_WRITEBACK_CASES,
} from '@/features/qa/test-center/memory/local-memory-test-store';
import {
  type Csc148SourceUploadCase,
  CSC148_SOURCE_UPLOAD_CASES,
} from '@/features/qa/test-center/memory/csc148-source-upload-cases';
import {
  type LocalQuestionWritebackCase,
  CSC148_QUESTION_WRITEBACK_CASES,
} from '@/features/qa/test-center/memory/csc148-question-writeback-cases';
import type { LocalMemoryActivityLatestResult } from '@/features/qa/test-center/memory/local-memory-activity-result-store';
import type { LocalSourceUploadLatestResult } from '@/features/qa/test-center/memory/local-memory-source-test-result-store';
import {
  type MemorySystemGroup,
  type MemorySystemTestScenario,
  MEMORY_SYSTEM_TEST_SCENARIOS,
} from '@/features/qa/test-center/registry';
import { formatLatestResultTime, completedSourceStageCount } from './memory-lifecycle-evidence';

export const GROUP_LABELS: Record<MemorySystemGroup, string> = {
  setup: '测试准备',
  write: '记忆写入',
  manage: '查询、修改与删除',
  ai: 'AI 使用记忆',
};

export function CurrentTestSidebar({ scenario }: { scenario: MemorySystemTestScenario }) {
  const testNumber = String(scenario.order - 7).padStart(2, '0');

  return (
    <nav
      aria-label={`${scenario.shortTitle}的小测试`}
      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
    >
      <div className="border-b border-slate-100 px-2 pb-3 pt-1">
        <div className="flex items-center justify-between gap-2">
          <Badge className="bg-slate-950 font-mono hover:bg-slate-950">测试 {testNumber}</Badge>
          <span className="text-[11px] font-semibold text-slate-400">
            {scenario.steps.length} 条小测试
          </span>
        </div>
        <div className="mt-3 text-sm font-semibold leading-5 text-slate-950">
          {scenario.shortTitle}
        </div>
        <div className="mt-1 text-xs text-slate-500">{GROUP_LABELS[scenario.phaseTwoGroup]}</div>
      </div>

      <ol className="mt-3 space-y-2">
        {scenario.steps.map((step, index) => (
          <li key={step.title}>
            <a
              href={`#memory-subtest-${index + 1}`}
              className="group flex gap-3 rounded-xl border border-transparent px-3 py-3 transition hover:border-slate-200 hover:bg-slate-50"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-semibold text-slate-600 group-hover:bg-slate-950 group-hover:text-white">
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-5 text-slate-800">
                  {step.title}
                </span>
                <span className="mt-1 block text-[11px] leading-4 text-slate-500">
                  {step.action}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ol>

      <Button asChild variant="outline" className="mt-3 w-full justify-between rounded-xl">
        <Link href="/test#phase-two-memory-title">
          查看全部 {MEMORY_SYSTEM_TEST_SCENARIOS.length} 条测试
          <ChevronRight className="size-4" />
        </Link>
      </Button>
    </nav>
  );
}

export function ProblemWritebackCaseSidebar({
  selectedCaseId,
  disabled,
  latestResults,
  onSelect,
}: {
  selectedCaseId: string;
  disabled: boolean;
  latestResults: Record<string, LocalMemoryActivityLatestResult>;
  onSelect: (testCase: LocalProblemWritebackCase) => void;
}) {
  return (
    <nav
      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
      aria-label="做题记忆写回测试"
    >
      <div className="px-2 pb-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <Badge className="bg-slate-950 hover:bg-slate-950">测试 07</Badge>
          <span className="text-[11px] font-semibold text-slate-400">
            {LOCAL_PROBLEM_WRITEBACK_CASES.length} 个独立测试
          </span>
        </div>
        <div className="mt-3 text-sm font-semibold text-slate-950">选择一个做题场景</div>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          每项都从对应人物的只读基线单独开始，互不继承测试结果。
        </p>
      </div>

      <div className="mt-1 max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto pr-1">
        {LOCAL_PROBLEM_WRITEBACK_CASES.map((testCase, index) => {
          const selected = selectedCaseId === testCase.id;
          const latestResult = latestResults[testCase.id];
          return (
            <button
              key={testCase.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(testCase)}
              className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                selected
                  ? 'border-slate-950 bg-slate-950 text-white'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              } disabled:cursor-wait disabled:opacity-60`}
            >
              <span className="flex items-start gap-3">
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold ${
                    selected ? 'bg-white text-slate-950' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-5">{testCase.title}</span>
                  <span
                    className={`mt-1 block text-[11px] leading-4 ${selected ? 'text-slate-300' : 'text-slate-500'}`}
                  >
                    {testCase.relationLabel}
                  </span>
                  <span
                    className={`mt-1 block text-[10px] leading-4 ${selected ? 'text-slate-400' : latestResult ? 'text-emerald-600' : 'text-slate-400'}`}
                  >
                    {latestResult
                      ? `最新结果 ${formatLatestResultTime(latestResult.updatedAt)}`
                      : '未运行'}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Button asChild variant="outline" className="mt-3 w-full justify-between rounded-xl">
        <Link href="/test#phase-two-memory-title">
          查看全部 {MEMORY_SYSTEM_TEST_SCENARIOS.length} 条测试
          <ChevronRight className="size-4" />
        </Link>
      </Button>
    </nav>
  );
}

export function QuestionWritebackCaseSidebar({
  selectedCaseId,
  disabled,
  latestResults,
  onSelect,
}: {
  selectedCaseId: string;
  disabled: boolean;
  latestResults: Record<string, LocalMemoryActivityLatestResult>;
  onSelect: (testCase: LocalQuestionWritebackCase) => void;
}) {
  return (
    <nav
      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
      aria-label="提问记忆写回测试"
    >
      <div className="px-2 pb-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <Badge className="bg-slate-950 hover:bg-slate-950">测试 08</Badge>
          <span className="text-[11px] font-semibold text-slate-400">
            {CSC148_QUESTION_WRITEBACK_CASES.length} 个独立测试
          </span>
        </div>
        <div className="mt-3 text-sm font-semibold text-slate-950">选择一条学生提问</div>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          覆盖口语短问、题目/代码/traceback 粘贴、上下文不足与课程外问题。
        </p>
      </div>

      <div className="mt-1 max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto pr-1">
        {CSC148_QUESTION_WRITEBACK_CASES.map((testCase, index) => {
          const selected = selectedCaseId === testCase.id;
          const latestResult = latestResults[testCase.id];
          return (
            <button
              key={testCase.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(testCase)}
              className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                selected
                  ? 'border-slate-950 bg-slate-950 text-white'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              } disabled:cursor-wait disabled:opacity-60`}
            >
              <span className="flex items-start gap-3">
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold ${
                    selected ? 'bg-white text-slate-950' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-5">{testCase.title}</span>
                  <span
                    className={`mt-1 block text-[11px] leading-4 ${selected ? 'text-slate-300' : 'text-slate-500'}`}
                  >
                    {testCase.relationLabel}
                  </span>
                  <span
                    className={`mt-1 block text-[10px] leading-4 ${selected ? 'text-slate-400' : latestResult ? 'text-emerald-600' : 'text-slate-400'}`}
                  >
                    {latestResult
                      ? `最新结果 ${formatLatestResultTime(latestResult.updatedAt)}`
                      : '未运行'}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Button asChild variant="outline" className="mt-3 w-full justify-between rounded-xl">
        <Link href="/test#phase-two-memory-title">
          查看全部 {MEMORY_SYSTEM_TEST_SCENARIOS.length} 条测试
          <ChevronRight className="size-4" />
        </Link>
      </Button>
    </nav>
  );
}

export function SourceUploadCaseSidebar({
  selectedCaseId,
  disabled,
  latestResults,
  onSelect,
}: {
  selectedCaseId: string;
  disabled: boolean;
  latestResults: Record<string, LocalSourceUploadLatestResult>;
  onSelect: (testCase: Csc148SourceUploadCase) => void;
}) {
  return (
    <nav
      className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
      aria-label="上传教师笔记本记忆写回测试"
    >
      <div className="px-2 pb-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <Badge className="bg-slate-950 hover:bg-slate-950">测试 02</Badge>
          <span className="text-[11px] font-semibold text-slate-400">
            {CSC148_SOURCE_UPLOAD_CASES.length} 份 queue 文件
          </span>
        </div>
        <div className="mt-3 text-sm font-semibold text-slate-950">选择一份教师笔记本</div>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          每份文件独立测试记忆去重、笔记本生成和封面图生成。
        </p>
      </div>

      <div className="mt-1 max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto pr-1">
        {CSC148_SOURCE_UPLOAD_CASES.map((testCase, index) => {
          const selected = selectedCaseId === testCase.id;
          const latestResult = latestResults[testCase.id];
          const completedCount = latestResult ? completedSourceStageCount(latestResult) : 0;
          return (
            <button
              key={testCase.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(testCase)}
              className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                selected
                  ? 'border-slate-950 bg-slate-950 text-white'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              } disabled:cursor-wait disabled:opacity-60`}
            >
              <span className="flex items-start gap-3">
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold ${
                    selected ? 'bg-white text-slate-950' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold leading-5">{testCase.title}</span>
                  <span
                    className={`mt-1 block truncate font-mono text-[10px] leading-4 ${selected ? 'text-slate-300' : 'text-slate-500'}`}
                  >
                    {testCase.filename}
                  </span>
                  <span
                    className={`mt-1 block text-[11px] leading-4 ${selected ? 'text-slate-300' : 'text-slate-500'}`}
                  >
                    {testCase.baselineHasContract ? '已有相似契约 · 应合并' : '新课程契约 · 应新增'}
                  </span>
                  {latestResult ? (
                    <span
                      className={`mt-1.5 flex items-center gap-1 text-[11px] font-semibold leading-4 ${
                        latestResult.status === 'completed'
                          ? selected
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                          : selected
                            ? 'text-amber-300'
                            : 'text-amber-700'
                      }`}
                    >
                      {latestResult.status === 'completed' ? (
                        <CheckCircle2 className="size-3.5 shrink-0" />
                      ) : (
                        <RefreshCw className="size-3.5 shrink-0" />
                      )}
                      最新结果 {completedCount}/3 · {formatLatestResultTime(latestResult.updatedAt)}
                    </span>
                  ) : null}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Button asChild variant="outline" className="mt-3 w-full justify-between rounded-xl">
        <Link href="/test#phase-two-memory-title">
          查看全部 {MEMORY_SYSTEM_TEST_SCENARIOS.length} 条测试
          <ChevronRight className="size-4" />
        </Link>
      </Button>
    </nav>
  );
}
