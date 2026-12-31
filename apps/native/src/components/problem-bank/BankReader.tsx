import { useWordPaper } from './word-paper';
import { OriginalPartContext, type OriginalPart } from './word-part';
import { WordPending } from '../WordOpening';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { LocalProblem } from '../../domain/models';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import { formatPartLabel } from '../../data/multipart-problem';
import type { NotePage, Pen } from '../../data/paper-ink';
import { PaperInk, usePaperInk } from '../PaperInk';
import { useFrameInk } from './use-frame-ink';
import { answerAnchor, supportsAnswerInk, captureAnswerInk, frameMarks } from './word-ink-answer';
import ReaderRibbon, { type BankNavigation, type ReaderTarget } from '../ReaderRibbon';
import { ReadingPaper, type ReadingControls } from '../handout/ReadingPaper';
import { PaperParagraphMarks, useBankParagraphMarks } from '../word-editor/paragraph-marks';
import type { Written } from '../handout/WrittenAnswer';
import type { WordAnswerTable } from '../chat-rich/word-table-answer';
import { AnswerFrame, type InlineDraft } from '../handout/AnswerFrame';
import type { AnswerTests } from '../handout/AnswerHeading';
import { BankPaperGallery, useBankPaper } from './BankPaperGallery';
import type { SubmissionProgress } from './practice-grading';
import { ProblemImageAssets, ProblemRichText } from './problem-rich-text';
import type { WordQuestion } from '../chat-rich/word-question';
import type { useExamWord } from './use-exam-word';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import type { WordAnswerSize } from '../../../../../lib/word-answer-size';
import { bankPromptSections } from './word-exam-prompt';
import { MemoryCanvas } from '../MemoryCanvas';
import './bank-reader.css';

type Session = ReturnType<typeof useExamWord>;
type Blanks = Extract<LocalProblemAnswer, { kind: 'blanks' }>;
type Grade = { score: number | null; status: string };
export type BankPage = {
  draftKey: string;
  answerSize: WordAnswerSize;
  revision?: number;
  prompt: WordQuestion & { sourceQuestion?: string };
  kind: string;
  written?: Written;
  grid?: WordAnswerTable;
  changed: Session['changed'];
  memory?: ReturnType<typeof readProblemMemoryDiagram>;
  blanks?: Blanks;
  editBlanks?: (next: Blanks) => void;
  response?: ReactNode;
  inlineBlanks?: InlineDraft;
  choiceOptions?: unknown;
  tests?: AnswerTests;
  attachment?: ReactNode;
  reviews: ReactNode;
  result?: Grade & { justSubmitted: boolean };
  submitted?: Grade & { reference: boolean; toggle: () => void };
  hasKey: boolean;
  canSubmit: boolean;
  feedback?: string;
  show?: boolean;
};
type Props = Pick<ReadingControls, 'zoom' | 'setZoom'> & {
  allowAnswerInk?: boolean;
  temporaryInk?: boolean;
  session: Session;
  problem: LocalProblem;
  pages: BankPage[];
  navigation: BankNavigation;
  actions: ReactNode;
  codeTools: ReactNode;
  error?: string | null;
  active?: string;
  activate: (label: string) => void;
  busy: boolean;
  submissionProgress?: SubmissionProgress | null;
  submit: (part?: string) => void;
  openAnswer: (part?: string) => void;
  closeReview: () => void;
  history?: ReactNode;
  showHistory: (part?: string) => void;
  reset: (part?: string) => void;
};
// Leave 15px between the running header rule and the first line box on each sheet.
const paper = {
  width: 816,
  height: 1056,
  top: 64,
  bottom: 86,
  left: 96,
  right: 96,
  multiPage: true,
};
const notes: NotePage[] = [];

// Keep the active part in sync with its question, figure and answer box.
function partActivation(item: BankPage, reader: Props) {
  const label = item.prompt.part?.label;
  if (!label || reader.active === label || item.show || reader.busy) return;
  const activate = () => reader.activate(label);
  return { onPointerDownCapture: activate, onFocusCapture: activate };
}

function OriginalRow({ row }: { row: HTMLElement }) {
  return (
    <div
      className="bank-original"
      ref={(host) => {
        if (host && host.firstChild !== row) host.replaceChildren(row);
      }}
    />
  );
}

function Prompt({
  item,
  reader,
  original,
}: {
  item: BankPage;
  reader: Props;
  original?: Map<string, OriginalPart>;
}) {
  const { prompt } = item;
  const { part, continuation, question, images, points, totalMarks, language } = prompt;
  const sections = part ? [question] : bankPromptSections(question);
  // A long common stem, its figures and the first subquestion can exceed a
  // page together. Make each a real pagination unit so the reader can move
  // the complete figure without covering part of it with the page seam.
  // The outer wrapper also covers the unused space before a page break.
  // Clicking that space must not select the following question.
  const unit = {
    ...partActivation(item, reader),
    'data-unit': '',
    'data-question': '1',
    'data-part': part?.label,
    'data-keep': 'true',
  };
  const figures = (items: WordQuestion['images'], label = '') =>
    items
      ?.filter((image) => image.role !== 'explanation' && image.src?.trim())
      .map((image) => (
        <div className="wl-static bank-figure" key={image.id} {...unit} data-ink-prompt={label}>
          <ProblemImageAssets images={[image]} />
        </div>
      ));
  const badge = (marks?: number | null, grade?: Grade) => {
    if (marks == null) return null;
    const earned = grade?.score == null ? null : Number((grade.score * marks).toFixed(2));
    return (
      <small className="bank-marks" data-verdict={earned == null ? undefined : grade?.status}>
        {earned != null && earned + ' / '}
        {marks}
        {language === 'en-US' ? (marks === 1 ? ' pt' : ' pts') : ' 分'}
      </small>
    );
  };
  if (original) {
    const blocks = (label: string, marks: ReactNode) => {
      const block = original.get(label);
      if (!block) return null;
      const text = label ? (part?.prompt ?? '') : question;
      const inline = block.type === 'fill_blank' && item.inlineBlanks;
      // The inline editor owns the template (including its images). Keep its
      // introductory text in the Word paragraph, never print raw {{slot}} ids.
      const overlay = inline || block.translated;
      const first = label ? 1 : 0;
      const rows = overlay ? block.prompt.slice(0, first + 1) : block.prompt;
      const stem = block.stem?.trim();
      // Examples and setup code stored as separate fields are not in a legacy stem.
      const extra =
        !overlay && stem && ['table', 'code'].includes(block.type)
          ? (text.startsWith(stem)
              ? text.slice(stem.length)
              : block.type === 'code'
                ? text.replace(stem, '')
                : ''
            ).trim()
          : '';
      return (
        <>
          {rows.map((row, i) => (
            <div
              className="wl-static wl-exercise"
              key={label + ':' + i}
              {...unit}
              data-exercise={!label && !i ? 0 : undefined}
              data-ink-prompt={label}
              data-part={label || undefined}
              data-keep={
                row.dataset.keep || (i === rows.length - 1 && (label || !part) ? 'true' : undefined)
              }
              data-page={row.dataset.page}
            >
              {!i && marks}
              {overlay && i === first ? (
                <div
                  className="bank-original"
                  style={{ textAlign: row.style.textAlign as 'left' | 'center' | 'right' }}
                >
                  <ProblemRichText content={text} />
                </div>
              ) : (
                <OriginalRow row={row} />
              )}
            </div>
          ))}
          {overlay && figures(label ? part?.images : images, label)}
          {extra && (
            <div className="wl-static wl-exercise" {...unit} data-ink-prompt={label}>
              <ProblemRichText content={extra} />
            </div>
          )}
        </>
      );
    };
    return (
      <div
        className="bank-prompt"
        lang={language}
        data-part={part?.label}
        data-subquestion={continuation || undefined}
      >
        {!continuation &&
          blocks(
            '',
            part ? badge(totalMarks) : badge(points ?? totalMarks, item.submitted ?? item.result),
          )}
        {part && blocks(part.label, badge(points, item.submitted ?? item.result))}
      </div>
    );
  }
  return (
    <div
      className="bank-prompt"
      lang={language}
      data-part={part?.label}
      data-subquestion={continuation || undefined}
    >
      {!continuation && (
        <>
          {sections.map((section, index) => (
            <div
              key={index}
              className="wl-static wl-exercise"
              data-ink-prompt=""
              {...unit}
              data-exercise={index ? undefined : 0}
            >
              {!index &&
                (part
                  ? badge(totalMarks)
                  : badge(points ?? totalMarks, item.submitted ?? item.result))}
              <div className="bank-stem">
                <ProblemRichText content={section} />
              </div>
            </div>
          ))}
          {figures(images)}
        </>
      )}
      {part && (
        <>
          <div
            className="wl-static wl-exercise bank-part"
            data-ink-prompt={part.label}
            {...unit}
            data-subquestion={continuation || undefined}
          >
            {badge(points, item.submitted ?? item.result)}
            <div className="bank-stem">
              <span>{formatPartLabel(part.label)}</span>
              <ProblemRichText content={part.prompt} />
            </div>
          </div>
          {figures(part.images, part.label)}
        </>
      )}
    </div>
  );
}

function Response({
  item,
  tools,
  reader,
}: {
  item: BankPage;
  tools?: ReaderTarget;
  reader: Props;
}) {
  const { prompt, kind, written, memory, blanks, editBlanks, show, submitted } = item;
  const part = prompt.part?.label;
  const phase = reader.submissionProgress?.get(part);
  const grading = phase === 'grading' && !show && !submitted;

  const anchor =
    reader.allowAnswerInk && !submitted && supportsAnswerInk(kind) ? answerAnchor(part) : undefined;
  const { box, hasInk } = useFrameInk(!!anchor && !show, !part);
  const selected = reader.active === part;
  return (
    <div data-question="1" data-response={0} data-part={part} className="wl-response-unit">
      <AnswerFrame
        bank
        number={prompt.sourceQuestion ?? prompt.number}
        part={part}
        kind={kind}
        answerSize={item.answerSize}
        language={prompt.language}
        box={box}
        legacyAnchor={anchor}
        activation={partActivation(item, reader)}
        tools={tools}
        codeTools={reader.codeTools}
        grading={grading}
        error={selected && (reader.session.error || reader.error)}
        heading={{
          show: !!show || !!submitted,
          submitted,
          graded: item.result?.justSubmitted,
          history: !submitted && show && reader.history,
          tests: item.tests,
          returnToAnswer: reader.closeReview,
          hint: prompt.answerHint,
          feedback: item.feedback,
          verdict: submitted?.status ?? item.result?.status,
          busy: reader.busy,
          submitting: phase === 'submitting',
          canSubmit: item.canSubmit || hasInk,
          hasKey: item.hasKey,
          submit: () => reader.submit(part),
          toggleAnswer: () => reader.openAnswer(part),
          showHistory: () => reader.showHistory(part),
          reset: () => reader.reset(part),
        }}
        written={
          written
            ? {
                answer: written,
                grid: item.grid,
                session: { changed: item.changed, flush: reader.session.flush },
              }
            : undefined
        }
        memory={
          memory?.editable && blanks && editBlanks
            ? {
                diagram: memory.diagram,
                answer: blanks,
                write: editBlanks,
              }
            : undefined
        }
        choiceOptions={item.choiceOptions}
        inlineBlanks={item.inlineBlanks}
        attachment={item.attachment}
        reviews={item.reviews}
      >
        {item.response}
      </AnswerFrame>
    </div>
  );
}

export default function BankReader(props: Props) {
  const {
    pages,
    session: { root, finishRef },
    problem,
    navigation,
    actions,
    zoom,
    setZoom,
  } = props;
  const originalDoc = useWordPaper(problem, pages[0].prompt.language);
  const original = originalDoc.value?.parts;
  const scroll = useRef<HTMLDivElement>(null);
  const refreshPageRef = useRef<((requested?: number) => void) | null>(null);
  const [page, onPage] = useState({ index: 1, count: 1, scale: 1 });
  const [focus, setFocus] = useState(false);
  const [mode, pen] = useState<Pen>();
  const [target, setTarget] = useState<ReaderTarget>();
  const activePage = pages.find((item) => item.prompt.part?.label === props.active);
  const { course, title } = pages[0].prompt;
  const marks = useBankParagraphMarks();
  const stationery = useBankPaper();
  const ink = usePaperInk(
    problem.title,
    props.temporaryInk ? undefined : 'bank:' + pages[0].draftKey,
    {
      mode,
      pen,
      syncInk: !!props.allowAnswerInk && !props.temporaryInk,
      wordTools: true,
    },
  );
  const { answerInkRef } = props.session;
  useLayoutEffect(() => {
    if (!props.allowAnswerInk) return;
    const boxFor = (label?: string) =>
      Array.from(root.current?.querySelectorAll<HTMLElement>('.wl-response-unit') ?? [])
        .find((unit) => unit.dataset.part === label)
        ?.querySelector<HTMLElement>('.hl-box');
    const marksFor = (label?: string) => {
      const box = boxFor(label);
      return box ? frameMarks(box, ink.value.marks, !label) : [];
    };
    answerInkRef.current = {
      has: (label) =>
        pages.some(
          (item) =>
            item.prompt.part?.label === label &&
            !item.show &&
            !item.submitted &&
            supportsAnswerInk(item.kind),
        ) && marksFor(label).some((mark) => mark.tool === 'pen'),
      capture: (label) => {
        const item = pages.find((page) => page.prompt.part?.label === label);
        const box = boxFor(label);
        if (!box || !item || !answerInkRef.current?.has(label))
          throw new Error('无法读取当前作答，请重新打开试题。');
        return captureAnswerInk(
          box,
          ink.value.marks,
          'sheet',
          label,
          item.prompt.points ?? undefined,
        );
      },
      clear: (label) => {
        ink.value.select(undefined);
        const item = pages.find((page) => page.prompt.part?.label === label);
        const box = boxFor(label);
        if (box && item && supportsAnswerInk(item.kind))
          ink.value.commit({ remove: frameMarks(box, ink.value.marks), add: [] });
      },
    };
    return () => {
      answerInkRef.current = null;
    };
  });
  return (
    <div className="word-surface bank-surface" ref={root}>
      <section
        className="word-pane wl-workspace wl-bank"
        data-writing={mode}
        data-paragraph-marks={marks.visible || undefined}
      >
        <div
          className="wl-reader"
          onKeyDown={(e) => {
            if (
              mode &&
              !e.defaultPrevented &&
              (e.metaKey || e.ctrlKey) &&
              !(e.target as HTMLElement).closest('input,textarea,[contenteditable=true]') &&
              ['z', 'y'].includes(e.key.toLowerCase())
            ) {
              e.preventDefault();
              e.stopPropagation();
              if (e.shiftKey || e.key.toLowerCase() === 'y') void ink.redoStroke();
              else void ink.undoStroke();
              return;
            }
            if (
              mode &&
              e.key === 'Escape' &&
              !e.defaultPrevented &&
              !(e.target as Element).closest('dialog')
            ) {
              e.preventDefault();
              e.stopPropagation();
              if (ink.value.selection) ink.value.select(undefined);
              else pen(undefined);
              return;
            }
            if (focus && e.key === 'Escape' && !e.defaultPrevented) {
              e.preventDefault();
              e.stopPropagation();
              setFocus(false);
            }
          }}
        >
          <PaperInk.Provider value={ink.value}>
            <ReaderRibbon
              {...{ focus, setFocus, scroll, page, zoom, setZoom, setTarget, navigation, pen }}
              finishRef={finishRef}
              problems={[problem]}
              paperGallery={<BankPaperGallery {...stationery} />}
              onNavigate={(requested) => refreshPageRef.current?.(requested)}
              header={{
                active: true,
                inkStatus: ink.syncStatus,
                actions: (
                  <>
                    <BankPaperGallery {...stationery} compact />
                    {actions}
                  </>
                ),
              }}
              inkPalette={ink.options}
              writing={!!mode}
              inkReady={ink.value.ready}
              handwrite={
                props.allowAnswerInk &&
                activePage?.written?.kind === 'text' &&
                supportsAnswerInk(activePage.kind) &&
                !activePage.attachment &&
                !activePage.show &&
                !activePage.submitted
              }
            />
            <div ref={scroll} className="wl-scroll">
              {originalDoc.loading ? (
                <WordPending />
              ) : originalDoc.error ? (
                <div role="alert">
                  {originalDoc.error}{' '}
                  <button type="button" onClick={originalDoc.retry}>
                    重试
                  </button>
                </div>
              ) : (
                <ReadingPaper
                  {...{
                    refreshPageRef,
                    paper: originalDoc.value?.paper ?? paper,
                    notes,
                    course,
                    zoom,
                    page,
                    onPage,
                    setZoom,
                  }}
                  background={stationery.paper === 'blank' ? undefined : stationery.paper}
                  filename={title}
                  runningTitle={title}
                >
                  {pages.map((item) => (
                    <PaperParagraphMarks.Provider
                      key={
                        String(problem.publicContent?.wordSource ?? '') +
                        item.draftKey +
                        ':' +
                        (item.revision ?? 0)
                      }
                      value={marks}
                    >
                      <Prompt item={item} reader={props} original={original} />
                      {item.memory && !item.memory.editable && (
                        <div
                          className="wl-static"
                          data-unit=""
                          data-keep="true"
                          data-question="1"
                          data-ink-prompt={item.prompt.part?.label ?? ''}
                        >
                          <MemoryCanvas
                            diagram={item.memory.diagram}
                            values={{}}
                            readOnly
                            paperPreview
                          />
                        </div>
                      )}
                      <OriginalPartContext.Provider
                        value={original?.get(item.prompt.part?.label ?? '')}
                      >
                        <Response
                          item={item}
                          reader={props}
                          tools={target?.part === item.prompt.part?.label ? target : undefined}
                        />
                      </OriginalPartContext.Provider>
                      {original?.get(item.prompt.part?.label ?? '')?.following.map((row, i) => (
                        <div
                          key={i}
                          className="wl-static"
                          data-unit=""
                          data-prose="body"
                          data-keep={row.dataset.keep}
                          data-page={row.dataset.page}
                        >
                          <OriginalRow row={row} />
                        </div>
                      ))}
                    </PaperParagraphMarks.Provider>
                  ))}
                </ReadingPaper>
              )}
            </div>
          </PaperInk.Provider>
        </div>
      </section>
    </div>
  );
}
