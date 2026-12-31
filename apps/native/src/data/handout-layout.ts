import type { WordAnswerSize } from '../../../../lib/word-answer-size';
import type { LessonExercise, LessonRow } from './handout-exam';

// Word uses twips for paragraph dimensions, half points for font sizes.
// Letter, 468 pt of text per line and 642 pt of usable page height.
export const handoutPage = {
  width: 12240,
  height: 15840,
  left: 1512,
  right: 1368,
  top: 1500,
  bottom: 1500,
};
export const bodyLine = 516;
export const codeLine = 270;

export type HandoutRole =
  | 'title'
  | 'section'
  | 'definition'
  | 'label'
  | 'question'
  | 'answer'
  | 'code'
  | 'body'
  | 'boundary';
export type Block = {
  role: HandoutRole;
  text: string;
  explicitBreak?: boolean;
  displayMath?: boolean;
};

export function handoutRole(
  text: string,
  style: string,
  first: boolean,
  mono = false,
): HandoutRole {
  if (!text) return 'boundary';
  if (/^(title|标题|heading\s*1|标题\s*1|SyntaraLessonTitle|速成大标题)$/i.test(style))
    return 'title';
  if (/^(subtitle|副标题|heading\s*2|标题\s*2|速成知识点标题|SyntaraTopic)$/i.test(style))
    return 'section';
  if (/^(?:exercises|课后练习|习题|综合练习)$/i.test(text)) return 'section';
  if (/^(?:code|source code|代码|preformatted text)$/i.test(style) || mono) return 'code';
  if (
    /^(?:【?(?:例题|示例|例子|例|练习题?|问题)|q(?=[:：])|examples?\b|exercises?\b|questions?\b)(?:】|[\s:：.、\d]|$)/i.test(
      text,
    )
  )
    return 'question';
  if (
    /^(?:【?(?:答案|解答|解析|解|证明)|answers?\b|solutions?\b|proof\b)(?:】|[\s:：.、\d]|$)/i.test(
      text,
    )
  )
    return 'answer';
  if (
    /^(?:【?(?:定义|总结|概念|知识点|定理|引理|推论|命题)|(?:definition|theorem|lemma|corollary|proposition)\b|summary\b)(?:】|[\s:：.、\d]|$)/i.test(
      text,
    ) ||
    /^(?:heading\s*[3-9]|标题\s*[3-9]|速成定义|SyntaraDefinition)$/i.test(style)
  )
    return 'definition';
  if (
    /^(?:注|注意|提示|说明|notes?\b|tips?\b)(?:[\s:：]|$)/i.test(text) ||
    /^(?:速成小标题|SyntaraSubtitle)$/i.test(style)
  )
    return 'label';
  if (/^第[一二三四五六七八九十百\d]+[章讲]/.test(text)) return 'title';
  if (/^(?:[一二三四五六七八九十]+、|第[一二三四五六七八九十\d]+节)/.test(text)) return 'section';
  if (
    /^(?:>>> |def \w+\(|class \w+[:(]|print\(|return |from \w+ import |import \w+$|[a-z_]\w*\s*=(?!=))/i.test(
      text,
    )
  )
    return 'code';
  if (first && text.length <= 64 && !/[。.!?！？；;：:]$/.test(text)) return 'title';
  return 'body';
}

function estimate({ text, role }: Block) {
  const code = role === 'code';
  let lines = 0;
  for (const row of text.split('\n')) {
    const units = row.replace(/[^\x00-\x7f]/g, 'xx').length;
    lines += Math.max(1, Math.ceil(units / (code ? 84 : 74)));
  }
  return lines * (code ? codeLine : bodyLine);
}
const capacity = handoutPage.height - handoutPage.top - handoutPage.bottom;
const major = (role: HandoutRole) => role === 'title' || role === 'section';

// Let the typesetter fit real lines. Estimates only bound keep-together groups,
// so a long answer can flow over the page instead of pushing a whole chapter.
export function planHandout(blocks: Block[]) {
  let content = 0;
  let introduction = false;
  let exam = false;
  let questions = 0;
  let practice = false;
  let inExercise = false;
  let needsWork = false;
  const plan = blocks.map(({ role, text, explicitBreak }, i) => {
    const prev = blocks[i - 1]?.role;
    const heading = major(role);
    const marker = ['question', 'answer', 'label', 'definition'].includes(role);
    // Do not strand a short chapter introduction on an otherwise empty page.
    const shortIntro = introduction && role === 'section' && content <= 2 * bodyLine;
    const numbered = practice && /^\d+[.、)]\s/.test(text);
    const exercise = role === 'question' && /^(?:exercise|练习|问题|question)/i.test(text);
    const subpart = inExercise && /^\([a-z]\)\s*/i.test(text);
    // Allow a full scratch area after proof and truth-table questions.
    const prompt = exercise ? text + ' ' + (blocks[i + 1]?.text ?? '') : '';
    const longExercise =
      exercise && /prove|show that|truth[- ]table|hypothesis|证明|真值表/i.test(prompt);
    const introToDefinition =
      inExercise &&
      role === 'body' &&
      prev === 'body' &&
      blocks[i - 2]?.role === 'question' &&
      blocks[i + 1]?.role === 'definition' &&
      /[:：]$/.test(text);
    const page =
      introToDefinition ||
      (role === 'question' && inExercise && (needsWork || longExercise || !exercise)) ||
      (numbered && questions > 0) ||
      (exercise && content >= bodyLine * 9) ||
      (heading && content > 0 && !shortIntro) ||
      (role === 'question' && exam && questions > 0);
    if (page) content = 0;
    if (heading) {
      practice = /^(?:exercises|课后习题|课后练习|习题|综合练习)$/i.test(text);
      inExercise = false;
      needsWork = false;
      content = 0;
      introduction = role === 'title';
      exam = /考试原题|考试真题|历年真题|综合练习|past exam/i.test(text);
      questions = 0;
    } else if (role !== 'boundary') {
      content += estimate(blocks[i]);
      if (role === 'question' || numbered) questions++;
      if (role === 'question' || numbered || role === 'answer' || role === 'definition')
        inExercise = exercise || numbered;
      if (role === 'question') needsWork = longExercise;
    }
    const display = blocks[i].displayMath;
    const next = blocks[i + 1];
    const promptEnd =
      inExercise &&
      !practice &&
      role === 'body' &&
      prev === 'question' &&
      /[.?。？]$/.test(text) &&
      !next?.displayMath &&
      (next?.role === 'body' || next?.role === 'definition') &&
      !/^(?:\d+[.、)]|\([a-z]\)|•)/i.test(next.text);
    const after = heading
      ? 400
      : subpart
        ? 3 * bodyLine
        : promptEnd
          ? (needsWork ? 6 : 4) * bodyLine
          : display
            ? 180
            : 0;
    if (role === 'body') content += after;
    const before =
      page || !prev || prev === 'boundary' || major(prev)
        ? 0
        : display
          ? 180
          : heading
            ? 400
            : role === 'question' && prev === 'definition'
              ? 0
              : role === 'answer' && exam
                ? 1080
                : marker
                  ? 400
                  : role === 'code' && prev === 'body'
                    ? 240
                    : prev === 'code' && role === 'body'
                      ? 300
                      : role === 'body' && prev === 'body'
                        ? 120
                        : 0;
    return {
      page: page && !explicitBreak,
      before,
      after,
      keepNext:
        heading ||
        introToDefinition ||
        (marker && text.length <= 60) ||
        (numbered && /[:：]$/.test(text)) ||
        (role === 'body' &&
          !display &&
          blocks[i + 1]?.displayMath === true &&
          !blocks[i + 1].explicitBreak),
      keepLines: heading || !!display || subpart || (marker && text.length <= 60),
      shaded:
        role === 'definition' || (role === 'body' && prev === 'definition' && text.length <= 160),
    };
  });
  for (let i = 0; i < blocks.length; i++) {
    const role = blocks[i].role;
    if (!['question', 'answer', 'code', 'definition'].includes(role)) continue;
    let end = i + 1;
    let height = estimate(blocks[i]);
    while (
      end < blocks.length &&
      height <= capacity * 0.88 &&
      !blocks[end].explicitBreak &&
      !plan[end].page
    ) {
      const next = blocks[end].role;
      if (next !== 'body' && next !== 'code' && !(role === 'question' && next === 'answer')) break;
      if (role === 'code' && next !== 'code') break;
      if (role === 'definition' && end > i + 1) break;
      height += estimate(blocks[end]) + plan[end].before + plan[end].after;
      end++;
    }
    if (height > capacity * 0.88) continue;
    for (let j = i; j < end; j++) {
      plan[j].keepLines = true;
      if (j + 1 < end && plan[j].after < bodyLine * 3) plan[j].keepNext = true;
    }
    i = end - 1;
  }
  return plan;
}

// Keep at least two lines of margin for font substitution and line wrapping.
// A new topic retains its own gap even when both sections share a page.
export function joinShortPages(groups: { height: number; pinned: boolean }[]) {
  const capacity = (handoutPage.height - handoutPage.top - handoutPage.bottom - 2 * bodyLine) / 20;
  const join: number[] = [];
  let used = 0;
  for (const [i, group] of groups.entries()) {
    const combined = used + 24 + group.height;
    if (
      i &&
      !group.pinned &&
      Math.min(used, group.height) < capacity * 0.48 &&
      combined <= capacity
    ) {
      join.push(i);
      used = combined;
    } else used = group.height;
  }
  return join;
}

type ReadingParagraph = {
  style: string;
  text: string;
  bold?: boolean;
  before: number;
  after: number;
  equation: boolean;
  gap: boolean;
  keep: boolean;
};

// Speed Up uses a 25.8 pt baseline. Older handouts use empty paragraphs
// between blocks, newer ones specify Word paragraph spacing instead.
export function readingParagraphs(rows: (ReadingParagraph | undefined)[]) {
  const topic = (style: string) => /^(afb|affa|SyntaraLessonTitle|SyntaraTopic)$/.test(style);
  const definition = (style: string) => /^(aff1|SyntaraDefinition)$/.test(style);
  const list = (text: string) => /^(?:•|\d+[.)])\s/.test(text);
  let started = false;
  return rows.map((row, i) => {
    if (!row) return;
    const heading = topic(row.style);
    const first = heading && !started;
    if (heading) started = true;
    if (!started) return; // Leave the cover and disclaimer alone.
    const prev = rows[i - 1];
    const next = rows[i + 1];
    // Older Word copies mark a subheading with bold shading alone. Only
    // the first line of a shaded block can introduce a new section.
    const label =
      definition(row.style) &&
      !definition(prev?.style ?? '') &&
      (row.keep || (row.bold && !row.equation && !row.text.includes('\n')));
    const example = /^(?:例(?:题|如)?|示例|example)\s*\d*\s*[:：]$/i.test(row.text);
    const role = row.gap
      ? 'space'
      : heading
        ? 'topic'
        : label
          ? 'section'
          : example
            ? 'example'
            : 'body';
    const keep = heading || label || example || (!!next?.equation && !row.equation);
    // Adjacent Word paragraphs share the larger gap. Do not add a second
    // empty line before a formula, between list items or inside shading.
    let before = 0;
    if (!first && prev && !prev.gap && !row.gap) {
      if (topic(prev.style)) before = 330;
      else if (heading) before = bodyLine;
      else if (label || example) before = 270;
      else if (
        !row.equation &&
        !prev.equation &&
        !(definition(row.style) && definition(prev.style)) &&
        !(list(row.text) && list(prev.text))
      )
        before = Math.max(prev.after, row.before);
    }
    return { role, keep, first, inset: Math.min(bodyLine, before) / 15 };
  });
}

// Pack complete units first, then move whole keep-with-next groups off an
// overcrowded page when its continuation would be nearly empty.
export function readerBreaks(
  units: { height: number; keep: boolean; page: boolean; lift: number; choice?: string }[],
  capacity: number,
) {
  const pages: { start: number; height: number }[] = [];
  // Keep a short question intact. For longer ones respect the paragraph
  // links within the stem and keep the final prompt with its answer controls.
  const heights = new Map<string, number>();
  for (const { choice, height } of units)
    if (choice) heights.set(choice, (heights.get(choice) ?? 0) + height);
  const keep = units.map(
    ({ keep, choice }, i) =>
      keep || (choice && units[i + 1]?.choice === choice && heights.get(choice)! <= capacity),
  );
  // Build each keep-with-next chain from its end. Looking ahead a full
  // page at every row of an oversized chain would strand one row per page.
  const together = units.map((unit) => unit.height);
  for (let i = units.length - 2; i >= 0; i--) {
    if (keep[i] && !units[i + 1].page && together[i] + together[i + 1] - units[i].lift <= capacity)
      together[i] += together[i + 1];
  }
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const last = pages.at(-1);
    if (!last || unit.page || last.height + together[i] > capacity)
      pages.push({ start: i, height: unit.height - unit.lift });
    else last.height += unit.height;
  }
  for (let i = pages.length - 1; i > 0; i--) {
    const current = pages[i],
      prior = pages[i - 1];
    if (units[current.start].page || current.height >= capacity * 0.4) continue;
    let moved = 0,
      best = prior.height - current.height;
    for (let j = current.start - 1; j > prior.start; j--) {
      moved += units[j].height;
      if (current.height + moved > capacity || units[j].page || units[j].lift) break;
      if (keep[j - 1]) continue;
      const diff = Math.abs(prior.height - current.height - 2 * moved);
      if (diff < best) {
        current.start = j;
        best = diff;
      }
    }
    // Do not reconsider this pair using heights from before redistribution.
    i--;
  }
  return new Set(pages.map((p) => p.start));
}

// Use unzoomed CSS pixels for both page formats. A preset is a minimum,
// never a limit on the length of a student's answer.
export function answerFrameHeight(size: WordAnswerSize, capacity: number) {
  if (size === 'auto') return 0;
  const fraction = { small: 8, medium: 4, large: 2 };
  return Math.max(100, Math.floor(capacity / fraction[size]));
}

type PracticeUnit = Parameters<typeof readerBreaks>[0][number] & {
  panel?: 'written' | 'program' | 'control' | 'review' | 'memory';
  prose?: string;
  subquestion?: boolean;
  fillPageEnd?: boolean;
  bankProgram?: boolean;
  answerSize?: WordAnswerSize;
  outside?: number;
  // Minimum space for the start of an editable response beside its stem.
  // The full measured height still determines how many sheets it uses.
  reserve?: number;
};

// Prefer a break between topics. If one is taller than a sheet, keep each
// definition or worked example intact where it fits. Never join across a
// question, a manual page break or the cover.
function keepReadingGroups(units: PracticeUnit[], capacity: number) {
  for (const wholeTopic of [true, false]) {
    for (let start = 0; start < units.length; ) {
      const first = units[start];
      if (!first.prose || first.prose === 'body' || first.prose === 'space') {
        start++;
        continue;
      }
      let end = start + 1;
      let height = first.height - first.lift;
      let content = false;
      while (end < units.length) {
        const { page, prose } = units[end];
        if (page || !prose || (content && prose === 'topic')) break;
        // A chapter heading immediately followed by a topic or subheading
        // is one introduction, even if Word left a spacer between them.
        if (!wholeTopic && content && (prose === 'section' || prose === 'example')) break;
        if (prose === 'body') content = true;
        height += units[end++].height;
      }
      // If the heading introduces only a question, count it in the fit
      // check. Otherwise a near-page-size stem can leave the title alone.
      const question = units[end];
      if (wholeTopic && !content && question?.choice && !question.page) {
        for (let i = start; i < end; i++) units[i].choice = question.choice;
      }
      // A label or spacer introducing an exercise belongs to that exercise.
      // Linking it backwards too would chain the topic to the answer panel.
      let stop = end;
      while (stop > start && units[stop - 1].keep) height -= units[--stop].height;
      if (height <= capacity) for (let i = start; i < stop - 1; i++) units[i].keep = true;
      start = end;
    }
  }
}

// Word reserves the editor canvas in the spacing before its empty end
// paragraph. In the live reader the answer itself occupies that space.
export function authoredAnswerSpace(rows: LessonRow[], exercises: LessonExercise[]) {
  const skip = new Set<number>();
  for (const { q, end } of exercises) {
    if (
      !q?.after ||
      (!q.answerSize &&
        (!('fields' in q) ||
          (q.kind !== 'memory' && q.kind !== 'short_answer' && q.kind !== 'code')))
    )
      continue;
    const row = rows[end];
    if (
      row?.id === q.after &&
      !row.text.trim() &&
      !row.picture &&
      !row.table &&
      !row.list &&
      !row.code &&
      !exercises.some((other) => other.start === end)
    )
      skip.add(end);
  }
  return skip;
}

// A preset may share its sheet with the next part. Auto takes the remainder.
// Older documents with no preset keep their existing pagination.
// Use natural heights so opening a solution never compounds old padding.
export function practicePages(units: PracticeUnit[], capacity: number, step = capacity) {
  let last = units.length - 1;
  while (last > 0 && units[last].prose === 'space') last--;
  const pages = units.map((source, i) => {
    const unit = { ...source };
    if (unit.answerSize && unit.answerSize !== 'auto') {
      const minimum = answerFrameHeight(unit.answerSize, capacity) + (unit.outside ?? 0);
      unit.height = Math.max(unit.height, minimum);
    }
    const previous = units[i - 1];
    if (previous?.answerSize && !(unit.panel && previous.choice === unit.choice)) {
      if (previous.answerSize === 'auto') unit.page = true;
      return unit;
    }
    // Consecutive short parts share a sheet until the next prompt and its
    // answer no longer fit. Long editors still own their continuations.
    if (
      !previous?.panel ||
      (unit.panel && previous.choice === unit.choice) ||
      (unit.subquestion && previous.panel === 'control')
    )
      return unit;
    // A short closing remark belongs below the last exercise. A code
    // example may also end in one line of commentary before the next task.
    const following = units[i + (units[i + 1]?.prose === 'space' ? 2 : 1)];
    const codeNote =
      previous.panel === 'program' &&
      unit.prose === 'body' &&
      following?.choice &&
      !following.panel;
    if ((i >= last || codeNote) && !unit.choice && unit.height < capacity / 6) return unit;
    return { ...unit, page: true };
  });
  keepReadingGroups(pages, capacity);
  // Keep one native input (and one selection and undo stack). Break before
  // the question based on its opening lines, not on a growing draft.
  const fit = pages.map((unit, i) => {
    if (unit.answerSize && unit.answerSize !== 'auto') {
      // Preserve the opening of a written response while a student types.
      // Moving the whole editor would strand the shared stem on an empty sheet.
      if (unit.panel === 'written' && unit.reserve) {
        const minimum = answerFrameHeight(unit.answerSize, capacity) + (unit.outside ?? 0);
        const opening = Math.max(minimum, unit.reserve);
        if (unit.height > opening) return { ...unit, height: opening };
      }
      // Place a complete blank frame or code starter on the next page
      // when needed. Long responses still expand with one shared editor.
      if (unit.height <= capacity) return unit;
      const stem = pages[i - 1];
      const prompt = stem?.keep && stem.choice === unit.choice ? stem.height : 0;
      const room = capacity - prompt;
      return { ...unit, height: room > 0 ? room : capacity };
    }
    // A long starter is still a single editor. Keep its heading and opening
    // together and let the rest of the locked code continue with the draft.
    // In the question bank a full starter can fit on its own sheet. Moving
    // it intact avoids a page containing only the run controls. Long code
    // still starts under its prompt and drafts can grow across the seam.
    const opening =
      unit.panel === 'program' && unit.reserve
        ? unit.bankProgram
          ? unit.reserve <= capacity
            ? unit.reserve
            : 210
          : Math.min(unit.reserve, 290)
        : unit.reserve;
    return opening && unit.height > opening ? { ...unit, height: opening } : unit;
  });
  const breaks = readerBreaks(fit, capacity);
  // A separate test/analysis panel can move intact to the following page.
  // Do not let its height force the editor away from its question.
  let used = 0;
  // As in Word's continuous view, the intervening header, footer and
  // page gap are hidden only while the same answer crosses a page edge.
  // Allow for fractional CSS zoom on a full sheet (including the cover).
  const extensions = (height: number) =>
    height > capacity + 0.5 ? Math.ceil((height - capacity) / step) : 0;
  const starts = new Set<number>();
  let expanded = false;
  for (const [i, unit] of pages.entries()) {
    // When a preset grows, its following prompt can use the remainder of
    // the continuation, but must still fit together with its own frame.
    let breakAfterGrowth = false;
    if (expanded && pages[i - 1]?.answerSize && !unit.panel && !breaks.has(i)) {
      let needed = fit[i].height;
      for (let j = i; fit[j].keep && fit[j + 1] && !breaks.has(j + 1); j++)
        needed += fit[j + 1].height;
      const nextTop = extensions(used) * step;
      const gap = Math.max(0, nextTop - used);
      breakAfterGrowth = used + gap + needed > nextTop + capacity;
      if (gap && !breakAfterGrowth) {
        pages[i - 1].height += gap;
        used += gap;
      }
    }
    if (
      breaks.has(i) ||
      breakAfterGrowth ||
      (unit.panel === 'review' && extensions(used + unit.height) > extensions(used))
    ) {
      starts.add(i);
      used = -unit.lift;
      expanded = false;
    }
    used += unit.height;
    if (unit.answerSize && unit.answerSize !== 'auto' && unit.height > fit[i].height)
      expanded = true;
  }
  const heights = pages.map(({ height }) => height);
  const boundaries = [...starts, units.length];
  const continuations: number[] = [];
  for (let page = 1; page < boundaries.length; page++) {
    const start = boundaries[page - 1];
    const end = boundaries[page];
    let room = capacity + pages[start].lift;
    let editor = -1;
    for (let i = start; i < end; i++) {
      const unit = pages[i];
      room -= unit.height;
      // Bank presets determine which answers fit together. Only stretch
      // the final frame once breaks and continuations have been decided.
      if (
        (unit.fillPageEnd && i === end - 1) ||
        unit.answerSize === 'auto' ||
        (!unit.answerSize &&
          (unit.panel === 'written' || unit.panel === 'program' || unit.panel === 'memory'))
      )
        editor = i;
    }
    const extra = extensions(capacity - room);
    continuations.push(extra);
    room += extra * step;
    // Editors and the memory board fill the remaining space after any open panels. Leave
    // one pixel for fractional zoom so the frame stays above the footer.
    // Snap the final frame edge so switching to a different line height
    // (answer, analysis or history) cannot move the bottom border a pixel.
    if (editor !== -1)
      heights[editor] = Math.max(heights[editor], Math.floor(heights[editor] + room) - 1);
  }
  return { starts, heights, continuations };
}
