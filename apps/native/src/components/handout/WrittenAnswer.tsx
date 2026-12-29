import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import type { ReaderTarget } from '../ReaderRibbon';
import { wordAnswerMedia } from '../problem-bank/WordAttempt';
import { useExamWord } from '../problem-bank/use-exam-word';
import { observeWrittenFlow } from './written-flow';
import './written-answer.css';

type Written = Extract<LocalProblemAnswer, { kind: 'text' }>;
export type WrittenHandle = { flush: () => Promise<Written | undefined> };

async function openWord(answer: Written) {
  const { DocumentEditor } = await import('../WordEditor');
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  let bytes: Uint8Array<ArrayBuffer>;
  if (answer.wordDocx) {
    bytes = Uint8Array.from(atob(answer.wordDocx), (c) => c.charCodeAt(0));
  } else {
    // The printed question and its page margins already belong to the reader.
    const { paragraphDocument } = await import('../../ai/workspace-word');
    const { doc, body, zip, element } = await paragraphDocument(answer.text);
    const section = element('sectPr');
    section.append(
      element('pgSz', { w: '8760', h: '11040' }),
      element('pgMar', {
        top: '60',
        bottom: '60',
        left: '60',
        right: '60',
        header: '0',
        footer: '0',
        gutter: '0',
      }),
    );
    body.append(section);
    zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
    bytes = new Uint8Array(await zip.generateAsync({ type: 'arraybuffer' }));
  }
  return { DocumentEditor, file: new File([bytes], '作答.docx', { type }) };
}

// The handout store is local JSON. Preserve the actual Word file, including
// image relationships and editable OMML, alongside searchable answer text.
export async function wordAnswerSnapshot(word: Blob) {
  const { wordDocument } = await import('../../ai/workspace-word');
  const { wordAnswerBody } = await import('../chat-rich/word-answer');
  const { body, zip } = await wordDocument(word);
  const { text } = wordAnswerBody(body, 'handout');
  const wordDocx = await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
  return { text, wordDocx };
}

export default function WrittenAnswer({
  answer,
  tools,
  write,
  onPending,
  preview,
  session,
  ref,
}: {
  answer: Written;
  tools?: ReaderTarget;
  write?: (answer: Written) => void;
  onPending?: (value: boolean) => void;
  preview?: boolean;
  session?: Pick<ReturnType<typeof useExamWord>, 'changed' | 'flush'>;
  ref?: Ref<WrittenHandle>;
}) {
  const [initial] = useState(answer);
  // The bank can submit a new photo while the same Word editor stays mounted.
  // Keep its editable document stable, but show the current attachment.
  const media = session ? answer : initial;
  const [opened, setOpened] = useState<Awaited<ReturnType<typeof openWord>>>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(initial);
  const inactive = useRef<(() => Promise<boolean>) | null>(null);
  const finish = tools?.finishWord ?? inactive;
  const { root, dirty, changed, error, flush } = useExamWord(
    'handout',
    (text, _, wordDocx) => {
      const next: Written = {
        kind: 'text',
        text,
        wordDocx,
        images: initial.images,
        handwriting: initial.handwriting,
      };
      latest.current = next;
      write?.(next);
    },
    undefined,
    undefined,
    wordAnswerSnapshot,
  );
  useEffect(() => onPending?.(dirty), [dirty, onPending]);
  useEffect(() => {
    if (opened && root.current) return observeWrittenFlow(root.current);
  }, [opened, root]);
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
    let live = true;
    const el = root.current!;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        void openWord(initial).then(
          (value) => {
            if (live) setOpened(value);
          },
          () => {
            if (live) setFailed(true);
          },
        );
      },
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [initial, root]);

  return (
    <>
      {!preview &&
        !media.wordDocx &&
        wordAnswerMedia({ images: media.images, handwriting: media.handwriting }, 'zh-CN')}
      <div
        className="hl-word"
        data-preview={preview || undefined}
        ref={root}
        aria-label={preview ? '作答记录正文' : '解答输入框'}
      >
        {opened ? (
          <opened.DocumentEditor
            name={opened.file.name}
            file={opened.file}
            active={!!tools}
            answer={{
              promptParagraphs: 0,
              tools: tools?.wordTabs ?? null,
              handout: { strip: tools?.host, finish, preview },
              changed: session?.changed ?? changed,
              save: () => void (session?.flush ?? flush)(),
              draw: () => {},
            }}
          />
        ) : (
          <textarea readOnly aria-label="解答输入框" value={initial.text} />
        )}
      </div>
      {(error || failed) && <p role="alert">{error || '无法打开 Word 作答，请重新打开讲义。'}</p>}
    </>
  );
}
