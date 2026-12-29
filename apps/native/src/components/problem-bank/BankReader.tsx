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
import { MemoryCanvas } from '../MemoryCanvas';
import { MemoryAnswer } from '../handout/MemoryAnswer';
import { emptySketch } from '../memory-sketch';
import { InlineReviewTables } from '../word-editor/WordResponseLayer';
import './bank-reader.css';

type Session = ReturnType<typeof useExamWord>;
type Blanks = Extract<LocalProblemAnswer, { kind: 'blanks' }>;
export type BankPage = {
  draftKey: string;
  revision?: number;
  prompt: WordQuestion;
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
  toggleAnswer: (part?: string) => void;
  history?: ReactNode;
  showHistory: (part?: string) => void;
  reset: (part?: string) => void;
};
const paper = { width: 816, height: 1056, top: 90, bottom: 86, left: 96, right: 96 };
const notes: NotePage[] = [];

function Prompt({ prompt }: { prompt: WordQuestion }) {
  const { part, continuation, question, images, number, points, totalMarks, language } = prompt;
  const figures = (items: WordQuestion['images']) => (
    <ProblemImageAssets images={items?.filter((i) => i.role !== 'explanation' && i.src?.trim())} />
  );
  const marks = points ?? (!continuation ? totalMarks : undefined);
  return (
    <div
      className="wl-static wl-exercise bank-prompt"
      data-unit=""
      data-question="1"
      data-subquestion={continuation || undefined}
      data-exercise={continuation ? undefined : 0}
      data-part={part?.label}
      data-keep="true"
    >
      {marks != null && (
        <small className="bank-marks">
          {marks}
          {language === 'en-US' ? ' pts' : ' 分'}
        </small>
      )}
      {!continuation && (
        <>
          <div className="bank-stem">
            <span>{number}.</span>
            <ProblemRichText content={question} />
          </div>
          {figures(images)}
        </>
      )}
      {part && (
        <>
          <div className="bank-stem">
            <span>{formatPartLabel(part.label)}</span>
            <ProblemRichText content={part.prompt} />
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
  function activate() {
    if (part && !selected && !show) reader.activate(part);
  }
  return (
    <div
      data-question="1"
      data-response={0}
      data-part={part}
      className="wl-response-unit"
      onPointerDownCapture={activate}
      onFocusCapture={activate}
    >
      <section
        className="hl-response"
        aria-label={'第 ' + prompt.number + ' 题' + (part ? formatPartLabel(part) : '') + '作答'}
      >
        <div
          className="hl-unit"
          data-unit=""
          data-kind={kind}
          data-empty={(!show && !item.canSubmit) || undefined}
          data-memory={!!diagram || undefined}
          data-panel={
            show
              ? 'review'
              : diagram
                ? 'memory'
                : written
                  ? 'written'
                  : program
                    ? 'program'
                    : 'control'
          }
        >
          <div className="hl-box">
            {show && reader.history ? (
              reader.history
            ) : (
              <AnswerHeading
                show={!!show}
                hint={prompt.answerHint}
                feedback={item.feedback}
                part={!!part}
                busy={reader.busy}
                canSubmit={item.canSubmit}
                hasKey={item.hasKey}
                submit={() => reader.submit(part)}
                toggleAnswer={() => reader.toggleAnswer(part)}
                showHistory={() => reader.showHistory(part)}
                reset={() => reader.reset(part)}
              />
            )}
            {selected && (reader.error || reader.session.error) && (
              <div role="alert">{reader.session.error || reader.error}</div>
            )}
            <div className="hl-entry" ref={bindEntry} data-answer-tab={tab}>
              {tools && tab === '代码' && createPortal(reader.codeTools, tools.host)}
              {tools && tab === '填空' && createPortal(<BlankTools entry={entry} />, tools.host)}
              {show ? (
                <InlineReviewTables.Provider value>
                  <div className="word-response-body">{item.solution}</div>
                </InlineReviewTables.Provider>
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
        {show && item.explanation && (
          <div className="hl-unit" data-panel="review" data-unit="">
            <div className="hl-secondary">{item.explanation}</div>
          </div>
        )}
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
  const { course, title, number } = pages[0].prompt;
  const ink = usePaperInk(problem.title, 'bank:' + pages[0].draftKey, {
    mode,
    pen,
    ribbon: true,
    syncInk: false,
  });
  return (
    <div className="word-surface bank-surface" ref={root}>
      <section className="word-pane wl-workspace wl-bank">
        <div
          className="wl-reader"
          onKeyDown={(e) => {
            if (focus && e.key === 'Escape' && !e.defaultPrevented) {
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
                runningTitle={title || '第 ' + number + ' 题'}
              >
                {pages.map((item) => (
                  <Fragment key={item.draftKey + ':' + (item.revision ?? 0)}>
                    <Prompt prompt={item.prompt} />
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
