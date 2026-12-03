'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { CodeProblemStatement } from '@/components/problem-bank/code-problem-statement';
import { renderProblemContentStem } from '@/components/problem-bank/course-problem-bank-helpers';
import { ProblemImageAssets, ProblemRichText } from '@/components/problem-bank/problem-rich-text';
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
  const starterCode = content.type === 'code' ? content.template || content.starterCode : null;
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
      {starterCode?.trim() ? (
        <pre
          aria-label="题目给定代码"
          className="min-w-0 max-w-full overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800"
        >
          <code>{starterCode}</code>
        </pre>
      ) : null}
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

export function ChatProblemPeek({ courseId, problemId }: { courseId: string; problemId: string }) {
  const [state, setState] = useState<{
    key: string;
    problem?: NotebookProblemClientRecord;
    error?: boolean;
  } | null>(null);
  const key = `${courseId}:${problemId}`;
  const current = state?.key === key ? state : null;

  useEffect(() => {
    let cancelled = false;
    loadProblem(courseId, problemId).then(
      (problem) => !cancelled && setState({ key, problem }),
      () => !cancelled && setState({ key, error: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [courseId, key, problemId]);

  return (
    <div className="mt-1 max-h-[45vh] min-w-0 max-w-full overflow-auto rounded-lg bg-white p-3 text-left text-sm leading-6 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      {current?.problem ? (
        <ReadonlyStatement content={current.problem.publicContent} />
      ) : current?.error ? (
        <p className="text-xs text-slate-500">原题读取失败，稍后再点开试试。</p>
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <Loader2 className="size-3.5 animate-spin" />
          正在读取原题…
        </p>
      )}
    </div>
  );
}
