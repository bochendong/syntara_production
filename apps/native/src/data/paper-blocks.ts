import type { CourseBlock, EditorialPlan } from '../../../../lib/paper-editorial';
import { child, format, property, props } from './handout-template';
import { rich } from './handout-ai';
import { planHandout, type Block } from './handout-layout';
import type { Slot } from './teaching-paper';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kinds = {
  definition: ['Definition', '定义'],
  theorem: ['Theorem', '定理'],
  corollary: ['Corollary', '推论'],
  lemma: ['Lemma', '引理'],
  proposition: ['Proposition', '命题'],
  question: ['Question', '问题'],
  solution: ['Application', '应用'],
  derivation: ['Derivation', '推导'],
  example: ['Example', '例题'],
  interpretation: ['Interpretation', '解读'],
};
type Row = { role: string; text: string; page?: number };
export const framed = (kind: CourseBlock['kind']) =>
  ['definition', 'theorem', 'lemma', 'corollary', 'proposition'].includes(kind);
const display = (s: string) => /^\$[^$]+\$$/.test(s.trim());
const bare =
  /^(?:(?:Q|Question|Exercise|例题|问题|练习|Definition|Theorem|Corollary|Lemma|Proposition|定义|定理|推论|引理|命题|Example|Derivation|推导|In general|General interpretation)\s*[\d.]*|Bonus|\d+)[.:：)）]?\s*$/i;
function marker(row: Row, b: CourseBlock) {
  if (row.text.includes('$')) return false;
  if (
    b.title &&
    framed(b.kind) &&
    row.text.endsWith(b.title) &&
    /^(?:definition|theorem|corollary|lemma|proposition|定义|定理|推论|引理|命题)\s*[\d.]*\s*[:：]?\s*$/i.test(
      row.text.slice(0, -b.title.length),
    )
  )
    return true;
  if (bare.test(row.text.trim()) && ['label', 'question', 'definition'].includes(row.role))
    return true;
  const title = row.text
    .replace(/^(?:review|example|复习|例题)\s*[:：]\s*/i, '')
    .trim()
    .toLowerCase();
  return row.role === 'label' && title.length >= 4 && b.title.toLowerCase().startsWith(title);
}
export function arrangeSlots(
  rows: Row[],
  plan: EditorialPlan,
  slots: Slot[],
  available: boolean[],
) {
  const notes = new Map<number, string>();
  // Hide previously unlabelled solutions too. Only an immediate continuation
  // of a public derivation can remain as its concluding application.
  for (const b of plan.blocks) {
    if (
      b.kind !== 'solution' ||
      plan.blocks.some((d) => d.kind === 'derivation' && d.end === b.start - 1)
    )
      continue;
    const overlap = slots.filter((s) => s.at <= b.end && s.at + s.count > b.start);
    if (
      overlap.some((s) => s.activity.kind === 'answer' && s.at <= b.start && s.at + s.count > b.end)
    )
      continue;
    if (
      !available.slice(b.start, b.end + 1).every(Boolean) ||
      overlap.some(
        (s) => s.activity.kind !== 'steps' || s.at < b.start || s.at + s.count - 1 > b.end,
      )
    )
      throw Error('解答与其他内容重叠，请检查解答边界。');
    for (const s of overlap) slots.splice(slots.indexOf(s), 1);
    slots.push({
      at: b.start,
      count: b.end - b.start + 1,
      source: b.title,
      activity: {
        kind: 'answer',
        access: 'teacher',
        prompt: '',
        answer: rows
          .slice(b.start, b.end + 1)
          .map((r) => r.text)
          .join('\n'),
        lines: 3,
      },
    });
  }
  for (const b of plan.blocks) {
    if (b.kind === 'question') {
      // A public stem belongs to the document even when a teacher answer is omitted.
      const answer = slots.find(
        (s) => s.activity.kind === 'answer' && s.at === b.end && s.count > 1,
      );
      if (
        answer?.activity.kind === 'answer' &&
        answer.activity.prompt === rows[b.end].text &&
        answer.activity.lines
      ) {
        answer.at++;
        answer.count--;
        answer.activity.prompt = '';
      }
    }
    if (b.kind !== 'derivation' && !framed(b.kind)) continue;
    if (!available.slice(b.start, b.end + 1).every(Boolean)) continue;
    const intersect = slots.filter((s) => s.at <= b.end && s.at + s.count > b.start);
    if (
      intersect.some(
        (s) => s.activity.kind !== 'steps' || s.at < b.start || s.at + s.count - 1 > b.end,
      )
    )
      continue;
    const start = rows.findIndex((row, i) => i >= b.start && i <= b.end && display(row.text));
    const steps: string[] = [];
    if (start >= 0 && b.kind === 'derivation') {
      for (let i = start; i <= b.end; i++) {
        const text = rows[i].text;
        if (display(text)) steps.push(text);
        else steps[steps.length - 1] += ' ' + text;
        const why = b.reasons.find((n) => n.after === i)?.text;
        if (why) steps[steps.length - 1] += ' ' + why;
      }
    }
    if (!framed(b.kind) && (steps.length < 2 || steps.some((s) => s.length > 4000))) continue;
    for (const s of intersect) slots.splice(slots.indexOf(s), 1);
    if (steps.length) {
      for (const why of b.reasons) if (why.after >= start) notes.set(why.after, why.text);
      slots.push({
        at: start,
        count: b.end - start + 1,
        source: b.title,
        activity: {
          kind: 'steps',
          prompt: '',
          steps,
          initial: steps.length <= 5 ? steps.length : 1,
        },
      });
    }
  }
  return notes;
}

export function explanation(node: Element, text: string) {
  const p = node.ownerDocument.createElementNS(w, 'w:p');
  if (!rich(p, text)) return;
  const block: Block = { text, role: 'body' };
  format(p, block, {
    ...planHandout([block])[0],
    before: 60,
    after: 90,
    page: false,
    keepNext: false,
    shaded: false,
  });
  return p;
}
function title(node: Element, tag: string, name: string) {
  const p = explanation(node, tag)!;
  const run = child(p, 'r')!;
  const extra = run.cloneNode(true) as Element;
  child(extra, 't')!.textContent = '　' + name;
  if (name) p.append(extra);
  for (const r of [run, extra]) {
    const rp = props(r);
    property(rp, 'color', { val: r === run ? '096891' : '152E47' });
    property(rp, 'b');
  }
  return p;
}

function dress(p: Element, kind: CourseBlock['kind'], first: boolean, last: boolean) {
  const pr = props(p);
  const boxed = framed(kind),
    question = kind === 'question';
  child(pr, 'shd')?.remove();
  child(pr, 'keepNext')?.remove();
  if (!last) property(pr, 'keepNext');
  property(pr, 'keepLines');
  const spacing = child(pr, 'spacing') ?? property(pr, 'spacing');
  spacing.setAttributeNS(w, 'w:before', String(first ? 165 : 0));
  spacing.setAttributeNS(w, 'w:after', String(last ? 135 : 0));
  if (boxed || question) {
    property(pr, 'ind', { left: 240, right: 210 });
    property(pr, 'shd', { val: 'clear', fill: boxed ? 'EBF1F8' : 'F7F9FC' });
    const borders = property(pr, 'pBdr');
    property(borders, 'left', {
      val: 'single',
      color: boxed ? '34769B' : 'D7A347',
      space: 9,
      sz: 15,
    });
  }
}
export function decorate(
  nodes: Element[],
  rows: Row[],
  plan: EditorialPlan,
  notes: Map<number, string>,
  slots: Slot[],
) {
  let number = 0;
  const owned = (i: number) => slots.some((s) => s.count > 0 && s.at <= i && i < s.at + s.count);
  const first = rows.findIndex((r) => r.role === 'title');
  if (plan.focus && first >= 0 && nodes[first]?.parentNode) {
    const anchor =
      rows[first + 1]?.role === 'body' && /^\D{0,12}\d{1,2}\D+\d{4}$/.test(rows[first + 1].text)
        ? first + 1
        : first;
    const focus = explanation(nodes[anchor], plan.focus);
    if (focus) nodes[anchor].after(focus);
  }
  for (const b of plan.blocks) {
    const p = nodes[b.start];
    if (!p?.parentNode || (owned(b.start) && b.kind !== 'derivation')) continue;
    const row = rows[b.start],
      zh = /[\u3400-\u9fff]/.test(b.title || row.text);
    const question = b.kind === 'question';
    const n = question ? ' ' + String(++number).padStart(2, '0') : '';
    const extra = /^bonus$/i.test(row.text) ? ' · Bonus' : '';
    const numberInSource = row.text.match(
      /^(?:definition|theorem|lemma|corollary|proposition|定义|定理|推论|引理|命题)\s*([\d.]+)/i,
    )?.[1];
    const tag =
      kinds[b.kind][zh ? 1 : 0] + n + extra + (numberInSource ? ' ' + numberInSource : '');
    // Ordinary Word paragraphs keep all formulas and explanations editable.
    const repeated =
      b.kind === 'derivation' &&
      plan.blocks.some(
        (previous) =>
          previous.kind === 'example' && previous.end === b.start - 1 && previous.title === b.title,
      );
    const heading = title(p, tag, repeated ? (zh ? '从定义出发' : 'From the definition') : b.title);
    if (child(props(p), 'pageBreakBefore')) {
      // Slide breaks were estimated before new explanations and figures existed.
      // Retain authored Word breaks and let short statements follow the proof.
      if (row.page === undefined || !framed(b.kind)) property(props(heading), 'pageBreakBefore');
      child(props(p), 'pageBreakBefore')!.remove();
    }
    p.before(heading);
    const parts = [heading];
    const lead = b.lead && explanation(p, b.lead);
    if (lead) {
      p.before(lead);
      parts.push(lead);
    }
    for (let i = b.start; i <= b.end; i++) {
      const node = nodes[i];
      if (!node.parentNode || owned(i)) continue;
      if (
        i > b.start &&
        (framed(b.kind) || question) &&
        rows[i].role !== 'boundary' &&
        b.end - b.start < 8
      ) {
        // A slide pagination hint may no longer be inside a short statement.
        if (rows[i].page !== undefined) child(props(node), 'pageBreakBefore')?.remove();
      }
      if (
        i === b.start &&
        b.end > b.start &&
        marker(row, b) &&
        !node.querySelector('bookmarkStart,drawing,numPr,hyperlink')
      ) {
        node.remove();
        continue;
      }
      for (const r of node.getElementsByTagNameNS(w, 'r')) {
        if (rows[i].role === 'definition' || rows[i].role === 'question') {
          const rp = child(r, 'rPr');
          child(rp, 'b')?.remove();
          child(rp, 'u')?.remove();
          child(rp, 'color')?.remove();
        }
      }
      parts.push(node);
      const reason = b.reasons.find((r) => r.after === i);
      if (reason && !notes.has(i)) {
        const why = explanation(node, reason.text);
        if (why) {
          node.after(why);
          parts.push(why);
        }
      }
    }
    const carry =
      b.kind === 'derivation' ||
      (question && slots.some((s) => s.at === b.end + 1 && s.activity.kind === 'answer'));
    parts.forEach((el, i) => dress(el, b.kind, i === 0, i === parts.length - 1));
    if (carry) property(props(parts.at(-1)!), 'keepNext');
  }
}

// A named statement in the source is stronger evidence than model classification.
// Also use it when cloud editing is unavailable, without inventing any text.
const terms: Record<string, CourseBlock['kind']> = {
  definition: 'definition',
  定义: 'definition',
  theorem: 'theorem',
  定理: 'theorem',
  corollary: 'corollary',
  推论: 'corollary',
  lemma: 'lemma',
  引理: 'lemma',
  proposition: 'proposition',
  命题: 'proposition',
};
export function includeSourceLabels(rows: Row[], plan: EditorialPlan) {
  const blocks = plan.blocks.map((b) => ({ ...b }));
  for (let i = 0; i < rows.length; i++) {
    const { text, role } = rows[i];
    if (!['definition', 'question', 'label', 'body'].includes(role)) continue;
    const m =
      /^【?(definition|theorem|corollary|lemma|proposition|定义|定理|推论|引理|命题)(?=[\s】\d:：.]|$)】?\s*(?:\d+(?:\.\d+)*\.?)?\s*[:：]?\s*(.*)$/i.exec(
        text.trim(),
      );
    const q = /^(?:Q[:：]|Question\s*\d*[.:：]?|问题\s*\d*[.:：]?)$/i.test(text.trim());
    if (!m && !q) continue;
    const kind = m ? terms[m[1].toLowerCase()] : 'question';
    const covered = blocks.find((b) => b.start <= i && b.end >= i);
    if (covered) {
      if (m && framed(covered.kind)) covered.kind = kind;
      continue;
    }
    const next = (j: number) =>
      rows[j]?.role === 'body' &&
      !!rows[j].text.trim() &&
      !blocks.some((b) => b.start <= j && b.end >= j);
    let end = i;
    const short = m?.[2] && !/[$。.!?！？]/.test(m[2]) && m[2].length <= 65 ? m[2] : '';
    if ((q || short || !m?.[2]) && next(i + 1)) end++;
    if (next(end + 1) && display(rows[end + 1].text)) end++;
    const title =
      short ||
      (rows[i - 1]?.role === 'section' &&
        rows[i - 1].text.length <= 70 &&
        !rows[i - 1].text.includes('$') &&
        rows[i - 1].text) ||
      '';
    blocks.push({ start: i, end, kind, title, lead: '', reasons: [] });
  }
  return { ...plan, blocks: blocks.sort((a, b) => a.start - b.start) };
}
