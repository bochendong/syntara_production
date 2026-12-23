import { wordFont } from '../../data/word-defaults';
import { wordDocument, paragraphDocument } from '../../ai/workspace-word';
import { parseMathFragments } from '../../lib/math-engine';
import { formatEquationRuns } from '../word-equation-edit';
import { equation } from '../word-insert';
import type { PracticeDraft } from './use-practice-draft';

export type WordQuestion = {
  course: string;
  title: string;
  question: string;
  number: number;
  points?: number;
};

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const tag = 'syntara.practice.question';

export function isWordQuestion(node: Element) {
  return (
    node.localName === 'sdt' &&
    node.getElementsByTagNameNS(word, 'tag')[0]?.getAttributeNS(word, 'val') === tag
  );
}

// Word keeps the prompt selectable and printable, but separate from editable answers.
// Rebuild only this tagged control when reopening an old or previously saved draft.
export async function practiceDocument(draft: PracticeDraft, prompt: WordQuestion) {
  const {
    doc,
    body,
    zip,
    element: w,
  } = draft.word
    ? await wordDocument(draft.word)
    : await paragraphDocument(draft.text, undefined, 'answer');
  for (const child of Array.from(body.children)) if (isWordQuestion(child)) child.remove();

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

  function paragraph(center = false) {
    const p = w('p');
    const props = w('pPr');
    props.append(w('spacing', { after: center ? '260' : '140', line: '340', lineRule: 'auto' }));
    if (center) props.append(w('jc', { val: 'center' }));
    p.append(props);
    content.append(p);
    return p;
  }
  function text(p: Element, value: string, size = '28', color = '202733', bold = false) {
    const run = w('r');
    const style = w('rPr');
    style.append(w('rFonts', { ascii: wordFont, hAnsi: wordFont, eastAsia: wordFont }));
    if (bold) style.append(w('b'));
    style.append(w('color', { val: color }), w('sz', { val: size }));
    const t = w('t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = value;
    run.append(style, t);
    p.append(run);
  }
  const heading = paragraph();
  text(heading, [prompt.course, prompt.title].filter(Boolean).join('  ·  '), '22', '667085');
  if (prompt.points) text(heading, '   /   ' + prompt.points + ' 分', '22', '667085');
  let current: Element | undefined = paragraph();
  text(current, prompt.number + '.  ', '28', '202733', true);
  for (const part of parseMathFragments(prompt.question)) {
    if (part.type === 'text') {
      for (const [index, line] of part.value.split(/\r?\n/).entries()) {
        if (index) current = undefined;
        if (!line) continue;
        current ??= paragraph();
        for (const piece of line.split(/(\*\*[^*]+\*\*)/g)) {
          if (!piece) continue;
          const bold = piece.startsWith('**') && piece.endsWith('**') && piece.length > 4;
          text(current, bold ? piece.slice(2, -2) : piece, '28', '202733', bold);
        }
      }
      continue;
    }
    if (part.displayMode) current = paragraph(true);
    current ??= paragraph();
    const xml = equation(part.value)?.omml;
    const math = xml && new DOMParser().parseFromString(xml, 'application/xml').documentElement;
    if (math && math.localName === 'oMath') {
      formatEquationRuns(math, { size: part.displayMode ? 17 : 14 });
      current.append(doc.importNode(math, true));
    } else text(current, part.value);
    if (part.displayMode) current = undefined;
  }
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return {
    source: await zip.generateAsync({ type: 'blob' }),
    promptParagraphs: content.childElementCount,
  };
}
