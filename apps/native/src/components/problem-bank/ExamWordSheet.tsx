import { lazy, useState, type ReactNode } from 'react';
import { wordFilename } from '../../lib/course-files';
import { WordSurface } from '../WordOpening';
import type { WordQuestion } from '../chat-rich/word-question';
import type { useExamWord } from './use-exam-word';
import './exam-word-sheet.css';

const PracticeWord = lazy(() => import('../chat-rich/PracticeWord'));

export function ExamWordSheet({
  session: { root, error, changed, flush, documents },
  draftKey,
  prompt,
  text,
  tools,
  footer,
  previous,
  draw,
  fallback,
  busy,
}: {
  session: ReturnType<typeof useExamWord>;
  draftKey: string;
  prompt: WordQuestion;
  text: string;
  tools: ReactNode;
  footer: ReactNode;
  previous: ReactNode;
  draw: () => void;
  fallback: () => void;
  busy: boolean;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const saved = documents.get(draftKey);
  const name = wordFilename(
    [prompt.course, prompt.title, String(prompt.number), prompt.part?.label]
      .filter(Boolean)
      .join(' · '),
  );
  return (
    <div className="exam-word-sheet" ref={root}>
      <div className="exam-word-bar">
        <div className="exam-word-tools word-ribbon" ref={setHost} />
        <div className="exam-word-actions">{tools}</div>
      </div>
      {previous}
      {error && (
        <p className="exam-word-warning" role="alert">
          {error}
        </p>
      )}
      <div className="exam-word-page" inert={busy}>
        <WordSurface name={name}>
          <PracticeWord
            active
            draft={saved?.text === text ? saved : { text }}
            name={name}
            prompt={prompt}
            changed={changed}
            save={() => void flush()}
            draw={draw}
            tools={host}
            onFailure={fallback}
          />
        </WordSurface>
      </div>
      {footer && <div className="exam-word-footer">{footer}</div>}
    </div>
  );
}
