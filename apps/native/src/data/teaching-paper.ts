import {
  child,
  embedPictures,
  format,
  openWord,
  property,
  props,
  sizeHandoutRuns,
} from './handout-template';
import {
  editorialSource,
  checkEditorial,
  type EditorialRequest,
  type EditorialPlan,
} from '../../../../lib/paper-editorial';
import { includeSourceLabels, arrangeSlots, decorate, explanation } from './paper-blocks';
import { handoutRole, planHandout, type Block } from './handout-layout';
import { rich } from './handout-ai';
import { endsMathLine, lessonLatex } from '../components/lesson-math';
import {
  activitySchema,
  bookSchema,
  expression,
  values,
  type ActivityBook,
  type TeachingActivity,
} from './teaching';
import { checkInvention, lessonSource, type InventRequest } from '../../../../lib/paper-invent';
import { buildScenes, type MakeRequest } from '../../../../lib/paper-build';
import { scenePNG } from './paper-canvas';
import { graphPNG } from './teaching-graph';
import { printMemoryQuestions } from './word-memory-print';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const main = 'word/document.xml';
type Paper = Awaited<ReturnType<typeof openWord>>;
export type Slot = {
  at: number;
  count: number;
  activity: TeachingActivity;
  id?: string;
  source?: string;
  review?: string;
};
export type Lesson = { file: File; book: ActivityBook };
export function paragraphText(p: Element): string {
  if (p.localName === 'oMath') {
    const expression = lessonLatex(p);
    if (!expression.trim()) return '';
    return '$' + expression + '$' + (endsMathLine(p) ? '\n' : '');
  }
  if (p.localName === 't') return p.textContent || '';
  if (p.localName === 'br') return '\n';
  return Array.from(p.children, paragraphText).join('');
}
export function paragraphs({ body }: Paper) {
  return Array.from(body.children).filter((n) => n.localName !== 'sectPr');
}
function bookmark(p: Element) {
  return Array.from(
    p.getElementsByTagNameNS(w, 'bookmarkStart'),
    (b) => b.getAttributeNS(w, 'name') || '',
  ).find((s) => /^Syn_[a-f0-9]{16}_\d+$/.test(s));
}
export function locate(paper: Paper, book: ActivityBook) {
  const nodes = paragraphs(paper);
  const marks = nodes.map(bookmark);
  const slots: Slot[] = [];
  for (const [at, name] of marks.entries()) {
    if (!name?.endsWith('_0')) continue;
    const item = book.items.find((i) => name === 'Syn_' + i.id + '_0');
    if (!item) continue;
    if (
      Array.from(
        { length: item.count },
        (_, i) => marks[at + i] === 'Syn_' + item.id + '_' + i,
      ).every(Boolean)
    )
      slots.push({ ...item, at });
  }
  return slots;
}
type Origin = { role: string; text: string; page?: number };

function editableProse(p: Element) {
  if (p.localName !== 'p' || p.namespaceURI !== w || !paragraphText(p).trim()) return false;
  return [...p.children].every(
    (n) =>
      n.namespaceURI === w &&
      (n.localName === 'pPr'
        ? !n.querySelector('sectPr,numPr,pPrChange')
        : n.localName === 'r' &&
          [...n.children].every(
            (r) =>
              r.namespaceURI === w &&
              (r.localName === 't' ||
                (r.localName === 'rPr' && !r.querySelector('vanish,vertAlign,rPrChange'))),
          )),
  );
}

// Plain-text revision only. Preserve paragraph and run properties, refuse ambiguous mixed formatting.
export async function reviseProse(
  lesson: Lesson,
  at: number,
  before: string,
  after: string,
): Promise<Lesson> {
  const paper = await openWord(lesson.file);
  const node = paragraphs(paper)[at];
  if (
    !node ||
    !editableProse(node) ||
    paragraphText(node).trim() !== before ||
    !after.trim() ||
    after.length > 3000 ||
    /[\r\n\t$]/.test(after) ||
    locate(paper, lesson.book).some((s) => at >= s.at && at < s.at + s.count)
  )
    throw Error('只支持改写一个未绑定互动的普通文本段落。原文已保留。');
  const runs = Array.from(node.getElementsByTagNameNS(w, 'r'));
  const formatting = new Set(
    runs.map((run) => {
      const style = child(run, 'rPr');
      return style ? new XMLSerializer().serializeToString(style) : '';
    }),
  );
  if (formatting.size !== 1) throw Error('段内样式不一致，请选择新增解释以保留原排版。');
  const texts = Array.from(node.getElementsByTagNameNS(w, 't'));
  if (!texts.length) throw Error('请重新选择正文。');
  texts[0].textContent = after.trim();
  for (const t of texts.slice(1)) t.remove();
  return { file: await finishPaper(paper, lesson.file), book: lesson.book };
}
export async function inspectLesson({ file, book }: Lesson, origins?: Origin[]) {
  const doc = await openWord(file);
  const slots = locate(doc, book);
  const nodes = paragraphs(doc);
  const rows = nodes.map((p, i) => {
    const available =
      p.localName === 'p' &&
      !p.querySelector(
        'drawing, pict, object, fldChar, ins, del, sectPr, hyperlink, bookmarkStart, commentRangeStart',
      ) &&
      !slots.some((s) => i >= s.at && i < s.at + s.count);
    try {
      return { text: paragraphText(p).trim(), available, prose: available && editableProse(p) };
    } catch {
      return { text: p.textContent || '', available: false };
    }
  });
  const suggestions: Slot[] = [];
  const origin = origins?.length === nodes.length ? origins : undefined;
  const text = (i: number) => origin?.[i]?.text || rows[i]?.text || '';
  const display = (i: number) => rows[i]?.available && /^\$[^$]+\$$/.test(text(i));
  const continues = (i: number) =>
    display(i) && /^\$\s*(?:=|\\(?:approx|implies|iff|overset|Rightarrow)|[<>≤≥])/.test(text(i));
  function source(at: number, count: number) {
    const pages = origin?.slice(at, at + count).flatMap((r) => (r.page ? [r.page] : [])) || [];
    return (
      '第 ' +
      (at + 1) +
      '–' +
      (at + count) +
      ' 段' +
      (pages.length
        ? ' · 原稿第 ' +
          Math.min(...pages) +
          (Math.min(...pages) !== Math.max(...pages) ? '–' + Math.max(...pages) : '') +
          ' 页'
        : '')
    );
  }
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].available) continue;
    const steps: string[] = [];
    let end = i;
    if (display(i)) {
      steps.push(text(end++));
      while (steps.length < 30) {
        if (continues(end)) steps.push(text(end++));
        else if (
          steps.length >= 2 &&
          rows[end]?.available &&
          !display(end) &&
          text(end).length < 350 &&
          text(end) &&
          continues(end + 1) &&
          !child(child(nodes[end], 'pPr'), 'pBdr')
        ) {
          steps[steps.length - 1] += ' ' + text(end++);
        } else break;
      }
    }
    if (steps.length >= 2) {
      suggestions.push({
        at: i,
        count: end - i,
        activity: { kind: 'steps', prompt: '', steps, initial: 1 },
        source: source(i, end - i),
      });
      i = end - 1;
      continue;
    }
    // The model marks the heading, not the extent of the solution. Include
    // successive formula and explanation rows up to the next topic/question.
    if (
      origin?.[i]?.role === 'answer' &&
      /^(?:Interpretation|答案|解答|Answer|Solution)[:：]?$/i.test(text(i))
    ) {
      let stop = i + 1;
      while (origin[stop]?.role === 'body' && rows[stop]?.available) stop++;
      if (stop > i + 1) {
        const lead =
          i > 0 && rows[i - 1].available && origin[i - 1].role === 'body' && !!text(i - 1);
        const at = lead ? i - 1 : i;
        const answer = origin
          .slice(i + 1, stop)
          .map((row) => row.text)
          .join('\n');
        suggestions.push({
          at,
          count: stop - at,
          source: source(at, stop - at),
          activity: {
            kind: 'answer',
            prompt: lead ? text(i - 1) : '',
            answer,
            access: 'teacher',
            lines: 2,
          },
        });
        i = stop - 1;
        continue;
      }
    }
    if (i === 0 || !rows[i - 1].available || !text(i - 1)) continue;
    const answer = /^(?:答案|解答|解|Answer|Solution)\s*[:：]\s*(.+)$/i.exec(text(i));
    const labelled =
      (origin?.[i]?.role === 'answer' ||
        /^(?:Interpretation|答案|解答|Answer|Solution)[:：]?$/i.test(text(i))) &&
      rows[i + 1]?.available &&
      !display(i + 1) &&
      text(i + 1) &&
      !child(child(nodes[i + 1], 'pPr'), 'pBdr') &&
      !child(child(nodes[i + 1], 'pPr'), 'pageBreakBefore');
    if (!answer && !labelled) continue;
    const count = answer ? 2 : 3;
    suggestions.push({
      at: i - 1,
      count,
      source: source(i - 1, count),
      activity: {
        kind: 'answer',
        prompt: text(i - 1),
        answer: answer ? answer[1] : text(i + 1),
        access: 'teacher',
        lines: 2,
      },
    });
    if (!answer) i++;
  }
  return { rows, slots, suggestions };
}
export async function finishPaper({ zip, doc }: Paper, file: File) {
  zip.file(main, new XMLSerializer().serializeToString(doc));
  const bytes = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('讲义超过 10 MB，请拆分后重试。');
  return new File([bytes], file.name, { type: file.type });
}
function mark(p: Element, id: string, index: number, num: number) {
  const start = p.ownerDocument.createElementNS(w, 'w:bookmarkStart');
  start.setAttributeNS(w, 'w:name', 'Syn_' + id + '_' + index);
  start.setAttributeNS(w, 'w:id', String(num));
  const end = p.ownerDocument.createElementNS(w, 'w:bookmarkEnd');
  end.setAttributeNS(w, 'w:id', String(num));
  child(p, 'pPr')!.after(start);
  p.append(end);
}
async function replace(
  paper: Paper,
  slot: Slot,
  mode: 'public' | 'practice' | 'teacher' | 'remove',
  id?: string,
  printOnly = false,
) {
  const { doc, zip, read, body } = paper;
  const nodes = paragraphs(paper);
  const { at, count, activity: a } = slot;
  const before = nodes[at] || child(body, 'sectPr') || null;
  const previous = nodes.slice(at, at + count);
  const created: Element[] = [];
  function line(text: string, role: Block['role'] = 'body', keep = false) {
    const p = doc.createElementNS(w, 'w:p');
    if (!rich(p, text)) throw Error('公式格式有误，请检查 $ 符号和 LaTeX。');
    const block: Block = { text, role, displayMath: /^\$[^$]+\$$/.test(text) };
    format(p, block, {
      ...planHandout([block])[0],
      before: a.kind === 'scene' ? 75 : 140,
      after: a.kind === 'scene' ? 0 : 50,
      keepLines: true,
      keepNext: keep,
      page: false,
    });
    body.insertBefore(p, before);
    created.push(p);
    return p;
  }
  // The shared DOCX must not contain even a hidden rendering of private answers.
  if (a.kind === 'scene' && a.teacherOnly && mode === 'public') {
    const p = line(' ');
    if (id) mark(p, id, 0, (crypto.getRandomValues(new Uint32Array(1))[0] % 100000000) + 1);
  } else if (mode !== 'remove') {
    if (a.kind === 'scene') line(a.title, 'label', true);
    if (!printOnly && a.prompt) for (const row of a.prompt.split('\n')) line(row, 'body', true);
    if (a.kind === 'steps')
      for (const step of a.steps) {
        const parts = /^(\$[^$]+\$)\s+(.+)$/.exec(step);
        if (parts) {
          line(parts[1], 'body', true);
          line(parts[2]);
        } else line(step);
      }
    if (a.kind === 'answer') {
      // The teacher copy replaces writing space with the worked answer.
      const lines = mode === 'teacher' ? 0 : a.lines;
      for (let i = 0; i < lines; i++) {
        const p = line(' ', 'body', i + 1 < lines);
        const edges = property(props(p), 'pBdr');
        const rule = { val: 'single', sz: 4, color: 'B7C4D2', space: 1 };
        property(edges, 'bottom', rule);
        property(edges, 'between', rule);
      }
      if (mode === 'teacher' || (mode === 'public' && a.access === 'self')) {
        line('解答', 'answer', true);
        const rows = a.answer.split('\n');
        rows.forEach((row, i) => line(row, 'body', rows.length <= 5 && i < rows.length - 1));
      }
    }
    if (a.kind === 'scene') {
      const p = line(' ', 'body', true);
      const serial = (crypto.getRandomValues(new Uint32Array(1))[0] % 100000000) + 10000;
      await embedPictures(
        zip,
        read,
        [p],
        [{ text: '', role: 'boundary', picture: await scenePNG(a, printOnly) }],
        serial,
      );
      line(a.print);
    }
    if (a.kind === 'plot') {
      line(a.motion ? '$s(t)=2t^2,\\quad 0\\le t\\le 3$' : expression(a), 'body', true);
      const p = line(' ', 'body', true);
      const serial = (crypto.getRandomValues(new Uint32Array(1))[0] % 100000000) + 10000;
      await embedPictures(
        zip,
        read,
        [p],
        [{ text: '', role: 'boundary', picture: await graphPNG(a) }],
        serial,
      );
      if (a.motion) {
        line('点 A 对应第 2 秒末，位置为 8 m。割线趋近切线时，平均速度趋近瞬时速度。');
        line('$v(2)=\\lim_{t\\to 2}\\frac{s(t)-s(2)}{t-2}=8\\,\\mathrm{m/s}$');
      } else line(values(a, a.point, a.h));
    }
    if (previous.length && child(child(previous[0], 'pPr'), 'pageBreakBefore'))
      property(props(created[0]), 'pageBreakBefore');
    if (id) {
      const serial = (crypto.getRandomValues(new Uint32Array(1))[0] % 100000000) + 1;
      created.forEach((p, i) => mark(p, id, i, serial + i));
    }
  }
  previous.forEach((p) => p.remove());
  return created.length;
}
export function serializeBook(book: ActivityBook) {
  if (
    !book.items.length &&
    !book.choices?.length &&
    !book.fills?.length &&
    !book.cells?.length &&
    !book.report
  )
    return undefined;
  const raw = JSON.stringify(bookSchema.parse(book));
  if (new TextEncoder().encode(raw).length > 200000) throw Error('互动内容过多，请拆分讲义。');
  return raw;
}
export async function revise(
  lesson: Lesson,
  slot: Slot,
  action: 'apply' | 'static' | 'remove' = 'apply',
): Promise<Lesson> {
  const paper = await openWord(lesson.file);
  const nodes = paragraphs(paper);
  const slots = locate(paper, lesson.book);
  const { at, count } = slot;
  if (
    at < 0 ||
    at + count > nodes.length ||
    slots.some((s) => s.id !== slot.id && at < s.at + s.count && (at + count > s.at || at > s.at))
  )
    throw Error('请在完整段落之间插入。');
  if (slot.id && !slots.some((s) => s.id === slot.id && s.at === slot.at && s.count === slot.count))
    throw Error('互动位置已变化。');
  if (!slot.id && count) {
    const rows = (await inspectLesson(lesson)).rows.slice(at, at + count);
    if (rows.some((row) => !row.available)) throw Error('仅可替换普通文字和公式段落。');
  }
  const items = lesson.book.items.filter((i) => i.id !== slot.id);
  if (action === 'static') {
    for (const p of nodes.slice(at, at + count))
      for (const el of Array.from(p.getElementsByTagNameNS(w, 'bookmarkStart'))) {
        if (!el.getAttributeNS(w, 'name')?.startsWith('Syn_' + slot.id + '_')) continue;
        for (const end of Array.from(p.getElementsByTagNameNS(w, 'bookmarkEnd')))
          if (el.getAttributeNS(w, 'id') === end.getAttributeNS(w, 'id')) end.remove();
        el.remove();
      }
  } else {
    const id = slot.id || crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    if (action === 'apply' && !activitySchema.safeParse(slot.activity).success)
      throw Error('请检查题干、步骤、公式及参数范围。');
    const size = await replace(paper, slot, action === 'remove' ? 'remove' : 'public', id);
    if (action === 'apply') items.push({ id, count: size, activity: slot.activity });
  }
  const book: ActivityBook = { ...lesson.book, items };
  serializeBook(book);
  return { file: await finishPaper(paper, lesson.file), book };
}
export async function exportLesson(lesson: Lesson, mode: 'practice' | 'teacher' | 'reading') {
  const paper = await openWord(lesson.file);
  if (mode !== 'reading') {
    const slots = locate(paper, lesson.book);
    if (slots.length !== lesson.book.items.length)
      throw Error('部分互动位置已变化，请先核对讲义。');
    for (const slot of slots.reverse())
      if (slot.activity.kind === 'answer') await replace(paper, slot, mode);
      else if (slot.activity.kind === 'scene' && slot.activity.teacherOnly)
        await replace(paper, slot, mode === 'teacher' ? 'teacher' : 'remove');
    if (lesson.book.fills?.some((q) => q.kind === 'memory'))
      await printMemoryQuestions(paragraphs(paper), lesson.book, mode, paper);
  }
  // Old lessons can still carry larger titles and implicit equation sizes.
  // Only update this copy. The original download keeps the uploaded bytes.
  sizeHandoutRuns(paper.body);
  for (const path of ['word/syntara-header.xml', 'word/syntara-footer.xml']) {
    if (!paper.zip.file(path)) continue;
    const part = await paper.read(path);
    sizeHandoutRuns(part.documentElement);
    paper.zip.file(path, new XMLSerializer().serializeToString(part));
  }
  return finishPaper(paper, lesson.file);
}

// The designer sees only teaching material. Solution isolation stays local,
// independent of whether the model proposes an interaction for the chapter.
type Design = {
  faithful?: boolean;
  illustrate?: boolean;
  authored?: Pick<
    ReturnType<typeof import('../../../../lib/paper-rebuild').compileManuscript>,
    'plan' | 'answers'
  >;
  request: (input: InventRequest | MakeRequest | EditorialRequest) => Promise<unknown>;
  signal: AbortSignal;
  progress: (text: string) => void;
  pages?: string[];
  figures?: Map<number, string>;
};
async function planLesson(
  info: Awaited<ReturnType<typeof inspectLesson>>,
  origins: Origin[] | undefined,
  book: ActivityBook,
  design: Design,
  planBlocks: EditorialPlan,
) {
  const { rows, suggestions } = info;
  const source = origins?.length === rows.length ? origins : undefined;
  const input = lessonSource(
    rows.map((row, id) => ({ id, page: source?.[id]?.page, text: source?.[id]?.text ?? row.text })),
    design.pages,
  );
  const { signal, request, progress } = design;
  signal.throwIfAborted();
  input.printOnly = true;
  progress('AI 正在设计可打印的 Word 插图…');
  const plan = checkInvention(input, await request(input));
  signal.throwIfAborted();
  const location = (at: number) =>
    input.rows[at].page ? '原稿第 ' + input.rows[at].page + ' 页' : '原稿第 ' + (at + 1) + ' 段';
  const describe = ({ at, text }: { at: number; text: string }) => location(at) + ' · ' + text;
  const checks = plan.checks.map(describe);
  book.report = { outline: plan.outline.map(describe), checks };
  const figures = new Map<number, string>();
  for (const idea of plan.ideas) {
    // Use only an actual nearby figure, never a guessed reconstruction.
    for (let i = idea.at; i >= 0 && source; i--) {
      if (i !== idea.at && ['title', 'section'].includes(source[i].role)) break;
      const png = design.figures?.get(i);
      if (png) {
        if ((source[idea.at].page ?? 0) - (source[i].page ?? 0) <= 2) figures.set(idea.at, png);
        break;
      }
    }
  }
  const made = await buildScenes(input, plan, request, progress, figures, signal);
  const selected = [...suggestions];
  // A worked solution should have room for at least its original line count.
  for (const { activity } of selected) {
    if (activity.kind === 'answer')
      activity.lines = Math.max(
        activity.lines,
        Math.min(10, activity.answer.split('\n').length + 1),
      );
  }
  for (const { idea, scene } of made) {
    if (!scene) {
      checks.push(location(idea.at) + ' · 「' + idea.title + '」制作未完成，保留原文。');
      continue;
    }
    if (
      (design.authored &&
        planBlocks.blocks.some(
          (b) => b.kind === 'question' && idea.at >= b.start && idea.at <= b.end,
        )) ||
      suggestions.some(
        (s) => s.activity.kind === 'answer' && s.at <= idea.at && idea.at < s.at + s.count,
      )
    )
      scene.teacherOnly = true;
    // Insert only at a complete unit boundary, never between a statement and its equation.
    const unit = planBlocks.blocks.find((b) => idea.at >= b.start && idea.at <= b.end);
    let at = (unit?.end ?? idea.at) + 1;
    while (
      !design.authored &&
      !scene.playback &&
      source &&
      at < source.length &&
      !['title', 'section', 'question'].includes(source[at].role)
    )
      at++;
    for (const slot of suggestions)
      if (at > slot.at && at < slot.at + slot.count) at = slot.at + slot.count;
    selected.push({
      at,
      count: 0,
      activity: scene,
      source: (location(idea.at) + ' · ' + idea.title + ' · ' + idea.why).slice(0, 120),
    });
  }
  return selected.sort((a, b) => a.at - b.at || a.count - b.count);
}

export async function prepareLesson(
  file: File,
  origins?: Origin[],
  design?: Design,
): Promise<Lesson> {
  const book: ActivityBook = { version: 1, items: [] };
  const lesson = { file, book };
  const info = await inspectLesson(lesson, origins);
  const paper = await openWord(file);
  const nodes = paragraphs(paper);
  const source =
    origins?.length === info.rows.length
      ? origins
      : info.rows.map(({ text, available }, i) => ({
          text,
          role: available ? handoutRole(text, '', i === 0) : 'boundary',
        }));
  let plan: EditorialPlan = { focus: '', blocks: [] };
  let warning = false;
  if (design?.authored) {
    plan = design.authored.plan;
    // Only explicit question slots carry answers in a new manuscript. Ignore
    // heuristics like “Solution” in examples and never send keys for illustration.
    info.suggestions.length = 0;
    for (const { at, title, answer } of design.authored.answers) {
      info.suggestions.push({
        at,
        count: 0,
        source: title,
        activity: {
          kind: 'answer',
          access: 'teacher',
          prompt: '',
          answer,
          lines: Math.min(10, Math.max(3, answer.split('\n').length + 1)),
        },
      });
    }
  } else if (design) {
    design.signal.throwIfAborted();
    design.progress('AI 正在编排概念、问题和推导依据…');
    try {
      const input = editorialSource(source);
      plan = checkEditorial(input, await design.request(input));
      if (design.faithful)
        plan = { focus: '', blocks: plan.blocks.map((b) => ({ ...b, lead: '', reasons: [] })) };
    } catch {
      design.signal.throwIfAborted();
      warning = true;
    }
    design.signal.throwIfAborted();
  }
  plan = includeSourceLabels(source, plan);
  const notes = arrangeSlots(
    source,
    plan,
    info.suggestions,
    info.rows.map((r) => r.available),
  );
  let suggestions = info.suggestions;
  // The DOCX already contains the full derivation. Only keep private answer
  // keys outside the document for the teacher's separate export.
  if (design?.illustrate) {
    try {
      suggestions = await planLesson(info, origins, book, design, plan);
    } catch {
      design.signal.throwIfAborted();
      book.report = { outline: [], checks: ['静态插图未完成，已保留本讲正文与作答区。'] };
    }
  }
  suggestions = suggestions.filter(
    ({ activity: a }) =>
      a.kind === 'answer' || a.kind === 'steps' || (a.kind === 'scene' && !a.teacherOnly),
  );
  suggestions.sort((a, b) => a.at - b.at || a.count - b.count);
  if (warning)
    (book.report ??= { outline: [], checks: [] }).checks.push(
      '整讲编排未完成，请检查概念框、问题和推导。',
    );
  if (!suggestions.length && !plan.blocks.length && !plan.focus) return lesson;
  const placed: Slot[] = [];
  let boundary = nodes.length;
  for (const slot of suggestions.reverse()) {
    if (slot.at + slot.count > boundary) continue;
    if (!activitySchema.safeParse(slot.activity).success) {
      if (slot.activity.kind === 'answer') throw Error('解答过长，请按章节拆分后审核。');
      continue;
    }
    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    let count = slot.count;
    if (slot.activity.kind === 'scene') {
      await replace(paper, slot, 'public', undefined, true);
      continue;
    }
    if (slot.activity.kind !== 'steps') {
      count = await replace(paper, slot, 'public', id);
    } else {
      const stepNodes: Element[] = [];
      nodes.slice(slot.at, slot.at + count).forEach((node, i) => {
        stepNodes.push(node);
        const reason = notes.get(slot.at + i);
        const why = reason && explanation(node, reason);
        if (why) {
          node.after(why);
          stepNodes.push(why);
        }
      });
      count = stepNodes.length;
      // Keep a short argument intact in Word too. In a longer calculation,
      // start the final group at a complete equation, not its last result.
      const annotated = plan.blocks.some(
        (b) => b.kind === 'derivation' && b.start <= slot.at && b.end >= slot.at,
      );
      stepNodes.forEach((node, i) => {
        const pr = props(node);
        if (annotated && i < count - 1) {
          if (count <= 8 || i >= count - 5 || !node.getElementsByTagNameNS('*', 'oMath').length)
            property(pr, 'keepNext');
          else if (i === count - 6) child(pr, 'keepNext')?.remove();
        }
      });
    }
    placed.push(slot);
    if (slot.activity.kind === 'answer') book.items.unshift({ id, count, activity: slot.activity });
    boundary = slot.at;
  }
  decorate(nodes, source, plan, notes, placed);
  serializeBook(book);
  if (locate(paper, book).length !== book.items.length)
    throw Error('部分解答未能定位，已保留原稿。');
  return { book, file: await finishPaper(paper, file) };
}

// A whole copied group receives independent identity. Partial copies, broken
// ranges and edits inside an activity must never silently replace the lesson.
export async function reconcileEdit(lesson: Lesson, file: File): Promise<Lesson> {
  const src = await openWord(lesson.file),
    edited = await openWord(file);
  const before = locate(src, lesson.book),
    after = locate(edited, lesson.book);
  const nodes = paragraphs(edited),
    original = paragraphs(src);
  const items: ActivityBook['items'] = [];
  const covered = new Set<Element>();
  const text = (p: Element) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (el) => el.textContent)
      .join('')
      .replace(/[\s\u2061]/g, '');
  for (const entry of lesson.book.items) {
    const prior = before.find((s) => s.id === entry.id);
    const copies = after.filter((s) => s.id === entry.id);
    if (!prior || !copies.length) throw Error('互动段落不完整。请撤销修改，或先还原为静态内容。');
    for (const [index, s] of copies.entries()) {
      const id = index ? crypto.randomUUID().replaceAll('-', '').slice(0, 16) : entry.id;
      const serial = (crypto.getRandomValues(new Uint32Array(1))[0] % 100000000) + 1;
      for (let j = 0; j < s.count; j++) {
        const p = nodes[s.at + j];
        if (text(p) !== text(original[prior.at + j]))
          throw Error('请从「课堂互动」修改题目或公式，避免与授课版不一致。');
        covered.add(p);
        if (index) {
          const start = Array.from(p.getElementsByTagNameNS(w, 'bookmarkStart')).find(
            (b) => b.getAttributeNS(w, 'name') === bookmark(p),
          )!;
          const end = Array.from(p.getElementsByTagNameNS(w, 'bookmarkEnd')).find(
            (b) => b.getAttributeNS(w, 'id') === start.getAttributeNS(w, 'id'),
          );
          if (!end) throw Error('请复制完整的互动段落。');
          start.setAttributeNS(w, 'w:name', 'Syn_' + id + '_' + j);
          for (const el of [start, end]) el.setAttributeNS(w, 'w:id', String(serial + j));
        }
      }
      items.push({ ...entry, id });
    }
  }
  if (
    nodes.some(
      (p) =>
        bookmark(p) &&
        !covered.has(p) &&
        lesson.book.items.some((item) => bookmark(p)?.startsWith('Syn_' + item.id + '_')),
    )
  )
    throw Error('请复制完整的互动段落。');
  return {
    book: { ...lesson.book, items },
    file: items.length === lesson.book.items.length ? file : await finishPaper(edited, file),
  };
}
