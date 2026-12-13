import JSZip from 'jszip';
import { z } from 'zod';
import { wordFilename } from '../lib/course-files';
import { commitNoteProposal, loadWorkspaceFile } from '../data/workspace-files';

const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const main = 'word/document.xml';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

async function wordDocument(file?: Blob) {
  const zip = new JSZip();
  let source = xml + '<w:document xmlns:w="' + wordNS + '"><w:body/></w:document>';
  if (file) {
    if (file.size > 12 * 1024 * 1024) throw new Error('笔记过大，请选取章节引用。');
    await zip.loadAsync(await file.arrayBuffer());
    const part = zip.file(main);
    if (!part) throw new Error('无法识别文档。');
    source = await part.async('string');
    if (source.length > 8_000_000 || /<!DOCTYPE/i.test(source)) throw new Error('暂不支持此文档。');
  } else {
    zip.file(
      '[Content_Types].xml',
      xml +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    zip.file(
      '_rels/.rels',
      xml +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
  }
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  const body = doc.getElementsByTagNameNS(wordNS, 'body')[0];
  if (!body || doc.querySelector('parsererror')) throw new Error('无法读取笔记正文。');
  return { doc, body, zip };
}

export async function wordText(file: Blob) {
  const { body } = await wordDocument(file);
  return Array.from(body.getElementsByTagNameNS(wordNS, 'p'), (p) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (n) => n.textContent).join(''),
  )
    .join('\n')
    .trim();
}

export async function writeParagraphs(text: string, file?: Blob) {
  const { doc, body, zip } = await wordDocument(file);
  const section =
    Array.from(body.children).find(
      (el) => el.namespaceURI === wordNS && el.localName === 'sectPr',
    ) ?? null;
  for (const line of text.split(/\r?\n/)) {
    const p = doc.createElementNS(wordNS, 'w:p');
    const r = doc.createElementNS(wordNS, 'w:r');
    const t = doc.createElementNS(wordNS, 'w:t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = line;
    r.append(t);
    p.append(r);
    body.insertBefore(p, section);
  }
  zip.file(main, new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

const proposal = z.object({
  courseId: z.string(),
  title: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(4000),
  document: z
    .object({ id: z.string().min(1).max(200), savedAt: z.number().int().nonnegative() })
    .optional(),
});

export async function confirmWorkspaceNote(
  scope: string,
  courseId: string,
  messageId: string,
  payload: unknown,
  openIds: string[],
) {
  const input = proposal.parse(payload);
  if (input.courseId !== courseId) throw new Error('这条建议属于另一门课。');
  const target = input.document;
  if (target && openIds.includes(target.id))
    throw new Error('请先保存并关闭这份文档，再确认追加，以免覆盖编辑。');
  const file = target ? await loadWorkspaceFile(scope, target.id) : undefined;
  const bytes = await writeParagraphs(input.text, file);
  return commitNoteProposal(
    scope,
    target?.id ?? 'agent-' + messageId,
    wordFilename(input.title),
    bytes,
    target?.savedAt,
  );
}
