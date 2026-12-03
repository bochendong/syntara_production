'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { LANDING_MARBLE_ART } from '@/components/home/landing/marble-art';
import { CodeProblemStatement } from '@/components/problem-bank/code-problem-statement';
import { renderProblemContentStem } from '@/components/problem-bank/course-problem-bank-helpers';
import {
  ProblemImageAssets,
  ProblemRichText,
  ProblemTitleText,
} from '@/components/problem-bank/problem-rich-text';
import { TableAnswerPanel } from '@/components/problem-bank/table-answer-panel';
import {
  formatPartLabel,
  partPromptText,
  type NotebookProblemPartPublicContent,
  type NotebookProblemPublicContent,
} from '@/lib/problem-bank';
import {
  getCourseProblem,
  type NotebookProblemClientRecord,
} from '@/lib/utils/notebook-problem-api';
import { cn } from '@/lib/utils';

type PeekContent = NotebookProblemPublicContent | NotebookProblemPartPublicContent;

/** 同一道题在一次打开页面里只读一次。 */
const problemCache = new Map<string, Promise<NotebookProblemClientRecord>>();

function loadProblem(courseId: string, problemId: string) {
  const key = `${courseId}:${problemId}`;
  let pending = problemCache.get(key);
  if (!pending) {
    pending = getCourseProblem(courseId, problemId);
    pending.catch(() => problemCache.delete(key));
    problemCache.set(key, pending);
  }
  return pending;
}

const noop = () => undefined;

/** 只读题面：题干、选项、表格、代码要求、图。大题逐问展开。 */
function ReadonlyStatement({ content }: { content: PeekContent }) {
  if (content.type === 'multipart') {
    return (
      <div className="grid gap-3">
        <ProblemRichText content={content.stem} />
        {content.parts.map((part) => (
          <section
            key={part.label}
            className="rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.04]"
          >
            <p className="mb-1 text-xs font-semibold text-violet-600 dark:text-violet-300">
              {formatPartLabel(part.label)}
            </p>
            <ReadonlyStatement content={part.content} />
          </section>
        ))}
        <ProblemImageAssets content={content} className="sm:grid-cols-1 [&_img]:max-h-[280px]" />
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      {content.type === 'code' ? (
        <CodeProblemStatement content={content} locale="zh-CN" />
      ) : content.type === 'table' ? (
        <TableAnswerPanel content={content} values={{}} onChange={noop} disabled locale="zh-CN" />
      ) : (
        <ProblemRichText
          content={
            content.type === 'fill_blank'
              ? renderProblemContentStem(content)
              : partPromptText(content as NotebookProblemPartPublicContent)
          }
        />
      )}
      {content.type === 'choice' ? (
        <ol className="grid gap-1.5">
          {content.options.map((option) => (
            <li
              key={option.id}
              className="flex items-start gap-1.5 rounded-lg border border-slate-200/80 bg-white/70 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.04]"
            >
              <span className="mt-0.5 shrink-0 font-medium">{option.id}.</span>
              <ProblemRichText content={option.label} className="min-w-0 flex-1" />
            </li>
          ))}
        </ol>
      ) : null}
      <ProblemImageAssets content={content} className="sm:grid-cols-1 [&_img]:max-h-[280px]" />
    </div>
  );
}

/**
 * 聊天顶上的「原题」条：学生问完以后不用翻回去找题，点开就是原题。
 * 题目卡片（输入框上、用户消息上）点一下也会展开这里。
 */
export function ChatProblemPeek({
  courseId,
  problemId,
  title,
  open,
  onOpenChange,
  className,
}: {
  courseId: string;
  problemId: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}) {
  const [state, setState] = useState<{
    key: string;
    problem?: NotebookProblemClientRecord;
    error?: boolean;
  } | null>(null);
  const key = `${courseId}:${problemId}`;
  const current = state?.key === key ? state : null;

  useEffect(() => {
    if (!open || current?.problem) return;
    let cancelled = false;
    loadProblem(courseId, problemId).then(
      (problem) => !cancelled && setState({ key, problem }),
      () => !cancelled && setState({ key, error: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [courseId, current?.problem, key, open, problemId]);

  return (
    <div
      className={cn(
        'shrink-0 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/85',
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className="mx-auto flex w-full max-w-3xl items-center gap-2 px-6 py-2 text-left"
      >
        <img src={LANDING_MARBLE_ART.purple.src} alt="" className="size-5 shrink-0 rounded-full" />
        <span className="shrink-0 text-[11px] font-semibold text-violet-600 dark:text-violet-300">
          原题
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-800 dark:text-slate-100">
          {title}
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-slate-400 transition', open && 'rotate-180')}
        />
      </button>
      {open ? (
        <div className="mx-auto max-h-[45vh] w-full max-w-3xl overflow-y-auto px-6 pb-4 text-sm leading-6 text-slate-800 dark:text-slate-100">
          {current?.problem ? (
            <>
              <h3 className="mb-2 text-sm font-semibold">
                <ProblemTitleText content={current.problem.title} />
              </h3>
              <ReadonlyStatement content={current.problem.publicContent} />
            </>
          ) : current?.error ? (
            <p className="text-xs text-slate-500">原题读取失败，稍后再点开试试。</p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Loader2 className="size-3.5 animate-spin" />
              正在读取原题…
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
