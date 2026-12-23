import { wordDefaults } from '../data/word-defaults';
import JSZip from 'jszip';
import { z } from 'zod';
import { wordFilename } from '../lib/course-files';
import { commitNoteProposal, loadWorkspaceFile } from '../data/workspace-files';
import { recordChange } from '../data/workspace-history';

const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const main = 'word/document.xml';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export async function wordDocument(file?: Blob) {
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
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    );
    zip.file(
      'word/styles.xml',
      xml +
        '<w:styles xmlns:w="' +
        wordNS +
        '">' +
        wordDefaults +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>',
    );
    zip.file(
      'word/_rels/document.xml.rels',
      xml +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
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
  function element(tag: string, attrs: Record<string, string> = {}) {
    const node = doc.createElementNS(wordNS, 'w:' + tag);
    for (const [key, value] of Object.entries(attrs))
      node.setAttributeNS(wordNS, 'w:' + key, value);
    return node;
  }
  return { doc, body, zip, element };
}

export async function wordText(file: Blob) {
  const { body } = await wordDocument(file);
  return Array.from(body.getElementsByTagNameNS(wordNS, 'p'), (p) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (n) => n.textContent).join(''),
  )
    .join('\n')
    .trim();
}

export async function replaceWordFragment(file: Blob, original: string, replacement: string) {
  if (/[\r\n\t]/.test(original + replacement)) throw Error('Word 修改仅支持单段普通文字。');
  const { body, zip, doc } = await wordDocument(file);
  const found: { nodes: Element[]; start: number }[] = [];
  for (const paragraph of body.getElementsByTagNameNS(wordNS, 'p')) {
    const nodes = Array.from(paragraph.getElementsByTagNameNS(wordNS, 't'));
    const line = nodes.map((n) => n.textContent).join('');
    const start = line.indexOf(original);
    if (start < 0) continue;
    if (start !== line.lastIndexOf(original) || found.length)
      throw Error('原文出现多次，请指定更长的片段。');
    if (
      paragraph.parentElement !== body ||
      Array.from(paragraph.children).some((n) => n.localName !== 'pPr' && n.localName !== 'r') ||
      Array.from(paragraph.getElementsByTagNameNS(wordNS, 'r')).some((run) =>
        Array.from(run.children).some((n) => n.localName !== 'rPr' && n.localName !== 't'),
      )
    )
      throw Error('此段含表格、链接或特殊格式，请在编辑器中修改。');
    found.push({ nodes, start });
  }
  if (!found.length) throw Error('未找到完全匹配的段落，请重新读取。');
  const [{ nodes, start }] = found;
  let offset = 0;
  for (const node of nodes) {
    const value = node.textContent ?? '';
    const end = offset + value.length;
    if (end > start && offset < start + original.length) {
      node.textContent =
        value.slice(0, Math.max(0, start - offset)) +
        (offset <= start ? replacement : '') +
        value.slice(Math.max(0, start + original.length - offset));
      node.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    }
    offset = end;
  }
  zip.file(main, new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

export async function paragraphDocument(text: string, file?: Blob, layout?: 'answer') {
  const document = await wordDocument(file);
  const { doc, body, element } = document;
  // Set real document margins so exported copies match the editor.
  const answer = layout === 'answer' && !file;
  if (answer) {
    const section = element('sectPr');
    section.append(
      element('pgSz', { w: '10800', h: '15276' }),
      element('pgMar', {
        left: '600',
        right: '600',
        top: '540',
        bottom: '540',
        header: '240',
        footer: '240',
        gutter: '0',
      }),
    );
    body.append(section);
  }
  const section =
    Array.from(body.children).find(
      (el) => el.namespaceURI === wordNS && el.localName === 'sectPr',
    ) ?? null;
  for (const line of text.split(/\r?\n/)) {
    const p = doc.createElementNS(wordNS, 'w:p');
    const r = doc.createElementNS(wordNS, 'w:r');
    if (answer) {
      const paragraph = element('pPr');
      paragraph.append(element('spacing', { line: '360', lineRule: 'auto', after: '100' }));
      p.append(paragraph);
    }
    const t = doc.createElementNS(wordNS, 'w:t');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = line;
    r.append(t);
    p.append(r);
    body.insertBefore(p, section);
  }
  return document;
}

export async function writeParagraphs(text: string, file?: Blob) {
  const { doc, zip } = await paragraphDocument(text, file);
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
  actionId = messageId,
) {
  const input = proposal.parse(payload);
  if (input.courseId !== courseId) throw new Error('这条建议属于另一门课。');
  const target = input.document;
  if (target && openIds.includes(target.id))
    throw new Error('请先保存并关闭这份文档，再确认追加，以免覆盖编辑。');
  const file = target ? await loadWorkspaceFile(scope, target.id, target.savedAt) : undefined;
  const bytes = await writeParagraphs(input.text, file);
  const id = target?.id ?? 'agent-' + messageId;
  return recordChange(scope, actionId, target ? '追加笔记' : '新建笔记', [id], true, () =>
    commitNoteProposal(scope, id, wordFilename(input.title), bytes, target?.savedAt),
  );
}
