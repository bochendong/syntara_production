import { WordPending } from '../WordOpening';
import { useEffect, useState } from 'react';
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
}: {
  active: boolean;
  draft: PracticeDraft;
  prompt: WordQuestion;
  tools: HTMLDivElement | null;
  name: string;
  changed: (instance: SuperDocInstance) => void;
  save: () => void;
  draw: () => void;
}) {
  // SuperDoc recreates the editor whenever the input file changes. Keep its
  // initial source stable across autosaves so selection and undo survive.
  const [initial] = useState({ draft, prompt });
  const [document, setDocument] = useState<{ file: File; promptParagraphs: number }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    async function load() {
      const { source, promptParagraphs } = await practiceDocument(initial.draft, initial.prompt);
      if (live)
        setDocument({
          promptParagraphs,
          file: new File([source], name, {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          }),
        });
    }
    void load().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [initial, name]);
  if (failed) return <p role="alert">无法打开本题的 Word 草稿，请重新打开练习。</p>;
  if (!document) return <WordPending />;
  return (
    <DocumentEditor
      name={name}
      file={document.file}
      active={active}
      answer={{ changed, save, draw, tools, promptParagraphs: document.promptParagraphs }}
    />
  );
}
