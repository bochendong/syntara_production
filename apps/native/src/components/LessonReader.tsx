import { ReadingPaper, type ReadingControls } from './handout/ReadingPaper';
import { PythonCell, QuestionCode } from './WordPython';
import ReaderRibbon, { type ReaderHeader, type ReaderTarget } from './ReaderRibbon';
import type { WordCell } from '../../../../lib/teaching-activity';
import { useWordPython, type Notebook } from './useWordPython';
import {
  gradeHandout,
  type HandoutPractice,
  speedUpCourse,
  handoutProblems,
  lessonExercises,
  type LessonGrade,
  type LessonRow,
} from '../data/handout-exam';
import { readPracticeMap } from '../data/handout-practice-map';
import { mat102Reading, practiceSpace, wordCrop } from '../data/mat102-reading';
import { HandoutResponse } from './handout/HandoutResponse';
import { HandoutParts } from './handout/HandoutParts';
import { pythonListings, pythonParagraph, renderPythonListing } from './handout/printed-python';
import { preparePromptFigures } from './handout/prompt-figures';
import { formatHandoutNotation } from './handout/handout-notation';
import { correctHandoutSymbols } from './handout/handout-symbols';
import { ProblemRichText } from './problem-bank/problem-rich-text';
import { restoreSubtitleRuns, speedUpPages } from './handout/SpeedUpPages';
import type { LocalProblem } from '../domain/models';
import { createHandoutStore } from '../data/handout-practice-store';
import { choiceRanges, paragraphKey } from '../data/choice-rows';
import { WordPending } from './WordOpening';
import { ensureWordFonts } from '../data/word-fonts';
import {
  Fragment,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
  type RefObject,
} from 'react';
import { renderAsync } from 'docx-preview';
import { useNotePages } from './NotePages';
import { type NotePage, type Pen } from '../data/paper-ink';
import { authoredAnswerSpace, readingParagraphs } from '../data/handout-layout';
import { openWord, child } from '../data/handout-template';
import { paragraphs, paragraphText, type Lesson } from '../data/teaching-paper';
import { InkRegion } from './InkRegion';
import { PaperInk, usePaperInk } from './PaperInk';
import './word-lesson.css';
import './lesson-math.css';
import { typesetParagraph } from './lesson-math';
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function boldLabel(paragraph: Element) {
  const runs = Array.from(paragraph.children).filter(
    (run) => run.namespaceURI === w && run.localName === 'r' && run.textContent?.trim(),
  );
  return (
    runs.length > 0 &&
    runs.every((run) => {
      const bold = child(child(run, 'rPr'), 'b');
      return bold && !/^(?:0|false|off)$/i.test(bold.getAttributeNS(w, 'val') ?? '');
    })
  );
}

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
  const map = await readPracticeMap(paper, nodes);
  const speedUp = !!map || !!speedUpCourse(course);
  const python = (map?.course ?? speedUpCourse(course)) === 'CSC108';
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
    // Older Word questions have no preset. Their live Auto frame also
    // replaces the empty paragraph originally used as an end marker.
    [...(lesson.book.choices ?? []), ...(lesson.book.fills ?? [])].map((q) => ({
      ...q,
      answerSize: q.answerSize ?? 'auto',
    })),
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
    const style = child(pr, 'pStyle')?.getAttributeNS(w, 'val') ?? '';
    const pageBreak = child(pr, 'pageBreakBefore');
    const page =
      (!!pageBreak && !['0', 'false', 'off'].includes(pageBreak.getAttributeNS(w, 'val') ?? '')) ||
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
        // The Chinese body font gives a curly apostrophe a full character
        // of space. Keep isolated English contractions in a Latin font.
        if (
          speedUp &&
          elem.localName === 'span' &&
          /^[A-Za-z]+’[A-Za-z]+$/.test(elem.textContent ?? '')
        )
          elem.style.fontFamily = 'Arial, sans-serif';
        for (const prop of Array.from(elem.style))
          if (
            /url\(|var\(/i.test(elem.style.getPropertyValue(prop)) ||
            /position|transform|z-index|float/.test(prop)
          )
            elem.style.removeProperty(prop);
      }
      if (speedUp && elem instanceof HTMLImageElement && elem.parentElement?.localName === 'div') {
        const crop = wordCrop(elem.style.clipPath);
        if (crop) {
          elem.parentElement.style.overflow = 'hidden';
          elem.style.transformOrigin = 'top left';
          elem.style.transform = crop;
          elem.dataset.cropped = 'true';
        }
      }
    }
    if (p.localName === 'p') {
      const spacing = child(pr, 'spacing');
      const lh = Number(spacing?.getAttributeNS(w, 'line'));
      if (lh && spacing?.getAttributeNS(w, 'lineRule') === 'atLeast') {
        row.style.lineHeight = lh / 15 + 'px';
        if (speedUp && lh <= 345) {
          row.style.setProperty('--wl-code-line', Math.max(1.35, lh / 240) + 'em');
          row.style.paddingBlock = '0';
        }
      }
      if (!row.textContent?.trim() && !row.querySelector('img,math'))
        row.style.minHeight = (lh || 516) / 15 + 'px';
      if (speedUp && (style === '1' || style === 'SyntaraSubtitle')) restoreSubtitleRuns(p, row);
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
      python: python && !code ? pythonParagraph(p) : undefined,
      style,
      list: !!child(pr, 'numPr'),
      table: p.localName === 'tbl',
      tableAnchor: p.localName === 'tbl' ? map?.anchors[i] : undefined,
    });
  }
  if (map) await correctHandoutSymbols(map, nodes, source, rows);
  const exercises = lessonExercises(source, ranges, map?.course ?? course, map?.exercises);
  await preparePromptFigures(exercises, source, rows);
  if (map) formatHandoutNotation(map.course, source, exercises, rows);
  const layout = speedUp ? await speedUpPages(paper) : undefined;
  const reading = speedUp ? mat102Reading(source, exercises) : undefined;
  const responses = new Map<number, number>();
  const replaced = speedUp
    ? practiceSpace(source, exercises)
    : authoredAnswerSpace(source, exercises);
  const forRow = new Map<number, number>();
  exercises.forEach(
    ({ start, end, options, q, mapped, answer, grid, program, omitRows, keepPrompt }, i) => {
      for (const row of omitRows ?? []) {
        if (row >= start && row < end) replaced.add(row);
      }
      if (mapped) {
        // Rows left blank by the author for pen-and-paper answers are
        // replaced by the live response, even without a printed solution.
        const stop = answer?.[0] ?? exercises[i + 1]?.start ?? source.length;
        for (let j = end; j < stop; j++) {
          const row = source[j];
          if (
            row.picture ||
            row.table ||
            row.code ||
            !/^(?:(?:answer|solution|答案|解答|解析)\s*[:：]?)?$/i.test(row.text.trim())
          )
            break;
          replaced.add(j);
        }
      }
      if (mapped && answer) {
        for (let j = answer[0]; j < answer[1]; j++) replaced.add(j);
      }
      for (let j = start; j < end; j++) forRow.set(j, i);
      // The Word controls render options and the entire inline fill template.
      // Keep surrounding paragraphs in their original Word and ink positions.
      const at =
        !keepPrompt && (grid || (q && 'fields' in q))
          ? start
          : (program?.first ?? options?.[0] ?? end);
      let tail = Math.max(start, at - 1);
      while (tail > start && (reading?.has(tail) || replaced.has(tail))) tail--;
      // A blank line between the stem and A belongs inside the response.
      for (let j = Math.min(at, tail + 1); j < end; j++) replaced.add(j);
      responses.set(tail, i);
    },
  );
  if (reading && python) {
    const lines = blocks.map(({ index, code }) => {
      if (code || replaced.has(index) || reading.get(index) === 'answer') return;
      return source[index].python;
    });
    const breakBefore = (i: number) => blocks[i].page || forRow.get(i) !== forRow.get(i - 1);
    for (const { start, code } of pythonListings(lines, breakBefore)) {
      renderPythonListing(rows.slice(start, start + code.length), code);
      // The paginator already groups each exercise when it fits. In longer
      // prompts allow breaks between paragraphs, in examples between methods.
      for (let i = 0; i < code.length; i++) {
        reading.delete(start + i);
        if (i + 1 === code.length) break;
        if (!code[i].trim() && (forRow.has(start) || /^\s*(?:class|def)\s/.test(code[i + 1])))
          continue;
        blocks[start + i].keep = true;
      }
    }
  }
  // An example inside a question must never enter a batch Python run.
  const runnable = blocks.flatMap((b) => (b.code && !forRow.has(b.index) ? [b.code] : []));
  const prose = speedUp
    ? readingParagraphs(
        blocks.map(({ index, row, keep }) => {
          if (forRow.has(index) || replaced.has(index) || reading?.get(index) === 'answer') return;
          const spacing = child(child(nodes[index], 'pPr'), 'spacing');
          const { style, text } = source[index];
          return {
            style,
            text,
            keep,
            bold: (style === 'aff1' || style === 'SyntaraDefinition') && boldLabel(nodes[index]),
            equation: row.classList.contains('wl-equation'),
            gap: reading?.has(index) ?? false,
            before: Number(spacing?.getAttributeNS(w, 'before')) || 0,
            after: Number(spacing?.getAttributeNS(w, 'after')) || 0,
          };
        }),
      )
    : undefined;
  return {
    runnable,
    blocks,
    source,
    subject: map?.course ?? speedUpCourse(course),
    exercises,
    forRow,
    layout,
    reading,
    prose,
    responses,
    replaced,
    speedUp,
    width,
    height,
    left,
    right,
    top,
    bottom,
  };
}
type Paper = Awaited<ReturnType<typeof renderPaper>>;
type ReaderControls = ReadingControls & { answers?: { grade: LessonGrade; storage: string } };
function Pages({
  refreshPageRef,
  targetTools,
  paper: p,
  notebook,
  practice,
  problems,
  notes,
  lesson,
  course,
  courseTitle,
  zoom,
  page,
  onPage,
  setZoom,
}: ReaderControls & {
  refreshPageRef: RefObject<(() => void) | null>;
  targetTools?: ReaderTarget;
  paper: Paper;
  practice?: HandoutPractice;
  problems?: LocalProblem[];
  notebook: Notebook;
  notes: NotePage[];
  lesson: Lesson;
}) {
  return (
    <ReadingPaper
      paper={p}
      filename={lesson.file.name}
      {...{ refreshPageRef, notes, course, courseTitle, zoom, page, onPage, setZoom }}
    >
      {p.blocks.map(({ row, page: breakBefore, keep, index, id }) => {
        if (p.layout?.cover && index < 8)
          return index === 0 ? (
            <div key="cover" data-unit="" style={{ height: p.height - p.top - p.bottom }} />
          ) : null;
        const number = p.forRow.get(index);
        const exercise = number !== undefined ? p.exercises[number] : undefined;
        const first = exercise?.start === index;
        const item = p.source[index];
        const mode = p.reading?.get(index);
        const live = !!practice && !!problems;
        if (live && number !== undefined && exercise?.multipart) {
          const printed = exercise.multipart;
          const from = printed.firstPartRow ?? exercise.end - 1;
          if (index > from) return null;
          if (index === from)
            return (
              <HandoutParts
                key={index}
                index={number}
                problem={problems[number]}
                targetTools={targetTools?.index === number ? targetTools : undefined}
                handout={practice}
                printed={printed}
                blocks={p.blocks}
                row={index}
                image={row.querySelector('img') ?? undefined}
                first={first}
                pageBreak={breakBefore}
              />
            );
        }
        const response = live ? p.responses.get(index) : undefined;
        const show = !(live && (p.replaced.has(index) || mode === 'answer')) && mode !== 'omit';
        if (!show && response === undefined) return null;
        const code = exercise && p.blocks[index].code;
        const cell = notebook.cells.find((c) => c.id === id);
        const group = number === undefined ? undefined : String(number + 1);
        const role = p.speedUp ? item.style : undefined;
        const paragraph = p.prose?.[index];
        const spacing = mode === 'space' && !breakBefore;
        return (
          <Fragment key={index}>
            {show && (
              <div
                data-unit=""
                data-page={breakBefore || (p.layout && paragraph?.first) || undefined}
                data-prose={paragraph?.role}
                style={paragraph?.inset ? { paddingTop: paragraph.inset } : undefined}
                data-keep={
                  keep ||
                  paragraph?.keep ||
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
            {response !== undefined && exercise?.inlineChoices?.promptSuffix && (
              <div
                className="wl-static wl-exercise"
                data-unit=""
                data-question={group}
                data-keep=""
              >
                <ProblemRichText content={exercise.inlineChoices.promptSuffix} />
              </div>
            )}
            {response !== undefined && practice && problems && (
              <div
                data-question={group}
                data-exercise={!show ? response : undefined}
                data-response={response}
                className="wl-response-unit"
                tabIndex={-1}
              >
                <HandoutResponse
                  targetTools={targetTools?.index === response ? targetTools : undefined}
                  problem={problems[response]}
                  pageBreak={!show && breakBefore}
                  handout={practice}
                />
              </div>
            )}
          </Fragment>
        );
      })}
    </ReadingPaper>
  );
}
function ReaderPages({
  ribbon,
  storage,
  scroll,
  ...props
}: Omit<ComponentProps<typeof Pages>, 'notebook'> & {
  ribbon: (notebook: Notebook) => ReactNode;
  storage?: string;
  scroll: RefObject<HTMLDivElement | null>;
}) {
  const notebook = useWordPython(props.paper.runnable, undefined, storage);
  return (
    <>
      {ribbon(notebook)}
      <div className="wl-scroll" ref={scroll}>
        <Pages notebook={notebook} {...props} />
      </div>
    </>
  );
}

export default function LessonReader({
  header,
  lesson,
  storage,
  control,
  quote,
  fallback,
  ...controls
}: ReaderControls & {
  header?: ReaderHeader;
  lesson: Lesson;
  storage?: string;
  quote: (s: string) => void;
  control: { mode: Pen | undefined; pen: (mode?: Pen) => void; syncInk?: boolean };
  fallback: ReactNode;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const refreshPageRef = useRef<(() => void) | null>(null);
  const [targetTools, setTarget] = useState<ReaderTarget>();
  const [focus, setFocus] = useState(false);
  const extra = useNotePages(storage, scroll, control.pen);
  const ink = usePaperInk(lesson.file.name, storage, {
    ...control,
    ribbon: true,
    extra: extra.button,
  });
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

  const scope = controls.answers?.storage;
  const session = useMemo(() => {
    if (!paper?.exercises.length || !scope) return;
    const { problems, questions } = handoutProblems(
      paper.source,
      paper.exercises,
      controls.course,
      paper.subject,
    );
    for (const problem of problems) problem.updatedAt = lesson.file.lastModified;
    return {
      problems,
      questions,
      store: createHandoutStore(scope, problems, questions),
    };
  }, [paper, scope, lesson.file, controls.course]);
  const grade = controls.answers?.grade;
  const handout = useMemo(
    () =>
      session && grade
        ? {
            store: session.store,
            grade: (id: string, answer: Parameters<typeof gradeHandout>[1]) =>
              gradeHandout(
                session.questions.get(id),
                answer,
                grade,
                session.problems.find((problem) => problem.id === id),
              ),
          }
        : undefined,
    [session, grade],
  );
  function ribbon(notebook?: Notebook) {
    return (
      <ReaderRibbon
        focus={focus}
        setFocus={setFocus}
        onNavigate={() => refreshPageRef.current?.()}
        setTarget={setTarget}
        header={header}
        page={page}
        zoom={zoom}
        setZoom={setZoom}
        scroll={scroll}
        problems={session?.problems}
        practice={handout}
        excerpt={excerpt}
        quote={quote}
        notebook={notebook}
        writing={!!control.mode}
        pen={control.pen}
        inkReady={ink.value.ready}
        tools={
          <>
            {ink.tools}
            {ink.options}
          </>
        }
      />
    );
  }

  if (error)
    return (
      <>
        {ribbon()}
        <div className="wl-bar" role="status">
          {error}
        </div>
        {fallback}
      </>
    );
  return (
    <div
      className="wl-reader"
      tabIndex={focus ? -1 : undefined}
      onKeyDown={(event) => {
        if (!focus || event.key !== 'Escape' || event.defaultPrevented) return;
        if (event.target instanceof Element && event.target.closest('dialog, [role="menu"]'))
          return;
        event.preventDefault();
        event.stopPropagation();
        setFocus(false);
      }}
    >
      <PaperInk.Provider value={ink.value}>
        {paper ? (
          <ReaderPages
            {...controls}
            refreshPageRef={refreshPageRef}
            targetTools={targetTools}
            practice={handout}
            problems={session?.problems}
            notes={extra.notes}
            paper={paper}
            lesson={lesson}
            storage={storage}
            scroll={scroll}
            ribbon={ribbon}
          />
        ) : (
          <>
            {ribbon()}
            <div className="wl-scroll" ref={scroll}>
              <WordPending />
            </div>
          </>
        )}
      </PaperInk.Provider>
    </div>
  );
}
