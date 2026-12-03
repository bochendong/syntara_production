import { ChevronDown } from 'lucide-react';
import type { LocalProblem } from '../../domain/models';
import { marbleImages } from '../../lib/learning-action-marbles';
import { cn } from '../../lib/cn';
import { NativeTableAnswer } from './native-table-answer';
import { ProblemChoices, ProblemStatement } from './problem-presentation';
import { ProblemImageAssets, ProblemRichText } from './problem-rich-text';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import type { NotebookProblemPublicContent } from './types';
import './chat-problem-peek.css';

type ContentRecord = Record<string, unknown>;
const records = (value: unknown): ContentRecord[] =>
  Array.isArray(value)
    ? value.filter((item): item is ContentRecord => Boolean(item) && typeof item === 'object')
    : [];
const noop = () => undefined;

/** 一份题面（整题或大题里的一问）：题干、选项、表格、代码要求、图。 */
function ReadonlyContent({ problem, content }: { problem: LocalProblem; content: ContentRecord }) {
  const options = records(content.options);
  return (
    <>
      {content.type === 'table' ? (
        <>
          <ProblemRichText content={String(content.stem ?? '')} />
          <NativeTableAnswer
            content={content as unknown as NotebookProblemPublicTable}
            values={{}}
            onChange={noop}
            disabled
            locale="zh-CN"
          />
        </>
      ) : (
        <ProblemStatement content={content} />
      )}
      {options.length ? <ProblemChoices problem={{ ...problem, publicContent: content }} /> : null}
    </>
  );
}

/**
 * 聊天顶上的「原题」条：学生问完以后不用翻回题库找题，点开就是原题。
 * 用户消息上的题目小卡点一下也会展开这里。手机不显示（手机不提供题库）。
 */
export function ChatProblemPeek({
  problem,
  title,
  open,
  onOpenChange,
}: {
  problem: LocalProblem | null;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const content = (problem?.publicContent ?? {}) as ContentRecord;
  const parts = records(content.parts);
  return (
    <div className={cn('chat-problem-peek', open && 'is-open')}>
      <button
        type="button"
        className="chat-problem-peek-bar"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <img src={marbleImages.purple} alt="" />
        <small>原题</small>
        <strong>{title}</strong>
        <ChevronDown size={16} strokeWidth={2} aria-hidden />
      </button>
      {open ? (
        <div className="chat-problem-peek-body">
          {!problem ? (
            <p className="chat-problem-peek-empty">这道题不在本机题库里，打不开原题。</p>
          ) : content.type === 'multipart' ? (
            <>
              <ProblemRichText content={String(content.stem ?? '')} />
              {parts.map((part) => (
                <section key={String(part.label)} className="chat-problem-peek-part">
                  <h4>({String(part.label)})</h4>
                  <ReadonlyContent
                    problem={problem}
                    content={(part.content ?? {}) as ContentRecord}
                  />
                </section>
              ))}
              <ProblemImageAssets content={content as unknown as NotebookProblemPublicContent} />
            </>
          ) : (
            <ReadonlyContent problem={problem} content={content} />
          )}
        </div>
      ) : null}
    </div>
  );
}
