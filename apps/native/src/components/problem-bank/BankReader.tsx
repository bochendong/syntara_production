import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LocalProblem } from '../../domain/models';
import type { LocalProblemAnswer } from '../../data/local-problem-grading';
import { formatPartLabel } from '../../data/multipart-problem';
import type { NotePage, Pen } from '../../data/paper-ink';
import { PaperInk, usePaperInk } from '../PaperInk';
import ReaderRibbon, { type BankNavigation, type ReaderTarget } from '../ReaderRibbon';
import { ReadingPaper } from '../handout/ReadingPaper';
import WrittenAnswer from '../handout/WrittenAnswer';
import { AnswerHeading } from '../handout/AnswerHeading';
import { ProblemImageAssets, ProblemRichText } from './problem-rich-text';
import type { WordQuestion } from '../chat-rich/word-question';
import type { useExamWord } from './use-exam-word';
import { readProblemMemoryDiagram } from '../../../../../lib/problem-bank/memory-diagram';
import type { WordAnswerSize } from '../../../../../lib/word-answer-size';
import { MemoryCanvas } from '../MemoryCanvas';
import { MemoryAnswer } from '../handout/MemoryAnswer';
import { emptySketch } from '../memory-sketch';
import { AnswerReview } from './WordReviewPanels';
import './bank-reader.css';

type Session = ReturnType<typeof useExamWord>;
type Blanks = Extract<LocalProblemAnswer, { kind: 'blanks' }>;
export type BankPage = {
  draftKey: string;
  answerSize?: WordAnswerSize;
  revision?: number;
  prompt: WordQuestion & { sourceQuestion?: string };
  kind: string;
  written?: Extract<LocalProblemAnswer, { kind: 'text' }>;
  changed: Session['changed'];
  memory?: ReturnType<typeof readProblemMemoryDiagram>;
  blanks?: Blanks;
  editBlanks?: (next: Blanks) => void;
  response?: ReactNode;
  attachment?: ReactNode;
  solution?: ReactNode;
  explanation?: ReactNode;
  hasKey: boolean;
  canSubmit: boolean;
  feedback?: string;
  show?: boolean;
};
type Props = {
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
  submit: (part?: string) => void;
  openAnswer: (part?: string) => void;
  closeReview: () => void;
  history?: ReactNode;
  showHistory: (part?: string) => void;
  reset: (part?: string) => void;
};
const paper = { width: 816, height: 1056, top: 90, bottom: 86, left: 96, right: 96 };
const notes: NotePage[] = [];

// The ribbon's photo button must target the same part whether its question,
// figure or answer box was selected. Do not retarget a file being processed.
function partActivation(item: BankPage, reader: Props) {
  const label = item.prompt.part?.label;
  if (!label || reader.active === label || item.show || reader.busy) return;
  const activate = () => reader.activate(label);
  return { onPointerDownCapture: activate, onFocusCapture: activate };
}

function Prompt({ item, reader }: { item: BankPage; reader: Props }) {
  const { prompt } = item;
  const { part, continuation, question, images, points, totalMarks, language } = prompt;
  const number = prompt.sourceQuestion ?? prompt.number;
  // A long common stem, its figures and the first subquestion can exceed a
  // page together. Make each a real pagination unit so the reader can move
  // the complete figure without covering part of it with the page seam.
  // The outer wrapper also covers the unused space before a page break.
  // Clicking that space must not select the following question for a photo.
  const unit = {
    ...partActivation(item, reader),
    'data-unit': '',
    'data-question': '1',
    'data-part': part?.label,
    'data-keep': 'true',
  };
  const figures = (items: WordQuestion['images']) =>
    items
      ?.filter((image) => image.role !== 'explanation' && image.src?.trim())
      .map((image) => (
        <div className="wl-static bank-figure" key={image.id} {...unit}>
          <ProblemImageAssets images={[image]} />
        </div>
      ));
  const badge = (marks?: number | null) =>
    marks != null && (
      <small className="bank-marks">
        {marks}
        {language === 'en-US' ? (marks === 1 ? ' pt' : ' pts') : ' 分'}
      </small>
    );
  return (
    <div
      className="bank-prompt"
      lang={language}
      data-part={part?.label}
      data-subquestion={continuation || undefined}
    >
      {!continuation && (
        <>
          <div className="wl-static wl-exercise" {...unit} data-exercise={0}>
            {badge(part ? totalMarks : (points ?? totalMarks))}
            <div className="bank-stem">
              <span>{number}.</span>
              <ProblemRichText content={question} />
            </div>
          </div>
          {figures(images)}
        </>
      )}
      {part && (
        <>
          <div
            className="wl-static wl-exercise bank-part"
            {...unit}
            data-subquestion={continuation || undefined}
          >
            {badge(points)}
            <div className="bank-stem">
              <span>{formatPartLabel(part.label)}</span>
              <ProblemRichText content={part.prompt} />
            </div>
          </div>
          {figures(part.images)}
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
      'textarea:enabled,input:enabled,select:enabled,[data-blank-id]:not(:disabled)',
    ) ?? [],
  );
  const index = current ? fields.indexOf(current) : -1;
  return (
    <>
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
    </>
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
  const { prompt, kind, written, memory, blanks, editBlanks, show } = item;
  const part = prompt.part?.label;
  const alternate = useRef<Blanks>(undefined);
  const [entry, bindEntry] = useState<HTMLDivElement | null>(null);
  const diagram = memory?.editable && blanks && editBlanks;
  const program = kind === 'code';
  const tab = show
    ? undefined
    : diagram
      ? '内存图'
      : written
        ? '简答'
        : program && reader.codeTools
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
          data-unit=""
          data-kind={kind}
          data-answer-size={item.answerSize}
          data-bank-program={program || undefined}
          data-empty={(!show && !item.canSubmit) || undefined}
          data-memory={!!diagram || undefined}
          data-review={show || undefined}
          data-panel={diagram ? 'memory' : written ? 'written' : program ? 'program' : 'control'}
        >
          <div className="hl-box" {...partActivation(item, reader)}>
            <AnswerHeading
              show={!!show}
              history={show && reader.history}
              returnToAnswer={reader.closeReview}
              hint={prompt.answerHint}
              feedback={item.feedback}
              part={!!part}
              busy={reader.busy}
              canSubmit={item.canSubmit}
              hasKey={item.hasKey}
              submit={() => reader.submit(part)}
              toggleAnswer={() => reader.openAnswer(part)}
              showHistory={() => reader.showHistory(part)}
              reset={() => reader.reset(part)}
            />
            {selected && (reader.error || reader.session.error) && (
              <div role="alert">{reader.session.error || reader.error}</div>
            )}
            <div className="hl-entry" ref={bindEntry} data-answer-tab={tab}>
              {tools && tab === '代码' && createPortal(reader.codeTools, tools.host)}
              {tools && tab === '填空' && createPortal(<BlankTools entry={entry} />, tools.host)}
              {show ? (
                <AnswerReview solution={item.solution} explanation={item.explanation} />
              ) : (
                <>
                  {written ? (
                    <WrittenAnswer
                      answer={written}
                      tools={tools}
                      session={{ changed: item.changed, flush: reader.session.flush }}
                    />
                  ) : diagram && memory && blanks ? (
                    <MemoryAnswer
                      diagram={memory.diagram}
                      targetTools={tools}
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
                  ) : (
                    <div className="word-response-body">{item.response}</div>
                  )}
                  {item.attachment}
                </>
              )}
            </div>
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
  } = props;
  const scroll = useRef<HTMLDivElement>(null);
  const refreshPageRef = useRef<(() => void) | null>(null);
  const [page, onPage] = useState({ index: 1, count: 1, scale: 1 });
  const [zoom, setZoom] = useState(0);
  const [focus, setFocus] = useState(false);
  const [mode, pen] = useState<Pen>();
  const [target, setTarget] = useState<ReaderTarget>();
  const { course, title, number, sourceQuestion } = pages[0].prompt;
  const ink = usePaperInk(
    problem.title,
    props.temporaryInk ? undefined : 'bank:' + pages[0].draftKey,
    {
      mode,
      pen,
      ribbon: true,
      syncInk: false,
    },
  );
  return (
    <div className="word-surface bank-surface" ref={root}>
      <section className="word-pane wl-workspace wl-bank">
        <div
          className="wl-reader"
          onKeyDown={(e) => {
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
              onNavigate={() => refreshPageRef.current?.()}
              header={{ active: true, actions }}
              excerpt=""
              quote={() => {}}
              writing={!!mode}
              inkReady={ink.value.ready}
              tools={
                <>
                  {ink.tools}
                  {ink.options}
                </>
              }
            />
            <div ref={scroll} className="wl-scroll">
              <ReadingPaper
                {...{ refreshPageRef, paper, notes, course, zoom, page, onPage, setZoom }}
                filename={title}
                runningTitle={title || '第 ' + (sourceQuestion ?? number) + ' 题'}
              >
                {pages.map((item) => (
                  <Fragment key={item.draftKey + ':' + (item.revision ?? 0)}>
                    <Prompt item={item} reader={props} />
                    {item.memory && !item.memory.editable && (
                      <div className="wl-static" data-unit="" data-keep="true" data-question="1">
                        <MemoryCanvas diagram={item.memory.diagram} values={{}} readOnly />
                      </div>
                    )}
                    <Response
                      item={item}
                      reader={props}
                      tools={target?.part === item.prompt.part?.label ? target : undefined}
                    />
                  </Fragment>
                ))}
              </ReadingPaper>
            </div>
          </PaperInk.Provider>
        </div>
      </section>
    </div>
  );
}
