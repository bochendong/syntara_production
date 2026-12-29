import type { LocalProblem } from '../../domain/models';
import { difficultyLabel, problemTypeLabel } from '../../data/local-problem-grading';
import { NativeTableAnswer } from './native-table-answer';
import { ProblemChoices, ProblemStatement } from './problem-presentation';
import { ProblemImageAssets, ProblemRichText } from './problem-rich-text';
import { ReadonlyCodeTemplate } from '../../../../../lib/problem-bank/readonly-code-template';
import { highlightCode } from '../../../../../lib/code';
import type {
  NotebookProblemPublicCode,
  NotebookProblemPublicTable,
} from '../../../../../lib/problem-bank/schema';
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
      <ProblemStatement content={content} />
      {content.type === 'code' ? (
        <ReadonlyCodeTemplate
          content={content as unknown as NotebookProblemPublicCode}
          highlight={highlightCode}
        />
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

export function ChatProblemPeek({
  title,
  problem,
}: {
  title: string;
  problem: LocalProblem | null;
}) {
  const content = (problem?.publicContent ?? {}) as ContentRecord;
  const parts = records(content.parts);
  return (
    <div className="chat-problem-peek-body">
      <header>
        <small>
          {problem
            ? [problemTypeLabel(problem.type), difficultyLabel(problem.difficulty)].join(' · ')
            : '原题'}
        </small>
        <h1>{title}</h1>
      </header>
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
