import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import type { LocalProblem } from '../../domain/models';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import { formatPartLabel } from '../../data/multipart-problem';
import type { NotePage, Pen } from '../../data/paper-ink';
import { PaperInk, usePaperInk } from '../PaperInk';
import { InkRegion } from '../InkRegion';
import { answerAnchor, supportsAnswerInk, captureAnswerInk } from './word-ink-answer';
import ReaderRibbon, { type BankNavigation, type ReaderTarget } from '../ReaderRibbon';
import { ReadingPaper, type ReadingControls } from '../handout/ReadingPaper';
import { PaperParagraphMarks, useBankParagraphMarks } from '../word-editor/paragraph-marks';
import WrittenAnswer, { type Written } from '../handout/WrittenAnswer';
import type { WordAnswerTable } from '../chat-rich/word-table-answer';
import { AnswerHeading, type AnswerTests } from '../handout/AnswerHeading';
import { GradingStatus } from './GradingStatus';
import { BankPaperGallery, useBankPaper } from './BankPaperGallery';
import type { SubmissionProgress } from './practice-grading';
import { ProblemImageAssets, ProblemRichText } from './problem-rich-text';
import type { WordQuestion } from '../chat-rich/word-question';
import type { useExamWord } from './use-exam-word';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import type { WordAnswerSize } from '../../../../../lib/word-answer-size';
import { bankPromptSections } from './word-exam-prompt';
import { MemoryCanvas } from '../MemoryCanvas';
import { ReaderBlanks } from '../handout/ReaderBlanks';
import { MemoryAnswer } from '../handout/MemoryAnswer';
import { emptySketch } from '../memory-sketch';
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
  inlineBlanks?: boolean;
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

function Prompt({ item, reader }: { item: BankPage; reader: Props }) {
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

function BlankTools({ entry }: { entry: HTMLDivElement | null }) {
  const [current, set] = useState<HTMLElement>();
  useEffect(() => {
    if (!entry) return;
    function sync() {
      const active = document.activeElement;
      if (active instanceof HTMLElement && entry?.contains(active)) set(active);
    }
    sync();
    entry.addEventListener('focusin', sync);
    return () => entry.removeEventListener('focusin', sync);
  }, [entry]);
  const fields = Array.from(
    entry?.querySelectorAll<HTMLElement>(
      '.hl-draft :is(textarea:enabled,input:enabled,select:enabled,[data-blank-id]:not(:disabled))',
    ) ?? [],
  );
  const index = current ? fields.indexOf(current) : -1;
  return (
    <div className="wr-commands">
      <button type="button" disabled={index <= 0} onClick={() => fields[index - 1]?.focus()}>
        <ChevronLeft />
        上一空
      </button>
      <button
        type="button"
        disabled={index + 1 >= fields.length}
        onClick={() => fields[index + 1]?.focus()}
      >
        <ChevronRight />
        下一空
      </button>
    </div>
  );
}

// A Word table is painted in stages. Keep all views mounted for measurement,
// then reveal the frame and feedback together, once per question.
function useOpeningGrid(entry: HTMLElement | null, grid: boolean) {
  const [opening, setOpening] = useState(grid);
  useEffect(() => {
    if (!entry || !opening) return;
    let frame = 0;
    let previous = '';
    const finish = () => setOpening(false);
    const check = () => {
      frame = 0;
      if (entry.querySelector('[role="alert"]')) return finish();
      const views = entry.querySelectorAll('.hl-draft, .word-review-table');
      const heights = Array.from(views, (view) => {
        const table = view.querySelector<HTMLElement>('.hl-word[data-grid]');
        return (
          table?.querySelector('.ts-tchrome-cell') &&
          table.style.getPropertyValue('--written-height')
        );
      });
      if (heights.some((value) => !value)) {
        previous = '';
        return;
      }
      const size = heights.join(',') + ':' + entry.offsetHeight;
      if (size === previous) return finish();
      previous = size;
      schedule();
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(check);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(entry, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
    schedule();
    // Never block a question indefinitely on an unavailable editor or a
    // virtualized long table. Offscreen questions can wait for their own turn.
    let timeout = 0;
    const visible = new IntersectionObserver((entries) => {
      if (!entries.some((item) => item.isIntersecting)) return;
      visible.disconnect();
      timeout = window.setTimeout(finish, 4000);
    });
    visible.observe(entry);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer.disconnect();
      visible.disconnect();
    };
  }, [entry, opening]);
  return opening;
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
  const ink = useContext(PaperInk);
  const anchor =
    reader.allowAnswerInk && !submitted && supportsAnswerInk(kind) ? answerAnchor(part) : undefined;
  const hasInk =
    !!anchor && ink.marks.some((mark) => mark.anchor === anchor && mark.tool === 'pen');
  const alternate = useRef<Blanks>(undefined);
  const [entry, bindEntry] = useState<HTMLDivElement | null>(null);
  const opening = useOpeningGrid(entry, !!written && !!item.grid);
  const diagram = memory?.editable && blanks && editBlanks;
  const program = kind === 'code';
  const tab = show
    ? undefined
    : diagram
      ? '内存图'
      : item.grid
        ? '表格填空'
        : written
          ? '简答'
          : program && (reader.codeTools || item.tests)
            ? '代码'
            : kind === 'blanks' || kind === 'table'
              ? '填空'
              : undefined;
  const selected = reader.active === part;
  useEffect(() => {
    if (show) tools?.onReview();
  }, [show, tools]);
  return (
    <div data-question="1" data-response={0} data-part={part} className="wl-response-unit">
      <section
        className="hl-response"
        aria-label={
          '第 ' +
          (prompt.sourceQuestion ?? prompt.number) +
          ' 题' +
          (part ? formatPartLabel(part) : '') +
          '作答'
        }
      >
        <div
          className="hl-unit"
          aria-busy={written && item.grid ? opening : undefined}
          data-unit=""
          data-kind={kind}
          data-answer-size={item.answerSize}
          data-fill-page-end=""
          data-bank-program={program || undefined}
          data-empty={(!show && !item.canSubmit && !hasInk) || undefined}
          data-memory={!!diagram || undefined}
          data-review={show || undefined}
          data-panel={
            diagram ? 'memory' : written && !item.grid ? 'written' : program ? 'program' : 'control'
          }
        >
          {opening && (
            <span className="sr-only bank-grid-opening" role="status">
              {prompt.language === 'en-US' ? 'Opening table…' : '正在打开表格…'}
            </span>
          )}
          {written && item.grid && (
            <div className="bank-grid-skeleton" aria-hidden="true">
              {item.grid.content.rows.slice(0, 5).map((row) => (
                <span key={row.id} />
              ))}
            </div>
          )}
          <div
            className="hl-box"
            inert={opening}
            data-grading={grading || undefined}
            data-verdict={submitted?.status ?? item.result?.status}
            {...partActivation(item, reader)}
          >
            {submitted ? (
              <div className="hl-heading">
                <div className="hl-caption">
                  <strong>{submitted.reference ? '参考答案' : '你的作答'}</strong>
                </div>
                {item.hasKey && (
                  <div className="hl-tools">
                    <button
                      type="button"
                      aria-pressed={submitted.reference}
                      onClick={submitted.toggle}
                    >
                      <Eye aria-hidden="true" />
                      {submitted.reference ? '查看作答' : '答案'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <AnswerHeading
                show={!!show}
                graded={item.result?.justSubmitted}
                history={show && reader.history}
                tests={item.tests}
                returnToAnswer={reader.closeReview}
                hint={prompt.answerHint}
                feedback={item.feedback}
                part={!!part}
                busy={reader.busy}
                submitting={phase === 'submitting'}
                progress={grading && <GradingStatus />}
                canSubmit={item.canSubmit || hasInk}
                hasKey={item.hasKey}
                submit={() => reader.submit(part)}
                toggleAnswer={() => reader.openAnswer(part)}
                showHistory={() => reader.showHistory(part)}
                reset={() => reader.reset(part)}
              />
            )}
            {selected && (reader.error || reader.session.error) && (
              <div role="alert">{reader.session.error || reader.error}</div>
            )}
            <InkRegion anchor={anchor} answerLocked={!!show || reader.busy || opening}>
              <div className="hl-entry" ref={bindEntry} data-answer-tab={tab}>
                {tools?.tab === '代码' &&
                  tab === '代码' &&
                  reader.codeTools &&
                  createPortal(reader.codeTools, tools.host)}
                {tools &&
                  !item.inlineBlanks &&
                  tab === '填空' &&
                  createPortal(<BlankTools entry={entry} />, tools.host)}
                <div className="hl-draft" inert={!!show}>
                  {written ? (
                    <WrittenAnswer
                      answer={written}
                      grid={item.grid}
                      tools={!show && tools?.tab === tab ? tools : undefined}
                      session={{ changed: item.changed, flush: reader.session.flush }}
                    />
                  ) : diagram && memory && blanks ? (
                    <MemoryAnswer
                      diagram={memory.diagram}
                      targetTools={show ? undefined : tools}
                      busy={reader.busy}
                      answer={blanks}
                      write={editBlanks}
                      toggleDrawing={() => {
                        const previous = alternate.current;
                        alternate.current = blanks;
                        editBlanks(
                          previous ?? {
                            kind: 'blanks',
                            blanks: {},
                            drawing: {
                              free: !blanks.drawing?.free,
                              sketch: emptySketch(),
                              layout: {},
                            },
                          },
                        );
                      }}
                    />
                  ) : item.inlineBlanks ? (
                    <ReaderBlanks tools={!show ? tools : undefined}>
                      <div className="word-response-body">{item.response}</div>
                    </ReaderBlanks>
                  ) : (
                    <div className="word-response-body">{item.response}</div>
                  )}
                  {item.attachment}
                </div>
                {item.reviews}
              </div>
            </InkRegion>
          </div>
        </div>
      </section>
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
    const marksFor = (label?: string) =>
      ink.value.marks.filter((mark) => mark.anchor === answerAnchor(label));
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
        if (!root.current || !item || !answerInkRef.current?.has(label))
          throw new Error('无法读取当前作答，请重新打开试题。');
        return captureAnswerInk(
          root.current,
          marksFor(label),
          label,
          item.prompt.points ?? undefined,
        );
      },
      clear: (label) => {
        ink.value.select(undefined);
        ink.value.commit({ remove: marksFor(label), add: [] });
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
                actions: (
                  <>
                    {mode && ink.syncStatus && (
                      <small className="bank-ink-status" role="status">
                        {ink.syncStatus}
                      </small>
                    )}
                    <BankPaperGallery {...stationery} compact />
                    {actions}
                  </>
                ),
              }}
              excerpt=""
              quote={() => {}}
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
            {ink.options}
            <div ref={scroll} className="wl-scroll">
              <ReadingPaper
                {...{ refreshPageRef, paper, notes, course, zoom, page, onPage, setZoom }}
                background={stationery.paper === 'blank' ? undefined : stationery.paper}
                filename={title}
                runningTitle={title}
              >
                {pages.map((item) => (
                  <PaperParagraphMarks.Provider
                    key={item.draftKey + ':' + (item.revision ?? 0)}
                    value={marks}
                  >
                    <Prompt item={item} reader={props} />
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
                    <Response
                      item={item}
                      reader={props}
                      tools={target?.part === item.prompt.part?.label ? target : undefined}
                    />
                  </PaperParagraphMarks.Provider>
                ))}
              </ReadingPaper>
            </div>
          </PaperInk.Provider>
        </div>
      </section>
    </div>
  );
}
