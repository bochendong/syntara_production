import type { LocalProblem } from '../../domain/models';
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
  const starterCode = content.type === 'code' ? content.template || content.starterCode : null;
  return (
    <>
      <ProblemStatement content={content} />
      {typeof starterCode === 'string' && starterCode.trim() ? (
        <pre aria-label="题目给定代码">
          <code>{starterCode}</code>
        </pre>
      ) : null}
      {content.type === 'table' ? (
        <NativeTableAnswer
          content={content as unknown as NotebookProblemPublicTable}
          values={{}}
          onChange={noop}
          disabled
          locale="zh-CN"
        />
      ) : null}
      {options.length ? <ProblemChoices problem={{ ...problem, publicContent: content }} /> : null}
    </>
  );
}

export function ChatProblemPeek({ problem }: { problem: LocalProblem | null }) {
  const content = (problem?.publicContent ?? {}) as ContentRecord;
  const parts = records(content.parts);
  return (
    <div className="chat-problem-peek-body">
      {!problem ? (
        <p className="chat-problem-peek-empty">这道题不在本机题库里，打不开原题。</p>
      ) : content.type === 'multipart' ? (
        <>
          <ProblemRichText content={String(content.stem ?? '')} />
          {parts.map((part) => (
            <section key={String(part.label)} className="chat-problem-peek-part">
              <h4>({String(part.label)})</h4>
              <ReadonlyContent problem={problem} content={(part.content ?? {}) as ContentRecord} />
            </section>
          ))}
          <ProblemImageAssets content={content as unknown as NotebookProblemPublicContent} />
        </>
      ) : (
        <ReadonlyContent problem={problem} content={content} />
      )}
    </div>
  );
}
