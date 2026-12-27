import { WordPending } from '../WordOpening';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { practiceDocument, type WordQuestion } from './word-question';
import { DocumentEditor } from '../WordEditor';
import type { PracticeDraft } from './use-practice-draft';

export default function PracticeWord({
  active,
  draft,
  prompt,
  response,
  solution,
  scratch,
  tools,
  name,
  changed,
  save,
  draw,
  onFailure,
}: {
  active: boolean;
  draft: Pick<PracticeDraft, 'word' | 'text'>;
  prompt: WordQuestion;
  response?: ReactNode;
  solution?: ReactNode;
  scratch?: ReactNode;
  tools: HTMLDivElement | null;
  name: string;
  changed: (instance: SuperDocInstance) => void;
  save: () => void;
  draw: () => void;
  onFailure?: () => void;
}) {
  // SuperDoc recreates the editor whenever the input file changes. Keep its
  // initial source stable across autosaves so selection and undo survive.
  const [initial] = useState({ draft, prompt, name });
  const pending = useRef<HTMLDivElement>(null);
  const [document, setDocument] = useState<{ file: File; promptParagraphs: number }>();
  const [failed, setFailed] = useState(false);
  const reportFailure = useEffectEvent(() => onFailure?.());
  useEffect(() => {
    const surface = pending.current?.parentElement;
    if (!surface) return;
    let live = true;
    async function load() {
      const { source, promptParagraphs } = await practiceDocument(initial.draft, initial.prompt);
      if (live)
        setDocument({
          promptParagraphs,
          file: new File([source], initial.name, {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }),
        });
    }
    // Defer hidden tabs until visible. Word fits the fixed A4 page to the viewport.
    function open() {
      void load().catch(() => {
        if (!live) return;
        setFailed(true);
        reportFailure();
      });
    }
    let observer: ResizeObserver | undefined;
    if (surface.clientWidth) open();
    else {
      observer = new ResizeObserver(([entry], self) => {
        if (!live || !entry.contentRect.width) return;
        self.disconnect();
        open();
      });
      observer.observe(surface);
    }
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [initial]);
  if (failed) return <p role="alert">无法打开本题的 Word 草稿，请重新打开练习。</p>;
  if (!document)
    return (
      <div ref={pending}>
        <WordPending />
      </div>
    );
  return (
    <DocumentEditor
      name={name}
      file={document.file}
      active={active}
      answer={{
        changed,
        response,
        solution,
        scratch,
        save,
        draw,
        tools,
        promptParagraphs: document.promptParagraphs,
        table: initial.prompt.table?.content,
        answerBox: initial.prompt.answerBox,
      }}
    />
  );
}
