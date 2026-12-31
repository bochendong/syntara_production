import type { ProblemWord } from '../../../../../lib/problem-bank/word-source';

export function wordNodes(body: Element) {
  return Array.from(body.children).filter(
    (n) => !['sectPr', 'bookmarkStart', 'bookmarkEnd'].includes(n.localName),
  );
}

export function originalFile({ docx }: ProblemWord) {
  return new File([Uint8Array.from(atob(docx), (c) => c.charCodeAt(0))], '题目.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
