import JSZip from 'jszip';
import { chatFileKind, MAX_CHAT_FILE_BYTES } from './chat-files';

export function officeKind(file: File) {
  const kind = chatFileKind(file);
  return kind === 'doc' || kind === 'slides' ? kind : null;
}

export async function officeArchive(file: File) {
  if (!file.size || file.size > MAX_CHAT_FILE_BYTES)
    throw new Error('请选择非空且不超过 10 MB 的文件');
  const zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(() => null);
  if (!zip?.file(officeKind(file) === 'doc' ? 'word/document.xml' : 'ppt/presentation.xml'))
    throw new Error('请检查文件格式，使用未加密的 .docx 或 .pptx');
  return zip;
}

export function officeXmlReader(zip: JSZip, label: string) {
  let remaining = 16_000_000;
  return async function read(path: string) {
    const part = zip.file(path);
    if (!part) throw new Error('缺少' + label + '内容');
    const xml = await new Promise<string>((resolve, reject) => {
      // JSZip exposes entry streaming at runtime but only declares the archive helper.
      const stream = (
        part as typeof part & { internalStream(type: 'string'): JSZip.JSZipStreamHelper<string> }
      ).internalStream('string');
      const chunks: string[] = [];
      stream
        .on('data', (chunk) => {
          remaining -= chunk.length;
          if (remaining < 0) {
            stream.pause();
            reject(new Error(label + '内容过长'));
            return;
          }
          chunks.push(chunk);
        })
        .on('error', reject)
        .on('end', () => resolve(chunks.join('')))
        .resume();
    });
    if (/<!DOCTYPE/i.test(xml)) throw new Error('无法读取' + label);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('无法读取' + label);
    return doc;
  };
}

export async function slidePages(file: File) {
  const zip = await officeArchive(file);
  const read = officeXmlReader(zip, '幻灯片');
  const manifest = await read('ppt/presentation.xml');
  const rels = await read('ppt/_rels/presentation.xml.rels');
  const targets = new Map(
    Array.from(rels.getElementsByTagNameNS('*', 'Relationship'), (el) => [
      el.getAttribute('Id'),
      el.getAttribute('Target'),
    ]),
  );
  const pages = [];
  for (const slide of manifest.getElementsByTagNameNS('*', 'sldId')) {
    const id = Array.from(slide.attributes).find(
      (attr) => attr.localName === 'id' && attr.namespaceURI,
    )?.value;
    const path = id && targets.get(id);
    if (!path || !/^(?:\/ppt\/)?slides\/[^/]+\.xml$/.test(path))
      throw new Error('无法读取幻灯片顺序');
    const doc = await read(path.startsWith('/') ? path.slice(1) : 'ppt/' + path);
    const text = Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
      Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''),
    )
      .join('\n')
      .trim();
    pages.push('第 ' + (pages.length + 1) + ' 页\n' + (text || '（无可提取文字）'));
  }
  if (!pages.length) throw new Error('演示文稿为空');
  return pages;
}

export async function slidesText(file: File) {
  return (await slidePages(file)).join('\n\n');
}

export async function materialText(file: File) {
  const kind = officeKind(file);
  if (!kind) return file.text();
  if (kind === 'slides') return slidesText(file);
  await officeArchive(file);
  const { wordText } = await import('../ai/workspace-word');
  const text = await wordText(file);
  if (!text) throw new Error('Word 文档没有可提取文字');
  return text;
}
