import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  ChevronDown,
  Lightbulb,
  ListChecks,
  MessageCircle,
} from 'lucide-react';

import {
  problemPublicContent,
  problemStem,
  problemTypeLabel,
  type LocalProblemAnswer,
} from '../../data/local-problem-grading';
import type { LocalProblem, LocalProblemAttempt } from '../../domain/models';
import { cn } from '../../lib/cn';
import {
  PROBLEM_COACH_CHIPS,
  type ProblemCoachMove,
} from '../../../../../lib/problem-bank/problem-coach';
import { draftChangeNote, numberCodeLines } from '../../../../../lib/chat/explain-method';
import './problem-agent-coach.css';

const chipIcons = {
  hint: Lightbulb,
  next: ArrowRight,
  check: ListChecks,
  solution: BookOpenText,
} satisfies Record<Exclude<ProblemCoachMove, 'ask'>, typeof Lightbulb>;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);
const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function formatAnswer(answer: LocalProblemAnswer | null): string {
  if (!answer) return '';
  switch (answer.kind) {
    case 'choice':
      return answer.selectedOptionIds.length ? `选择：${answer.selectedOptionIds.join('、')}` : '';
    case 'text':
      return [
        answer.text.trim() ? clip(answer.text.trim(), 1600) : '',
        answer.images?.length ? `（另有 ${answer.images.length} 张照片，内容未附上）` : '',
        answer.handwriting ? '（有手写作答，内容未附上）' : '',
      ]
        .filter(Boolean)
        .join('\n');
    case 'code':
      // 只去掉末尾空白：去掉开头的空行或缩进会让行号和学生编辑器里的对不上。
      return answer.code.trim()
        ? `代码（行首是行号，和学生编辑器里的行号一致）：\n${numberCodeLines(clip(answer.code.trimEnd(), 3000))}`
        : '';
    case 'table':
      return Object.entries(answer.cells)
        .filter(([, value]) => value.trim())
        .map(([cell, value]) => `${cell}: ${value}`)
        .join('\n');
    case 'blanks':
      return Object.entries(answer.blanks)
        .filter(([, value]) => value.trim())
        .map(([blank, value]) => `空 ${blank}: ${value}`)
        .join('\n');
    case 'parts':
      return Object.entries(answer.parts)
        .map(([label, part]) => {
          const bits = [
            part.selectedOptionIds?.length ? `选 ${part.selectedOptionIds.join('、')}` : '',
            part.text?.trim() ? clip(part.text.trim(), 800) : '',
            part.blanks
              ? Object.entries(part.blanks)
                  .filter(([, value]) => value.trim())
                  .map(([id, value]) => `空 ${id}: ${value}`)
                  .join('；')
              : '',
            'code' in part && typeof part.code === 'string' && part.code.trim()
              ? `代码（行首是行号）：\n${numberCodeLines(clip(part.code.trimEnd(), 1500))}`
              : '',
            part.cells
              ? Object.entries(part.cells)
                  .filter(([, value]) => value.trim())
                  .map(([cell, value]) => `${cell}: ${value}`)
                  .join('；')
              : '',
          ].filter(Boolean);
          return bits.length ? `(${label}) ${bits.join('\n')}` : '';
        })
        .filter(Boolean)
        .join('\n');
    default:
      return '';
  }
}

function formatAttempt(attempt: LocalProblemAttempt | undefined): string {
  if (!attempt) return '';
  const result = attempt.result ?? {};
  if (typeof result.event === 'string') return '';
  const lines = [
    `最近一次提交：${attempt.status}${typeof attempt.score === 'number' ? `，得分 ${attempt.score}` : ''}`,
  ];
  const summary = result.publicSummary as { passed?: number; total?: number } | undefined;
  if (summary && typeof summary.total === 'number')
    lines.push(`公开测试通过 ${summary.passed ?? 0}/${summary.total}`);
  if (str(result.feedback)) lines.push(`反馈：${clip(str(result.feedback), 900)}`);
  if (str(result.error)) lines.push(`错误：${clip(str(result.error), 900)}`);
  return lines.join('\n');
}

type ContentRecord = Record<string, unknown>;
const records = (value: unknown): ContentRecord[] =>
  Array.isArray(value)
    ? value.filter((item): item is ContentRecord => Boolean(item) && typeof item === 'object')
    : [];

/**
 * 一份题面里除了题干之外学生看得到的东西：选项、填空、表格每行给的代码、起始代码。
 * 以前只发题干，Agent 看不到表格题每一行的代码、小问的选项，只能请学生再贴一遍。
 */
export function problemContentDetails(content: ContentRecord, budget = 3000): string {
  const lines: string[] = [];
  const options = records(content.options)
    .map((option) => {
      const id = str(option.id);
      const label = str(option.label) || str(option.text);
      return id && label ? `${id}. ${clip(label, 400)}` : '';
    })
    .filter(Boolean);
  if (options.length) {
    lines.push(
      `选项${content.selectionMode === 'multiple' ? '（多选）' : ''}：\n${options.join('\n')}`,
    );
  }
  const blanks = records(content.blanks)
    .map((blank) => str(blank.id))
    .filter(Boolean);
  if (blanks.length) lines.push(`要填的空：${blanks.join('、')}`);
  if (str(content.setupCode))
    lines.push(`表格上方给的代码：\n${clip(str(content.setupCode), 1500)}`);
  const columns = records(content.columns);
  const rows = records(content.rows);
  if (columns.length && rows.length) {
    const header = columns
      .map(
        (column) =>
          `${str(column.id)}${str(column.header) ? `「${str(column.header)}」` : ''}${column.role === 'answer' ? '（学生填）' : ''}`,
      )
      .join(' | ');
    const given = columns.filter((column) => column.role !== 'answer');
    const body = rows.map((row) => {
      const cells = (row.cells && typeof row.cells === 'object' ? row.cells : {}) as Record<
        string,
        unknown
      >;
      const shown = given
        .map((column) => {
          const value = str(cells[str(column.id)]);
          return value ? `${str(column.id)}: ${clip(value, 600)}` : '';
        })
        .filter(Boolean)
        .join('；');
      return `- 行 ${str(row.id)}：${shown || '（无给定内容）'}`;
    });
    lines.push(`表格列：${header}\n表格各行：\n${body.join('\n')}`);
  }
  if (str(content.functionSignature)) lines.push(`函数签名：${str(content.functionSignature)}`);
  if (str(content.starterCode)) lines.push(`起始代码：\n${clip(str(content.starterCode), 2000)}`);
  return clip(lines.join('\n'), budget);
}

/** 用来比较两次提问之间改动的作答原文（代码不带行号）。 */
export function rawAnswerText(answer: LocalProblemAnswer | null): string {
  if (answer?.kind === 'code') return answer.code;
  return formatAnswer(answer);
}

/** 每道题上次问 Agent 时发出去的作答；只在这次打开 App 期间记着。 */
const sentAnswers = new Map<string, string>();

/** 发送「问 Agent」那一刻调用：带上和上次相比的改动，并记下这次的作答。 */
export function problemCoachTextForSend(input: Parameters<typeof problemCoachText>[0]): string {
  const key = input.problem.id;
  const text = problemCoachText({ ...input, previousAnswer: sentAnswers.get(key) });
  sentAnswers.set(key, rawAnswerText(input.answer));
  return text;
}

export function problemCoachText(input: {
  problem: LocalProblem;
  answer: LocalProblemAnswer | null;
  latestAttempt?: LocalProblemAttempt;
  runOutput?: string;
  /** 上次问 Agent 时发出去的作答（rawAnswerText），用来列出这次改了哪些行。 */
  previousAnswer?: string;
}): string {
  const { problem } = input;
  const content = problemPublicContent(problem);
  const parts = records(content.parts)
    .map((part) => {
      const partContent = (
        part.content && typeof part.content === 'object' ? part.content : {}
      ) as ContentRecord;
      const stem =
        str(partContent.stem) || str(partContent.stemTemplate) || str(partContent.prompt);
      const details = problemContentDetails(partContent, 1500);
      return [`(${str(part.label)}) ${clip(stem, 1200)}`, details].filter(Boolean).join('\n');
    })
    .join('\n\n');
  const answer = formatAnswer(input.answer);
  const currentRaw = rawAnswerText(input.answer);
  const changeNote =
    input.previousAnswer === undefined
      ? ''
      : input.previousAnswer === currentRaw
        ? '【自上次问 Agent 后的改动】作答没有改动。'
        : draftChangeNote(input.previousAnswer, currentRaw);
  const sections = [
    `标题：${problem.title}`,
    `题型：${problemTypeLabel(problem.type)}`,
    `题面：${clip(problemStem(problem), 4000)}`,
    problemContentDetails(content),
    parts ? `小问：\n${parts}` : '',
    answer ? `【学生当前作答】\n${answer}` : '学生还没有作答。',
    changeNote,
    formatAttempt(input.latestAttempt),
    input.runOutput?.trim() ? `【最近一次运行输出】\n${clip(input.runOutput.trim(), 1200)}` : '',
  ];
  return clip(sections.filter(Boolean).join('\n\n'), 11_800);
}

function AgentBubble() {
  const gradient = useId();
  return (
    <svg className="pac-bubble" viewBox="0 0 24 24" aria-hidden="true" stroke="none">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#279bf5" />
          <stop offset=".55" stopColor="#2661dc" />
          <stop offset="1" stopColor="#5145c9" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradient})`}
        d="M11.5 3C5.4 3 1 6.6 1 11.8c0 2.7 1.3 5 3.5 6.6l-.9 3.2c-.15.55.4.95.89.73l4.5-2.05c.8.15 1.65.22 2.51.22 6 0 10.5-3.6 10.5-8.7S17.5 3 11.5 3Z"
      />
      <g fill="white">
        <circle cx="6.7" cy="12" r="1.45" />
        <circle cx="11.5" cy="12" r="1.45" />
        <circle cx="16.3" cy="12" r="1.45" />
      </g>
    </svg>
  );
}

/**
 * 做题顶栏的「问 Agent」：点开是一排快捷提问。选一个就把这道题交给课程主聊天
 * （做题页收成右下角的弹珠），「在聊天里问」只挂上题目卡片、聚焦输入框。
 */
export function ProblemAgentAskMenu({
  disabled,
  onAsk,
}: {
  disabled?: boolean;
  onAsk: (move: ProblemCoachMove) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirmSolution, setConfirmSolution] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    setConfirmSolution(false);
  };

  useEffect(() => {
    if (!open) return;
    const dismiss = () => {
      setOpen(false);
      setConfirmSolution(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) dismiss();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // 只关菜单，不让做题弹窗跟着关。
      event.stopPropagation();
      dismiss();
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  useEffect(() => {
    if (!confirmSolution) return;
    const timer = window.setTimeout(() => setConfirmSolution(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmSolution]);

  const ask = (move: ProblemCoachMove) => {
    if (move === 'solution' && !confirmSolution) {
      setConfirmSolution(true);
      return;
    }
    close();
    onAsk(move);
  };

  return (
    <div className="pac-ask" ref={rootRef}>
      <button
        type="button"
        className="pac-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="向 Agent 询问这道题"
        title="向 Agent 询问这道题"
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <AgentBubble />
        <span>问 Agent</span>
        <ChevronDown className="pac-chevron" aria-hidden="true" />
      </button>
      {open ? (
        <div className="pac-menu" role="menu" aria-label="问 Agent">
          {PROBLEM_COACH_CHIPS.map((chip) => {
            const Icon = chipIcons[chip.move];
            const confirming = chip.move === 'solution' && confirmSolution;
            return (
              <button
                key={chip.move}
                type="button"
                role="menuitem"
                className={cn('pac-chip', confirming && 'is-confirming')}
                onClick={() => ask(chip.move)}
              >
                <Icon aria-hidden="true" />
                {confirming ? '再点一下' : chip.zh}
              </button>
            );
          })}
          <button
            type="button"
            role="menuitem"
            className="pac-chip pac-chip-free"
            onClick={() => ask('ask')}
          >
            <MessageCircle aria-hidden="true" />
            在聊天里问
          </button>
        </div>
      ) : null}
    </div>
  );
}
