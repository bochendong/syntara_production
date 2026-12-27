import { wordExampleLines } from '../word-code-example';
import './word-answer-code.css';

/** Read-only Word code, shared by saved submissions and reference solutions. */
export function WordAnswerCode({ code, language }: { code: string; language?: string }) {
  const lines = wordExampleLines(code.split(/\r?\n/), language);
  return (
    <pre className="word-answer-code">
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
    </pre>
  );
}
