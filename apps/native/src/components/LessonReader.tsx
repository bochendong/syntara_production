import { PythonTools, PythonCell, QuestionCode } from './WordPython';
import WordRibbonStrip from './WordRibbonStrip';
import type { WordCell } from '../../../../lib/teaching-activity';
import { useWordPython, type Notebook } from './useWordPython';
import {
  gradeHandout,
  isMat102Handout,
  handoutProblems,
  lessonExercises,
  type LessonGrade,
  type LessonRow,
} from '../data/handout-exam';
import { mat102Reading } from '../data/mat102-reading';
import { HandoutResponse, type ReadingPractice } from './handout/HandoutResponse';
import { speedUpPages, SpeedUpCover, SpeedUpRunning } from './handout/SpeedUpPages';
import type { LocalProblem } from '../domain/models';
import { createHandoutStore } from '../data/handout-practice-store';
import { createExamDrafts } from './problem-bank/use-exam-word';
import { choiceRanges, paragraphKey } from '../data/choice-rows';
import { WordPending } from './WordOpening';
import { ensureWordFonts } from '../data/word-fonts';
import {
  MessageSquareQuote,
  PenLine,
  ChevronUp,
  ChevronDown,
  FileText,
  File as PageIcon,
  PanelLeft,
  Maximize,
  Minimize,
} from 'lucide-react';
import {
  Fragment,
  lazy,
  Suspense,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
  type RefObject,
} from 'react';
import { renderAsync } from 'docx-preview';
import { bindWordZoom } from './word-zoom';
import { useNotePages } from './NotePages';
import { paperSheets, type NotePage, type Pen } from '../data/paper-ink';
import { readerBreaks } from '../data/handout-layout';
import { openWord, child } from '../data/handout-template';
import { paragraphs, paragraphText, type Lesson } from '../data/teaching-paper';
import { InkRegion } from './InkRegion';
import { PaperInk, usePaperInk } from './PaperInk';
import './word-lesson.css';
import './lesson-math.css';
import { alignDerivations, typesetParagraph } from './lesson-math';
import katexStyles from 'katex/dist/katex.min.css?inline';
import formulaStyles from './lesson-math.css?inline';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const Practice = lazy(async () => ({
  default: (await import('./ProblemPracticePage')).ProblemPracticePage,
}));

function exerciseText(node: Element): string {
  if (node.localName !== 'tbl') {
    try {
      return paragraphText(node).trim();
    } catch {
      return Array.from(node.getElementsByTagNameNS('*', 't'), (t) => t.textContent)
        .join('')
        .trim();
    }
  }
  const rows = Array.from(node.children)
    .filter((row) => row.localName === 'tr')
    .map((row) =>
      Array.from(row.children)
        .filter((cell) => cell.localName === 'tc')
        .map((cell) =>
          Array.from(cell.children, exerciseText)
            .filter(Boolean)
            .join(' ')
            .replace(/\n/g, ' ')
            .replace(/\|/g, '\\|'),
        ),
    );
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (!width) return '';
  rows.splice(1, 0, Array<string>(width).fill('---'));
  return rows
    .map((row) => '| ' + Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ') + ' |')
    .join('\n');
}

async function renderPaper(lesson: Lesson, course = '') {
  await ensureWordFonts();
  const paper = await openWord(lesson.file);
  // Word may close a bookmark between two paragraphs. docx-preview emits
  // no layout row for these markers.
  const nodes = paragraphs(paper).filter(
    (node) => !['bookmarkStart', 'bookmarkEnd'].includes(node.localName),
  );
  const source: LessonRow[] = [];

  const content = document.createElement('div');
  await renderAsync(await lesson.file.arrayBuffer(), content, document.createElement('div'), {
    inWrapper: false,
    ignoreFonts: true,
    renderAltChunks: false,
    renderComments: false,
    renderHeaders: false,
    renderFooters: false,
    renderFootnotes: false,
    renderEndnotes: false,
    breakPages: false,
    useBase64URL: true,
  });
  const rows = Array.from(content.querySelectorAll<HTMLElement>('article > *'));
  if (rows.length !== nodes.length) throw Error('段落位置有变化，请查看静态版。');
  const section = child(paper.body, 'sectPr');
  function size(part: string, name: string, fallback: number) {
    const val = child(section, part)?.getAttributeNS(w, name);
    return val && Number.isFinite(+val) ? +val / 15 : fallback;
  }
  const width = size('pgSz', 'w', 816),
    height = size('pgSz', 'h', 1056),
    left = size('pgMar', 'left', 96),
    right = size('pgMar', 'right', 96),
    top = size('pgMar', 'top', 100),
    bottom = size('pgMar', 'bottom', 100);
  if (width - left - right < 240 || height - top - bottom < 300 || width > 3000 || height > 4000)
    throw Error('请查看原稿版面。');
  const cellsById = new Map(lesson.book.cells?.map((c) => [c.id, c]));
  const codes = new Set(cellsById.keys());
  const ranges = choiceRanges(
    nodes,
    [...(lesson.book.choices ?? []), ...(lesson.book.fills ?? [])],
    false,
    codes,
  );
  const blocks: {
    row: HTMLElement;
    page: boolean;
    keep: boolean;
    index: number;
    id: string;
    code?: WordCell;
  }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const p = nodes[i],
      pr = child(p, 'pPr');
    const page =
      !!child(pr, 'pageBreakBefore') ||
      (!!nodes[i - 1] &&
        Array.from(nodes[i - 1].getElementsByTagNameNS(w, 'br')).some(
          (el) => el.getAttributeNS(w, 'type') === 'page',
        ));
    const keep = !!child(pr, 'keepNext');
    const row = rows[i];
    // Never mount the imported stylesheet, active links or externally sourced media.
    for (const elem of [row, ...row.querySelectorAll<HTMLElement>('*')]) {
      if (
        ['style', 'script', 'iframe', 'object', 'embed', 'svg', 'link'].includes(elem.localName)
      ) {
        elem.remove();
        continue;
      }
      // JSZip supplies a generic Blob type for embedded pictures. Only
      // re-type recognized raster signatures and never accept external URLs.
      if (elem instanceof HTMLImageElement) {
        const encoded = elem.getAttribute('src')?.match(/^data:[^,]*;base64,(.+)$/i)?.[1];
        const mime = encoded?.startsWith('iVBORw0KGgo')
          ? 'png'
          : encoded?.startsWith('/9j/')
            ? 'jpeg'
            : encoded?.startsWith('R0lGOD')
              ? 'gif'
              : encoded?.startsWith('UklGR')
                ? 'webp'
                : null;
        if (mime) elem.src = 'data:image/' + mime + ';base64,' + encoded;
        else throw Error('图片格式暂不支持，请查看原稿。');
      }
      for (const attr of [...elem.attributes]) {
        if (
          /^on|href|srcdoc|^id$|^class$/i.test(attr.name) ||
          (attr.name === 'src' && !/^data:image\/(png|jpeg|gif|webp);base64,/i.test(attr.value))
        )
          elem.removeAttribute(attr.name);
      }
      if (elem.style) {
        // Discard source run sizes before inserting typeset math. KaTeX handles scripts.
        elem.style.removeProperty('font-size');
        for (const prop of Array.from(elem.style))
          if (
            /url\(|var\(/i.test(elem.style.getPropertyValue(prop)) ||
            /position|transform|z-index|float/.test(prop)
          )
            elem.style.removeProperty(prop);
      }
    }
    if (p.localName === 'p') {
      const spacing = child(pr, 'spacing');
      const lh = Number(spacing?.getAttributeNS(w, 'line'));
      if (lh && spacing?.getAttributeNS(w, 'lineRule') === 'atLeast')
        row.style.lineHeight = lh / 15 + 'px';
      if (!row.textContent?.trim() && !row.querySelector('img,math'))
        row.style.minHeight = (lh || 516) / 15 + 'px';
      typesetParagraph(p, row);
      const fill = child(pr, 'shd')?.getAttributeNS(w, 'fill');
      const rule = child(child(pr, 'pBdr'), 'left')?.getAttributeNS(w, 'color');
      if ((fill === 'EBF1F8' && rule === '34769B') || (fill === 'F7F9FC' && rule === 'D7A347')) {
        // Use the same Word shading for reading and printing. Paragraph margins
        // are outside the continuous box, with room inside for the math.
        const first = Number(spacing?.getAttributeNS(w, 'before')) > 0;
        const last = Number(spacing?.getAttributeNS(w, 'after')) > 0;
        row.style.margin = (first ? '16px' : '0') + ' 0 ' + (last ? '14px' : '0');
        row.style.padding = (first ? '10px' : '2px') + ' 20px ' + (last ? '13px' : '2px');
        row.style.borderLeft = '3px solid #' + rule;
        row.style.backgroundColor = '#' + fill;
        row.style.textIndent = '0';
        row.style.lineHeight = '1.95';
        row.dataset.statement = fill === 'EBF1F8' ? 'concept' : 'question';
      }
    } else if (p.localName === 'tbl') {
      const cells = Array.from(p.getElementsByTagNameNS(w, 'p'));
      const rendered = row.querySelectorAll('p');
      if (cells.length === rendered.length)
        cells.forEach((cell, j) => typesetParagraph(cell, rendered[j]));
    }
    const id = paragraphKey(p);
    const code = cellsById.get(id);
    blocks.push({ row, page, keep, index: i, id, code });
    const pictures = Array.from(row.querySelectorAll('img'), (img) => img.src);
    source.push({
      id,
      code,
      pictures,
      picture: !!pictures.length,
      text: exerciseText(p),
      style: child(pr, 'pStyle')?.getAttributeNS(w, 'val') ?? '',
      list: !!child(pr, 'numPr'),
      table: p.localName === 'tbl',
    });
  }
  const exercises = lessonExercises(source, ranges, course);
  const mat102 = isMat102Handout(course);
  const layout = mat102 ? await speedUpPages(paper) : undefined;
  const reading = mat102 ? mat102Reading(source, exercises) : undefined;
  const responses = new Map<number, number>();
  const replaced = new Set<number>();
  const forRow = new Map<number, number>();
  exercises.forEach(({ start, end, options, q }, i) => {
    for (let j = start; j < end; j++) forRow.set(j, i);
    // The Word controls render options and the entire inline fill template.
    // Keep surrounding paragraphs in their original Word and ink positions.
    const at = q && 'fields' in q ? start : (options?.[0] ?? end);
    for (let j = at; j < end; j++) replaced.add(j);
    let tail = Math.max(start, at - 1);
    while (tail > start && reading?.has(tail)) tail--;
    responses.set(tail, i);
  });
  // An example inside a question must never enter a batch Python run.
  const runnable = blocks.flatMap((b) => (b.code && !forRow.has(b.index) ? [b.code] : []));
  return {
    runnable,
    blocks,
    source,
    exercises,
    forRow,
    layout,
    reading,
    responses,
    replaced,
    mat102,
    width,
    height,
    left,
    right,
    top,
    bottom,
  };
}
type Paper = Awaited<ReturnType<typeof renderPaper>>;
function paginate(el: HTMLElement, p: Paper, notes: NotePage[]) {
  const units = Array.from(el.querySelectorAll<HTMLElement>('[data-unit]'));
  alignDerivations(units);
  const space = p.height - p.top - p.bottom;
  const ratio = el.getBoundingClientRect().width / p.width || 1;
  const metrics = units.map((u) => ({
    height: u.getBoundingClientRect().height / ratio,
    choice: u.closest<HTMLElement>('[data-question]')?.dataset.question,
    keep: !!u.dataset.keep,
    page: !!u.dataset.page,
    lift: u.classList.contains('wl-plot') ? Math.max(0, p.top - 64) : 0,
  }));
  const starts = readerBreaks(metrics, space);
  const extra = new Map<number, number>();
  for (const note of notes) extra.set(note.source, (extra.get(note.source) ?? 0) + 1);
  let used = 0,
    pages = 1;
  for (const [i, unit] of units.entries()) {
    const split = i > 0 && starts.has(i);
    const lift = starts.has(i) ? metrics[i].lift : 0;
    unit.style.marginTop =
      (split
        ? space - used + p.top + p.bottom + 20 + (extra.get(pages) ?? 0) * (p.height + 20)
        : 0) -
      lift +
      'px';
    if (split) pages++;
    unit.dataset.inkPage = String(pages);
    used = (split ? 0 : used) - lift;
    used += metrics[i].height;
  }
  el.style.minHeight = paperSheets(pages, notes).length * (p.height + 20) - 20 + 'px';
  return pages;
}
type PageState = { index: number; count: number; scale: number };
type ReaderControls = {
  answers?: { grade: LessonGrade; storage: string };
  page: PageState;
  onPage: (state: PageState) => void;
  zoom: number;
  setZoom: (value: number) => void;
  course: string;
  courseTitle?: string;
};
function Pages({
  paper: p,
  notebook,
  openExercise,
  practice,
  problems,
  revision,
  notes,
  lesson,
  course,
  courseTitle,
  zoom,
  page,
  onPage,
  setZoom,
}: ReaderControls & {
  paper: Paper;
  openExercise?: (index: number) => void;
  practice?: ReadingPractice;
  problems?: LocalProblem[];
  revision: number;
  notebook: Notebook;
  notes: NotePage[];
  lesson: Lesson;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [originals, setOriginals] = useState(1);
  const sheets = paperSheets(originals, notes);
  const [fit, setFit] = useState(1);
  const scale = zoom > 0 ? zoom : fit;
  const previousScale = useRef(scale);
  useEffect(() => {
    const el = ref.current!;
    return bindWordZoom(
      el.parentElement!,
      {
        getZoom: () => previousScale.current * 100,
        setZoom: (value: number) => setZoom(value / 100),
      },
      true,
    );
  }, [setZoom]);
  const resumePage = useRef(page.index);
  useLayoutEffect(() => {
    const scroller = ref.current!.parentElement!;
    const factor = scale / previousScale.current;
    if (factor !== 1) {
      scroller.scrollTop *= factor;
      scroller.scrollLeft = Math.max(
        0,
        (scroller.scrollLeft + scroller.clientWidth / 2) * factor - scroller.clientWidth / 2,
      );
      previousScale.current = scale;
    }
  }, [scale]);
  const lecture = lesson.file.name.match(/(?:lecture|lec|第)\s*0*(\d+)/i)?.[1];
  useLayoutEffect(() => {
    const el = ref.current!,
      scroller = el.parentElement!;
    const resize = new ResizeObserver(() => {
      const width = (scroller.clientWidth - 24) / p.width;
      const height = (scroller.clientHeight - 42) / p.height;
      setFit(Math.max(0.3, Math.min(1, width, zoom === -1 ? height : Infinity)));
      setOriginals(paginate(el, p, notes));
    });
    function observe() {
      resize.disconnect();
      resize.observe(scroller);
      for (const u of el.querySelectorAll('[data-unit]')) resize.observe(u);
      setOriginals(paginate(el, p, notes));
    }
    const observer = new MutationObserver((changes) => {
      // Frame labels and vector ink never add layout units.
      if (
        changes.some((change) =>
          [...change.addedNodes, ...change.removedNodes].some(
            (n) =>
              n instanceof Element &&
              (n.hasAttribute('data-unit') || n.querySelector('[data-unit]')),
          ),
        )
      )
        observe();
    });
    observer.observe(el, { childList: true, subtree: true });
    observe();
    // A reader remount (edit, then read, or a change of audience) should
    // preserve the page. Later zoom changes use the precise scroll offset.
    if (resumePage.current > 1) {
      scroller.scrollTop = (resumePage.current - 1) * (p.height + 20) * previousScale.current;
      resumePage.current = 1;
    }
    return () => {
      resize.disconnect();
      observer.disconnect();
    };
  }, [p, zoom, notes]);
  useEffect(() => {
    const el = ref.current!,
      scroller = el.parentElement!;
    function update() {
      const count = Math.max(
        1,
        Math.round((parseFloat(el.style.minHeight || '0') + 20) / (p.height + 20)),
      );
      const index = Math.min(
        count,
        Math.max(
          1,
          1 +
            Math.floor(
              (scroller.scrollTop + scroller.clientHeight * 0.36) / ((p.height + 20) * scale),
            ),
        ),
      );
      if (index !== page.index || count !== page.count || scale !== page.scale)
        onPage({ index, count, scale });
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    scroller.addEventListener('scroll', update);
    update();
    return () => {
      ro.disconnect();
      scroller.removeEventListener('scroll', update);
    };
  }, [p, onPage, page, scale]);
  return (
    <div
      ref={ref}
      className="wl-pages"
      data-mat102={p.mat102 || undefined}
      data-speed-up={!!p.layout || undefined}
      style={{
        ['--wl-step-limit' as string]: Math.max(64, p.height - p.top - p.bottom - 160) + 'px',
        width: p.width,
        zoom: scale,
        padding: [p.top, p.right, p.bottom, p.left].map((v) => v + 'px').join(' '),
        background:
          'repeating-linear-gradient(white 0 ' +
          p.height +
          'px,#edf0f4 ' +
          p.height +
          'px ' +
          (p.height + 20) +
          'px)',
      }}
    >
      {sheets.map(({ source, id }, i) => (
        <div
          className="word-ink-sheet"
          key={id || 'ink-' + source}
          data-source={source}
          data-note={id || undefined}
          style={{ top: i * (p.height + 20), height: p.height }}
        >
          <InkRegion anchor={id ? 'note:' + id : 'page:' + source} page={source}>
            {id && <span className="ink-note-label">第 {source} 页 · 演算</span>}
          </InkRegion>
        </div>
      ))}
      {p.layout &&
        sheets.map(
          ({ source, id }, index) =>
            !id && (
              <div
                key={'band-' + source}
                className="wl-sheet-art"
                style={{ top: index * (p.height + 20), height: p.height }}
              >
                {source === 1 ? (
                  <SpeedUpCover layout={p.layout!} />
                ) : (
                  <SpeedUpRunning layout={p.layout!} page={source} />
                )}
              </div>
            ),
        )}
      {!p.layout &&
        p.top >= 52 &&
        sheets.map(
          ({ id }, n) =>
            !id && (
              <div
                className="wl-running"
                key={'page-' + n}
                aria-hidden="true"
                style={{
                  top: n * (p.height + 20) + Math.min(20, p.top - 43),
                  left: p.left,
                  right: p.right,
                }}
              >
                <strong>{course}</strong>
                {courseTitle && courseTitle !== course && <span>{courseTitle}</span>}
                <em>
                  {lecture
                    ? 'LECTURE ' + lecture.padStart(2, '0')
                    : lesson.file.name.replace(/\.docx$/i, '')}
                </em>
              </div>
            ),
        )}
      {p.blocks.map(({ row, page: breakBefore, keep, index, id }) => {
        if (p.layout && index < 8)
          return index === 0 ? (
            <div key="cover" data-unit="" style={{ height: p.height - p.top - p.bottom }} />
          ) : null;
        const number = p.forRow.get(index);
        const exercise = number !== undefined ? p.exercises[number] : undefined;
        const first = exercise?.start === index;
        const item = p.source[index];
        const mode = p.reading?.get(index);
        const live = !!practice && !!openExercise && !!problems;
        const response = live ? p.responses.get(index) : undefined;
        const show = !(live && (p.replaced.has(index) || mode === 'answer')) && mode !== 'omit';
        if (!show && response === undefined) return null;
        const code = exercise && p.blocks[index].code;
        const cell = notebook.cells.find((c) => c.id === id);
        const group = number === undefined ? undefined : String(number + 1);
        const role = p.mat102 ? item.style : undefined;
        const spacing = mode === 'space' && !breakBefore;
        return (
          <Fragment key={index}>
            {show && (
              <div
                data-unit=""
                data-page={breakBefore || undefined}
                data-keep={
                  keep ||
                  first ||
                  spacing ||
                  role === 'afb' ||
                  role === 'affa' ||
                  role === '1' ||
                  undefined
                }
                data-question={group}
                data-exercise={first ? number : undefined}
                data-style={role}
                data-gap={spacing || undefined}
                className={exercise ? 'wl-static wl-exercise' : 'wl-static'}
              >
                {!spacing && (
                  <InkRegion legacy anchor={'p:' + index}>
                    {code ? (
                      <QuestionCode cell={code} />
                    ) : cell ? (
                      <PythonCell cell={cell} book={notebook} />
                    ) : (
                      <div
                        className="wl-origin"
                        ref={(el) => {
                          if (el && el.firstChild !== row) el.replaceChildren(row);
                        }}
                      />
                    )}
                  </InkRegion>
                )}
              </div>
            )}
            {response !== undefined && practice && problems && openExercise && (
              <div
                data-unit=""
                data-page={(!show && breakBefore) || undefined}
                data-question={group}
                data-exercise={!show ? response : undefined}
                data-response={response}
                className="wl-response-unit"
                tabIndex={-1}
              >
                <HandoutResponse
                  key={revision}
                  problem={problems[response]}
                  handout={practice}
                  expand={() => openExercise(response)}
                />
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
function ReaderPages({
  storage,
  scroll,
  ...props
}: Omit<ComponentProps<typeof Pages>, 'notebook'> & {
  storage?: string;
  scroll: RefObject<HTMLDivElement | null>;
}) {
  const notebook = useWordPython(props.paper.runnable, undefined, storage);
  return (
    <>
      {notebook.active && (
        <div className="word-ribbon">
          <WordRibbonStrip tab="代码">
            <PythonTools book={notebook} />
          </WordRibbonStrip>
        </div>
      )}
      <div className="wl-scroll" ref={scroll}>
        <Pages notebook={notebook} {...props} />
      </div>
    </>
  );
}

export default function LessonReader({
  lesson,
  storage,
  control,
  quote,
  fallback,
  ...controls
}: ReaderControls & {
  lesson: Lesson;
  storage?: string;
  quote: (s: string) => void;
  control: { mode: Pen | undefined; pen: (mode?: Pen) => void; syncInk?: boolean };
  fallback: ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const extra = useNotePages(storage, scroll, control.pen);
  const ink = usePaperInk(lesson.file.name, storage, { ...control, extra: extra.button });
  const [excerpt, setExcerpt] = useState('');
  useEffect(() => {
    function selection() {
      const sel = window.getSelection();
      if (
        !sel ||
        !sel.rangeCount ||
        sel.isCollapsed ||
        !scroll.current?.contains(sel.anchorNode) ||
        !scroll.current?.contains(sel.focusNode)
      ) {
        setExcerpt('');
        return;
      }
      const frag = sel.getRangeAt(0).cloneContents();
      // Copy the math source once instead of both KaTeX accessibility and display layers.
      for (const math of frag.querySelectorAll('.katex')) {
        const tex = math.querySelector('annotation')?.textContent;
        if (tex) math.replaceWith('$' + tex + '$');
      }
      for (const block of frag.querySelectorAll('[data-unit]')) block.append('\n');
      setExcerpt(frag.textContent?.trim() || '');
    }
    document.addEventListener('selectionchange', selection);
    return () => document.removeEventListener('selectionchange', selection);
  }, []);

  const { page, zoom, setZoom } = controls;
  const [paper, set] = useState<Paper>();
  const [error, fail] = useState('');
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFocus(false);
    };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [focus]);
  useEffect(() => {
    let live = true;
    void renderPaper(lesson, [controls.course, controls.courseTitle].join(' ')).then(
      (p) => {
        if (live) set(p);
      },
      () => {
        if (live) fail('此讲义暂不支持分页预览，已打开只读原稿，无法手写。');
      },
    );
    return () => {
      live = false;
    };
  }, [lesson, controls.course, controls.courseTitle]);

  const [first, open] = useState<number>();
  const [revision, refresh] = useState(0);
  const active = useRef<number>(0);
  const scope = controls.answers?.storage;
  const session = useMemo(() => {
    if (!paper?.exercises.length || !scope) return;
    const { problems, questions } = handoutProblems(paper.source, paper.exercises, controls.course);
    for (const problem of problems) problem.updatedAt = lesson.file.lastModified;
    return {
      problems,
      questions,
      ids: problems.map((p) => p.id),
      scope,
      drafts: createExamDrafts(),
      store: createHandoutStore(scope, problems, questions),
    };
  }, [paper, scope, controls.course, lesson.file]);
  const grade = controls.answers?.grade;
  const handout = useMemo(
    () =>
      session && grade
        ? {
            store: session.store,
            scope: session.scope,
            drafts: session.drafts,
            grade: (id: string, answer: Parameters<typeof gradeHandout>[1]) =>
              gradeHandout(session.questions.get(id), answer, grade),
          }
        : undefined,
    [session, grade],
  );
  const name = lesson.file.name.replace(/\.docx$/i, '');
  const launch = useMemo(
    () =>
      session && first !== undefined
        ? {
            problemIds: session.ids,
            initialProblemId: session.ids[first],
            teacherPreview: true,
            language: 'zh-CN' as const,
            title: name.toLowerCase().startsWith(controls.course.toLowerCase())
              ? name
              : controls.course + ' · ' + name,
          }
        : undefined,
    [session, controls.course, name, first],
  );
  function start(index: number) {
    active.current = index;
    open(index);
  }
  function back() {
    refresh((n) => n + 1);
    open(undefined);
    requestAnimationFrame(() => {
      const pane = scroll.current;
      const button = pane?.querySelector<HTMLElement>('[data-response="' + active.current + '"]');
      if (!button || !pane) return;
      button.focus({ preventScroll: true });
      const y = button.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      if (first !== active.current || y < 0 || y > pane.clientHeight * 0.7)
        pane.scrollTop += y - Math.min(90, pane.clientHeight * 0.16);
    });
  }
  function jump(direction: -1 | 0 | 1) {
    const pane = scroll.current;
    if (!pane) return;
    const top = pane.getBoundingClientRect().top;
    const starts = Array.from(pane.querySelectorAll<HTMLElement>('[data-exercise]'));
    const visible = starts.findIndex((el) => el.getBoundingClientRect().top > top + 12);
    let target = visible < 0 ? starts.length : visible;
    if (direction === -1) target--;
    if (
      direction === 1 &&
      target < starts.length &&
      starts[target].getBoundingClientRect().top - top < 100
    )
      target++;
    const el = starts[Math.max(0, Math.min(starts.length - 1, target))];
    if (!el) return;
    pane.scrollTop += el.getBoundingClientRect().top - top - 36;
    active.current = Number(el.dataset.exercise);
  }
  if (error)
    return (
      <>
        <div className="wl-bar" role="status">
          {error}
        </div>
        {fallback}
      </>
    );
  return (
    <>
      <div className="wl-reader" data-focus={focus || undefined} inert={!!launch}>
        <PaperInk.Provider value={ink.value}>
          {paper ? (
            <ReaderPages
              {...controls}
              openExercise={session ? start : undefined}
              practice={handout}
              problems={session?.problems}
              revision={revision}
              notes={extra.notes}
              paper={paper}
              lesson={lesson}
              storage={storage}
              scroll={scroll}
            />
          ) : (
            <div className="wl-scroll" ref={scroll}>
              <WordPending />
            </div>
          )}
        </PaperInk.Provider>
        {ink.options}
        <div className="wl-status">
          <FileText />
          <span>
            第 {page.index} 页 / 共 {page.count} 页
          </span>
          {session && (
            <div className="wl-exercises">
              <button
                type="button"
                title="上一道练习"
                aria-label="上一道练习"
                onClick={() => jump(-1)}
              >
                <ChevronUp />
              </button>
              <button type="button" title="定位当前页练习" onClick={() => jump(0)}>
                <PenLine />
                练习 {session.ids.length}
              </button>
              <button
                type="button"
                title="下一道练习"
                aria-label="下一道练习"
                onClick={() => jump(1)}
              >
                <ChevronDown />
              </button>
            </div>
          )}
          {excerpt && (
            <button
              title="引用选文到课程聊天"
              aria-label="引用到聊天"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => quote(excerpt)}
            >
              <MessageSquareQuote />问 AI
            </button>
          )}
          {ink.tools}
          <button
            title="适合页宽"
            aria-label="适合页宽"
            aria-pressed={zoom === 0}
            onClick={() => setZoom(0)}
          >
            <PanelLeft />
          </button>
          <button
            title="显示整页"
            aria-label="显示整页"
            aria-pressed={zoom === -1}
            onClick={() => setZoom(-1)}
          >
            <PageIcon />
          </button>
          <button
            title={focus ? '退出专注阅读' : '专注阅读'}
            aria-label={focus ? '退出专注阅读' : '专注阅读'}
            aria-pressed={focus}
            onClick={() => setFocus(!focus)}
          >
            {focus ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      {launch && session && handout && (
        <div className="wl-handout-practice">
          <Suspense fallback={<WordPending />}>
            <Practice
              embedded
              launch={launch}
              problems={session.problems}
              handout={handout}
              onBack={back}
              onProblemChange={(problem) => {
                active.current = session.ids.indexOf(problem.id);
              }}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
// Render only the authorized, static body. Browser print must not include the
// surrounding chat, transient reveal state, or controls from the teacher's UI.
export async function printPaper(file: File) {
  const p = await renderPaper({ file, book: { version: 1, items: [] } });
  const frame = document.createElement('iframe');
  frame.title = '打印讲义';
  frame.style.cssText =
    'position:fixed;top:0;left:-10000px;width:' + p.width + 'px;height:' + p.height + 'px;border:0';
  document.body.append(frame);
  try {
    const win = frame.contentWindow!;
    const doc = win.document;
    await ensureWordFonts(doc);
    doc.title = file.name.replace(/\.docx$/i, '');
    const style = doc.createElement('style');
    const margins = [p.top, p.right, p.bottom, p.left].map((n) => n + 'px').join(' ');
    style.textContent =
      '@page{size:' +
      p.width +
      'px ' +
      p.height +
      'px;margin:' +
      margins +
      '} body{margin:0;font:12pt/2.15 "Microsoft YaHei",sans-serif;print-color-adjust:exact}p{margin:0;break-inside:avoid}img{max-width:100%}math{font-size:inherit}';
    style.textContent += katexStyles + formulaStyles;
    doc.head.append(style);
    for (const { row, page, keep } of p.blocks) {
      if (page) row.style.breakBefore = 'page';
      if (keep) row.style.breakAfter = 'avoid';
      doc.body.append(row);
    }
    await Promise.all(Array.from(doc.images, (img) => img.decode()));
    await doc.fonts.ready;
    alignDerivations(p.blocks.map(({ row }) => row));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    win.print();
    window.setTimeout(() => frame.remove(), 120000);
  } catch {
    frame.remove();
    throw Error('无法打印，请导出 Word 后重试。');
  }
}
