import { OriginalPartContext } from '../problem-bank/word-part';
import { useContext, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import type { ReaderTarget } from '../ReaderRibbon';
import { wordAnswerMedia } from '../problem-bank/WordAttempt';
import { tableDraftKey, useExamWord } from '../problem-bank/use-exam-word';
import type { WordAnswerTable } from '../chat-rich/word-table-answer';
import { writtenNotes } from '../problem-bank/written-grid';
import { observeWrittenFlow } from './written-flow';
import { followDraftRows, reviewRowMinima } from './answer-rows';
import { observeAnswerCode, answerCodeStyles } from './answer-code';
import './written-answer.css';

export type Written = Extract<LocalProblemAnswer, { kind: 'text' | 'table' }>;
export type WrittenHandle = { flush: () => Promise<Written | undefined> };

async function openWord(answer: Written, grid?: WordAnswerTable, rowMinima?: number[]) {
  const { DocumentEditor } = await import('../WordEditor');
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  let bytes: Uint8Array<ArrayBuffer>;
  if (answer.wordDocx && !grid) {
    bytes = Uint8Array.from(atob(answer.wordDocx), (c) => c.charCodeAt(0));
  } else {
    // The printed question and its page margins already belong to the reader.
    const { paragraphDocument, wordDocument } = await import('../../ai/workspace-word');
    const source =
      answer.wordDocx && new Blob([Uint8Array.from(atob(answer.wordDocx), (c) => c.charCodeAt(0))]);
    const sheet = source
      ? await wordDocument(source)
      : await paragraphDocument(
          grid ? (grid.cells[writtenNotes] ?? '') : answer.kind === 'text' ? answer.text : '',
        );
    const { doc, body, zip, element } = sheet;
    const section = element('sectPr');
    const pageHeight = 11040;
    const margin = 60;
    section.append(
      element('pgSz', { w: '8760', h: String(pageHeight) }),
      element('pgMar', {
        top: String(margin),
        bottom: String(margin),
        left: String(margin),
        right: String(margin),
        header: '0',
        footer: '0',
        gutter: '0',
      }),
    );
    if (!source) body.append(section);
    if (grid) {
      const { insertAnswerTable } = await import('../chat-rich/word-table-answer');
      await insertAnswerTable(
        sheet,
        { ...grid, embeddedHeight: pageHeight - 2 * margin, rowMinima },
        8640,
        !!source,
      );
    }
    zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
    bytes = new Uint8Array(await zip.generateAsync({ type: 'arraybuffer' }));
  }
  return { DocumentEditor, file: new File([bytes], '作答.docx', { type }), rowMinima };
}

// The handout store is local JSON. Preserve the actual Word file, including
// image relationships and editable OMML, alongside searchable answer text.
export async function wordAnswerSnapshot(word: Blob, table?: WordAnswerTable['content']) {
  const { wordDocument } = await import('../../ai/workspace-word');
  const { wordAnswerBody, readTableCells } = await import('../chat-rich/word-answer');
  const { body, zip } = await wordDocument(word);
  const cells = table && readTableCells(body, table, []);
  const text = table && cells ? tableDraftKey(table, cells) : wordAnswerBody(body, 'handout').text;
  const wordDocx = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
  return { text, wordDocx, cells };
}

export default function WrittenAnswer({
  answer,
  grid,
  tools,
  write,
  onPending,
  preview,
  previewLabel,
  session,
  ref,
}: {
  answer: Written;
  grid?: WordAnswerTable;
  tools?: ReaderTarget;
  write?: (answer: Written) => void;
  onPending?: (value: boolean) => void;
  preview?: boolean;
  previewLabel?: string;
  session?: Pick<ReturnType<typeof useExamWord>, 'changed' | 'flush'>;
  ref?: Ref<WrittenHandle>;
}) {
  const [initial] = useState(answer);
  // The bank can submit a new photo while the same Word editor stays mounted.
  // Keep its editable document stable, but show the current attachment.
  const media = session ? answer : initial;
  const original = useContext(OriginalPartContext);
  const [initialGrid] = useState(() =>
    grid && original?.table ? { ...grid, original: original.table } : grid,
  );
  const [opened, setOpened] = useState<Awaited<ReturnType<typeof openWord>>>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(initial);
  const inactive = useRef<(() => Promise<boolean>) | null>(null);
  const finish = tools?.finishWord ?? inactive;
  const { root, dirty, changed, error, flush } = useExamWord(
    'handout',
    (text, cells, wordDocx) => {
      const next: Written =
        initial.kind === 'table'
          ? { kind: 'table', cells: cells ?? {}, wordDocx }
          : {
              kind: 'text',
              text,
              wordDocx,
              images: initial.images,
              handwriting: initial.handwriting,
            };
      latest.current = next;
      write?.(next);
    },
    initialGrid?.content,
    undefined,
    wordAnswerSnapshot,
  );
  useEffect(() => onPending?.(dirty), [dirty, onPending]);
  useEffect(() => {
    if (opened && root.current) return observeWrittenFlow(root.current);
  }, [opened, root]);
  const showCode = !!initialGrid || !!preview;
  useEffect(() => {
    if (showCode && opened && root.current) return observeAnswerCode(root.current);
  }, [showCode, opened, root]);
  useImperativeHandle(
    ref,
    () => ({
      async flush() {
        if (finish.current && !(await finish.current())) return;
        if (await flush()) return latest.current;
      },
    }),
    [flush, finish],
  );
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const el = root.current!;
    let stop: (() => void) | undefined;
    let revision = 0;
    async function load(rows?: number[]) {
      const version = ++revision;
      try {
        const value = await openWord(initial, initialGrid, rows);
        if (!signal.aborted && version === revision) setOpened(value);
      } catch {
        if (!signal.aborted && version === revision) setFailed(true);
      }
    }
    // Measure the next sheet's tables before a page turn. An implicit viewport
    // root clips the margin at the bank's own scrolling container.
    const bankScroll = initialGrid ? el.closest('.wl-bank .wl-scroll') : null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        if (!initialGrid) return void load();
        const count = initialGrid.content.rows.length + 1;
        if (preview) {
          stop = followDraftRows(el, count, load);
          void load();
        } else {
          void Promise.resolve(reviewRowMinima(el, count, signal)).then((rows) => {
            if (!signal.aborted) void load(rows);
          });
        }
      },
      { root: bankScroll, rootMargin: bankScroll ? '1200px' : '600px' },
    );
    observer.observe(el);
    return () => {
      controller.abort();
      stop?.();
      observer.disconnect();
    };
  }, [initial, initialGrid, preview, root]);

  return (
    <>
      {showCode && (
        <style href="word-answer-code" precedence="default">
          {answerCodeStyles}
        </style>
      )}
      {!preview &&
        media.kind === 'text' &&
        !media.wordDocx &&
        wordAnswerMedia({ images: media.images, handwriting: media.handwriting }, 'zh-CN')}
      <div
        className="hl-word"
        data-grid={!!initialGrid || undefined}
        data-preview={preview || undefined}
        ref={root}
        aria-label={preview ? (previewLabel ?? '作答记录正文') : '解答输入框'}
      >
        {opened ? (
          <opened.DocumentEditor
            key={opened.rowMinima?.join(',')}
            name={opened.file.name}
            file={opened.file}
            active={!!tools}
            answer={{
              promptParagraphs: 0,
              table: initialGrid?.content,
              tools: tools?.wordTabs ?? null,
              handout: { strip: tools?.host, finish, preview },
              changed: session?.changed ?? changed,
              save: () => void (session?.flush ?? flush)(),
              draw: () => {},
            }}
          />
        ) : initialGrid ? (
          <div role="status" className="hl-grid-loading">
            正在打开表格…
          </div>
        ) : (
          <textarea
            readOnly
            aria-label="解答输入框"
            value={initial.kind === 'text' ? initial.text : ''}
          />
        )}
      </div>
      {(error || failed) && <p role="alert">{error || '无法打开 Word 作答，请重新打开讲义。'}</p>}
    </>
  );
}
