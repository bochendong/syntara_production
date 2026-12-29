import { wordExampleLines } from '../word-code-example';
import './word-answer-code.css';

type Props = { code: string; language?: string };

/** Shared lexer and colors for the editor's examples, table values and saved answers. */
export function WordCodeLines({ code, language }: Props) {
  const lines = wordExampleLines(code.split(/\r?\n/), language);
  return (
    <code>
      {lines.map((line, i) => (
        <span key={i}>
          {line.map((run, n) => (
            <span
              key={n}
              style={{ color: '#' + run.color, fontStyle: run.italic ? 'italic' : undefined }}
            >
              {run.text}
            </span>
          ))}
          {i < lines.length - 1 && '\n'}
        </span>
      ))}
    </code>
  );
}

export function WordAnswerCode(props: Props) {
  return (
    <pre className="word-answer-code">
      <WordCodeLines {...props} />
    </pre>
  );
}
