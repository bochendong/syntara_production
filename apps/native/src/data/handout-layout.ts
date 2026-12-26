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
    if (keep[i] && !units[i + 1].page && together[i] + together[i + 1] <= capacity)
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
