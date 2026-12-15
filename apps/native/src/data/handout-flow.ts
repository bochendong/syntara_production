import type { Block } from './handout-layout';

export type PdfLine = {
  text: string;
  y: number;
  size: number;
  x: number;
  right?: number;
  extent?: number;
  art?: boolean;
  equation?: string;
};
export type Region = { top: number; bottom: number; left?: number; right?: number };
export type Paragraph = Block & {
  y?: number;
  region?: Region;
  caption?: boolean;
  mathPrefix?: string;
  artLines?: PdfLine[];
};

const marker =
  /^((?:Definition|Theorem|Lemma|Corollary|Proposition|Example|Exercise|Question|定义|命题|定理|推论|引理|例题?|练习题?|问题)\s*\d+(?:\.\d+)*|Solution\.|Proof\.|解答[：:]|证明[：:])(?:\s+|$)/i;
const figure = /^(?:Figure|Table|图|表)\s*\d+[.:：]/i;

// Page numbers can alternate sides on facing pages. Only strip repeated
// marginal text, never chapter or exercise numbers within the body.
export function runningText(lines: PdfLine[][], heights: number[]) {
  const counts = new Map<string, number>();
  const key = (line: PdfLine) => line.text.replace(/^\d+\s*|\s*\d+$/g, '').trim();
  const edge = (line: PdfLine, i: number) =>
    line.y < heights[i] * 0.097 || line.y > heights[i] * 0.94;
  lines.forEach((page, i) => {
    for (const text of new Set(page.filter((l) => edge(l, i)).map(key)))
      counts.set(text, (counts.get(text) || 0) + 1);
  });
  const repeated = (text: string) => (counts.get(text) || 0) >= Math.max(2, lines.length * 0.5);
  const heading = lines[0]?.find(
    (line) => line.y < heights[0] * 0.097 && repeated(key(line)) && key(line).length > 3,
  );
  return {
    title: heading ? key(heading) : '',
    pages: lines.map((page, i) =>
      page.filter((l) => !edge(l, i) || (!repeated(key(l)) && !/^\d+$/.test(l.text))),
    ),
  };
}

// Only reconstruct single-line expressions with unambiguous, balanced glyphs.
// Leave prose, code and numbered prompts in the surrounding text flow.
export function displayFormula(text: string) {
  if (
    text.length > 95 ||
    !/[=∩∪∈∉∧∨¬⊆⊇≠≤≥∖×]/.test(text) ||
    /^(?:\([a-z]\)|\d+[.)]\s)|==|=>|[^\dA-Za-zα-ωℕℝℚℤℂ∅∩∪∈∉∧∨¬⊆⊇≠≤≥∖×=÷−+*∗\\{}(),.:|<>⁰¹²³⁴⁵⁶⁷⁸⁹⁺ᶜ₀₁₂₃₄₅₆₇₈₉\s-]/u.test(
      text,
    ) ||
    /[a-z]{2}/i.test(text.replace(/\b(?:and|or|for some)\b/g, ''))
  )
    return false;
  const close: string[] = [];
  for (const c of text) {
    if (c === '(' || c === '{') close.push(c === '(' ? ')' : '}');
    else if ((c === ')' || c === '}') && close.pop() !== c) return false;
  }
  return !close.length;
}

export function pageParagraphs(lines: PdfLine[], base: number, top: number, bottom: number) {
  const parts: Paragraph[] = [];
  const art = new Set<number>();
  for (const [i, l] of lines.entries()) {
    // Collect diagram labels together with their diagram, not as prose.
    if (figure.test(l.text)) {
      for (
        let j = i - 1;
        j >= 0 &&
        lines[j].text.length < 24 &&
        !/[a-z]{3}/.test(lines[j].text) &&
        lines[j].size <= base * 1.05 &&
        !marker.test(lines[j].text) &&
        !/[.?!。]$/.test(lines[j].text);
        j--
      )
        art.add(j);
    }
    if (l.art) art.add(i);
    if (/^(?:[TF]\s*){3,}$/.test(l.text)) {
      art.add(i);
      if (i > 0 && lines[i - 1].text.length < 45) art.add(i - 1);
    }
  }
  let join = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (art.has(i)) {
      const start = i;
      while (art.has(i + 1)) i++;
      const prev = lines[start - 1],
        next = lines[i + 1];
      const diagram = next && figure.test(next.text);
      const boxed = lines[start].art && lines[start].x > 0;

      const region: Region = {
        top: prev ? prev.y + prev.size * (diagram ? 1.45 : 0.31) : top,
        bottom: Math.min(
          next ? next.y - next.size * 0.86 : bottom,
          diagram ? bottom : (lines[i].extent ?? lines[i].y) + base * 1.15,
        ),
      };
      if (boxed && !diagram) {
        region.top = Math.max(region.top, lines[start].y - 1.55 * base);
        region.bottom = Math.min(region.bottom, (lines[i].extent ?? lines[i].y) + 0.65 * base);
        let left = Infinity,
          right = 0;
        for (let j = start; j <= i; j++) {
          left = Math.min(left, lines[j].x);
          right = Math.max(right, lines[j].right || 0);
        }
        if (right > left) {
          region.left = left - 4;
          region.right = right + 5;
        }
      }
      parts.push({
        y: line.y,
        role: 'boundary',
        text: '',
        region,
        artLines: lines.slice(start, i + 1),
      });
      join = false;
      continue;
    }
    let text = line.text;
    const last = parts.at(-1);
    const label = text.match(marker);
    const isList =
      /^(?:•|\(\w+\)|\d+[.)、]\s|[A-Za-z](?:\([^)]{1,4}\)|\d)?\s*:|[A-Z]\s*=|[A-Z][a-z]+\s+[A-Z]\s*[∪∩\\])/.test(
        text,
      );
    const caption = figure.test(text);
    if (label) {
      const name = label[1];
      const role =
        /^(?:definition|theorem|lemma|corollary|proposition|定义|定理|推论|命题|引理)/i.test(name)
          ? 'definition'
          : /^(?:proof|solution|证明|解答)/i.test(name)
            ? 'answer'
            : 'question';
      parts.push({ y: line.y, role, text: name });
      text = text.slice(label[0].length).trim();
      join = false;
      if (!text) continue;
    } else if (/^(?:learning objectives|学习目标)$/i.test(text)) {
      parts.push({ y: line.y, role: 'definition', text });
      join = false;
      continue;
    } else if (
      (line.size > base * 1.08 && text.length <= 80 && !/[.?!。]$/.test(text)) ||
      /^(?:exercises|课后练习|习题)$/i.test(text)
    ) {
      parts.push({ y: line.y, role: line.size > base * 1.24 ? 'title' : 'section', text });
      join = false;
      continue;
    }
    // A wrapped continuation after a connective belongs to the same formula.
    if (join && last && /[=∩∪∧∨+−]$/.test(last.text) && displayFormula(text)) {
      last.text += ' ' + text;
      last.displayMath = displayFormula(last.text);
      continue;
    }
    const prefix = text.match(/^\([a-z]\)\s+/)?.[0];
    const mathPrefix = prefix && displayFormula(text.slice(prefix.length)) ? prefix : undefined;
    const displayMath = !caption && (!!mathPrefix || displayFormula(text));
    const prev = lines[i - 1];
    const wrapped = prev && line.y - prev.y < base * 1.55;
    if (
      last &&
      join &&
      !caption &&
      !isList &&
      !last.displayMath &&
      !displayMath &&
      wrapped &&
      (!/[.?!。]$/.test(last.text) || Math.abs(line.x - prev.x) < base * 0.8)
    ) {
      const hyphen = /[a-z]-$/i.test(last.text) && /^[a-z]/.test(text);
      last.text = hyphen
        ? last.text.slice(0, -1) + (/vice-$/i.test(last.text) ? ' ' : '') + text
        : last.text + (/[\u4e00-\u9fff]$/.test(last.text) ? '' : ' ') + text;
    } else {
      parts.push({
        y: line.y,
        role: 'body',
        text,
        caption,
        displayMath,
        mathPrefix,
      });
    }
    join = true;
  }
  return parts;
}
