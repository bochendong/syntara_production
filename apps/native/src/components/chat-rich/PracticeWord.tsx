import { WordPending } from '../WordOpening';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { SuperDocInstance } from '@superdoc/react';
import { practiceDocument, type WordQuestion } from './word-question';
import { DocumentEditor } from '../WordEditor';
import type { PracticeDraft } from './use-practice-draft';

export default function PracticeWord({
  active,
  draft,
  prompt,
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
    async function load(width: number) {
      const { source, promptParagraphs } = await practiceDocument(
        initial.draft,
        initial.prompt,
        width,
      );
      if (live)
        setDocument({
          promptParagraphs,
          file: new File([source], initial.name, {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }),
        });
    }
    // Wait for a hidden tab to become measurable, then freeze this sheet's
    // geometry. Resizing the pane or opening a keyboard must never reload it.
    function open(width: number) {
      void load(width).catch(() => {
        if (!live) return;
        setFailed(true);
        reportFailure();
      });
    }
    const width = surface.clientWidth;
    let observer: ResizeObserver | undefined;
    if (width) open(width);
    else {
      observer = new ResizeObserver(([entry], self) => {
        if (!live || !entry.contentRect.width) return;
        self.disconnect();
        open(entry.contentRect.width);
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
      answer={{ changed, save, draw, tools, promptParagraphs: document.promptParagraphs }}
    />
  );
}
