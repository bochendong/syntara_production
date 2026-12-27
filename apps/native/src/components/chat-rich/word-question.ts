import { repairProblemProseMath } from '../../../../../lib/problem-bank/problem-prose-math';
import { wordFont } from '../../data/word-defaults';
import { wordDocument, paragraphDocument } from '../../ai/workspace-word';
import { parseMathFragments } from '../../lib/math-engine';
import { marksText } from '../problem-bank/ut/edition';
import { formatEquationRuns } from '../word-equation-edit';
import { equation } from '../word-insert';
import type { PracticeDraft } from './use-practice-draft';

export type WordQuestion = {
  course: string;
  title: string;
  question: string;
  number: number;
  points?: number;
  part?: { label: string; prompt: string };
  language?: 'zh-CN' | 'en-US';
};

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const tag = 'syntara.practice.question';

export function isWordQuestion(node: Element) {
  if (node.localName !== 'sdt') return false;
  const marker = node.getElementsByTagNameNS(word, 'tag')[0];
  // A nested control must not cause its enclosing answer to be discarded.
  return (
    marker?.getAttributeNS(word, 'val') === tag &&
    (!marker.parentElement || marker.parentElement.parentElement === node)
  );
}

// Keep the UT Letter layout on desktop. On a phone reflow the actual Word
// paragraphs at their normal point size. One CSS pixel is 15 OOXML twips.
function examPage(
  { body, element: w }: Awaited<ReturnType<typeof wordDocument>>,
  availableWidth: number,
) {
  const narrow = availableWidth > 0 && availableWidth < 700;
  const width = narrow ? Math.round(Math.max(280, availableWidth - 24) * 15) : 12240;
  const edge = narrow ? Math.round(width * 0.055) : 1440;
  const vertical = narrow ? '480' : '1120';
  const header = narrow ? '240' : '540';
  const section = Array.from(body.children).find((n) => n.localName === 'sectPr') ?? w('sectPr');
  if (!section.parentNode) body.append(section);
  for (const node of Array.from(section.children)) {
    if (node.localName === 'pgSz' || node.localName === 'pgMar') node.remove();
  }
  const next = Array.from(section.children).find(
    (n) =>
      !['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type'].includes(
        n.localName,
      ),
  );
  section.insertBefore(w('pgSz', { w: String(width), h: '15840' }), next ?? null);
  section.insertBefore(
    w('pgMar', {
      top: vertical,
      right: String(edge),
      bottom: vertical,
      left: String(edge),
      header,
      footer: header,
      gutter: '0',
    }),
    next ?? null,
  );
  // A draft with the entire answer deleted still needs an editable paragraph.
  if (body.children.length === 1) body.insertBefore(w('p'), section);
  return { narrow, marksPosition: String(width - 2 * edge - 20) };
}

// Keep every fixed element, including the answer label, in one locked block.
// The editable body stays outside it, so pagination and undo belong to Word.
export async function practiceDocument(
  draft: Pick<PracticeDraft, 'word' | 'text'>,
  prompt: WordQuestion,
  availableWidth = 0,
) {
  const document = draft.word
    ? await wordDocument(draft.word)
    : await paragraphDocument(draft.text, undefined, 'answer');
  const { doc, body, zip, element: w } = document;
  for (const child of Array.from(body.children)) if (isWordQuestion(child)) child.remove();
  const { narrow, marksPosition } = examPage(document, availableWidth);

  const control = w('sdt');
  const properties = w('sdtPr');
  const content = w('sdtContent');
  properties.append(
    w('lock', { val: 'sdtContentLocked' }),
    w('id', { val: '73129418' }),
    w('tag', { val: tag }),
  );
  control.append(properties, content);
  body.prepend(control);

  function paragraph(kind: 'heading' | 'question' | 'display' | 'answer' = 'question') {
    const p = w('p');
    const props = w('pPr');
    if (kind === 'heading' || kind === 'answer') {
      const border = w('pBdr');
      const heading = kind === 'heading';
      border.append(
        w(heading ? 'bottom' : 'top', {
          val: 'single',
          sz: heading ? '7' : '4',
          space: '6',
          color: heading ? '38404C' : 'BAC2CC',
        }),
      );
      props.append(w('keepNext'), border);
      if (heading) {
        const tabs = w('tabs');
        tabs.append(w('tab', { val: 'right', pos: marksPosition }));
        props.append(tabs);
      }
    }
    props.append(
      w('spacing', {
        before: kind === 'answer' ? '300' : '0',
        after: kind === 'heading' ? '340' : '140',
        line: '300',
        lineRule: 'auto',
      }),
    );
    if (kind === 'display') props.append(w('jc', { val: 'center' }));
    p.append(props);
    content.append(p);
    return p;
  }

  function text(p: Element, value: string, bold = false, size = '24') {
    const run = w('r');
    const style = w('rPr');
    style.append(
      w('rFonts', { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: wordFont }),
    );
    if (bold) style.append(w('b'));
    style.append(w('color', { val: '161D28' }), w('sz', { val: size }));
    const t = w('t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = value;
    run.append(style, t);
    p.append(run);
  }

  function question(label: string, source: string) {
    let current: Element | undefined = paragraph();
    text(current, label + '  ', true);
    for (const part of parseMathFragments(repairProblemProseMath(source.trim()))) {
      if (part.type === 'text') {
        for (const [index, line] of part.value.split(/\r?\n/).entries()) {
          if (index) current = undefined;
          if (!line) continue;
          current ??= paragraph();
          for (const piece of line.split(/(\*\*[^*]+\*\*)/g)) {
            if (!piece) continue;
            const bold = piece.startsWith('**') && piece.endsWith('**') && piece.length > 4;
            text(current, bold ? piece.slice(2, -2) : piece, bold);
          }
        }
        continue;
      }
      if (part.displayMode) current = paragraph('display');
      current ??= paragraph();
      const xml = equation(part.value)?.omml;
      const math = xml && new DOMParser().parseFromString(xml, 'application/xml').documentElement;
      if (math && math.localName === 'oMath') {
        formatEquationRuns(math, { size: part.displayMode ? 14 : 12 });
        current.append(doc.importNode(math, true));
      } else text(current, part.value);
      if (part.displayMode) current = undefined;
    }
  }

  const zh = prompt.language !== 'en-US';
  const heading = paragraph('heading');
  text(heading, prompt.course, true);
  const title = prompt.title && prompt.title !== prompt.course ? prompt.title : '';
  if (!narrow && title) text(heading, '     ' + title);
  if (prompt.points) {
    const tab = w('r');
    tab.append(w('tab'));
    heading.append(tab);
    text(heading, marksText(prompt.points, zh), true);
  }
  if (narrow && title) {
    const line = w('r');
    line.append(w('br'));
    heading.append(line);
    text(heading, title, false, '22');
  }
  question(prompt.number + '.', prompt.question);
  if (prompt.part) question('(' + prompt.part.label + ')', prompt.part.prompt);
  text(paragraph('answer'), zh ? '作答' : 'Answer', true, '22');

  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return {
    source: await zip.generateAsync({ type: 'blob' }),
    promptParagraphs: content.children.length,
  };
}
