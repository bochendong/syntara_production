import type { ProblemWord } from '../../../../../lib/problem-bank/word-source';
import { ProblemWordLoader } from './word-file';
import { useContext, useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { WordPending } from '../WordOpening';
import { DocumentEditor } from '../WordEditor';
import { newWordFile } from '../word-editor/useWordDocument';
import { WordModeButton } from '../WordRibbonActions';
import { problemWordFile, openProblemWord, saveProblemWord } from './problem-word';
import { WordPortalHost } from '../word-editor/word-portal';
import '../course-preview.css';
import './bank-problem-editor.css';

type Draft = { content: Record<string, unknown>; grading: Record<string, unknown> };

export default function BankWordDocument({
  courseId,
  id,
  title,
  draft,
  dirty,
  saved,
  markDirty,
  close,
  returnMode,
  settings,
  save,
}: {
  courseId: string;
  id: string;
  title: string;
  draft: Draft;
  dirty: boolean;
  saved: boolean;
  markDirty: () => void;
  close: () => void;
  returnMode: '做题' | '预览';
  settings: () => void;
  save: (next: Draft & { wordFile: ProblemWord }) => Promise<void>;
}) {
  // Preserve Word selection and undo when settings change or a save finishes.
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const load = useContext(ProblemWordLoader);
  const [initial] = useState(draft);
  const [source, setSource] = useState<Awaited<ReturnType<typeof problemWordFile>>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const ref = initial.content.wordSource;
    const open =
      typeof ref === 'string'
        ? load(courseId, id, ref).then((saved) =>
            openProblemWord(saved, initial.content, initial.grading),
          )
        : newWordFile().then((template) =>
            problemWordFile(initial.content, initial.grading, template),
          );
    void open.then(
      (next) => {
        if (live) setSource(next);
      },
      (cause) => {
        if (live) setError(cause instanceof Error ? cause.message : '无法打开题目。');
      },
    );
    return () => {
      live = false;
    };
  }, [initial, load, courseId, id]);
  if (error)
    return (
      <div role="alert">
        {error}{' '}
        <button type="button" onClick={close}>
          返回
        </button>
      </div>
    );
  if (!source) return <WordPending />;
  return (
    <div ref={setRoot} style={{ display: 'contents' }}>
      <WordPortalHost.Provider value={root?.closest('dialog') ?? undefined}>
        <DocumentEditor
          active
          name={title}
          file={source.file}
          bank={{
            rows: source.rows,
            tableEnds: source.tableEnds,
            bindings: source.bindings,
            dirty,
            saved,
            changed: markDirty,
            path: ['题库', title].join(' › '),
            tools: (
              <div className="wr-commands">
                <button type="button" onClick={settings}>
                  <i>
                    <Settings2 className="wib-icon" />
                  </i>
                  题目设置
                </button>
              </div>
            ),
            modeSwitch: <WordModeButton mode={returnMode} onClick={close} />,
            save: async (file, rows) =>
              save(await saveProblemWord(source, file, rows, draft.content, draft.grading)),
          }}
        />
      </WordPortalHost.Provider>
    </div>
  );
}
