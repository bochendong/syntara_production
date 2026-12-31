import { wordDocument } from '../../ai/workspace-word';
import { MAX_CHAT_IMAGES, prepareChatImage, type PendingChatImage } from '../../data/chat-images';
import { isWordQuestion } from './word-question';
import { toLatex } from '../word-equation-edit';
import { tableEquationValue } from '../problem-bank/table-equation';
import { answerTableCells, type WordAnswerTable } from './word-table-answer';
import { isWrittenGrid, writtenNotes } from '../problem-bank/written-grid';

// Only material in the main answer body belongs in the grading request. In particular,
// don't upload the DOCX package, metadata, deleted pictures or external relationships.
export function wordAnswerBody(
  body: Element,
  mode: 'chat' | 'bank' | 'cell' | 'handout' | 'rich-cell' = 'chat',
  ids: string[] = [],
) {
  const cell = mode === 'cell' || mode === 'rich-cell';
  function read(node: Element): string {
    const children = () => Array.from(node.children, read);
    if (
      (mode === 'cell' || mode === 'bank') &&
      ['drawing', 'pict', 'object'].includes(node.localName)
    )
      throw new Error('题库文字作答不支持内嵌图片，请移除图片或改用拍照提交。');
    switch (node.localName) {
      case 'sdt':
        return isWordQuestion(node) ? '' : children().join('');
      case 'oMath':
        try {
          const latex = toLatex(node);
          return cell ? tableEquationValue(latex) : '$' + latex + '$';
        } catch {
          throw new Error('这份答案中有无法识别的公式，请改用文字或手写该公式。');
        }
      case 'del':
      case 'moveFrom':
      case 'instrText':
        return '';
      case 't':
        return node.textContent ?? '';
      case 'tab':
        return '\t';
      case 'br':
      case 'cr':
        return '\n';
      case 'p':
        return children().join('') + '\n';
      case 'tr':
        return (
          Array.from(node.children)
            .filter((n) => n.localName === 'tc')
            .map((n) => read(n).trim())
            .join(' | ') + '\n'
        );
      case 'drawing': {
        const blip = node.getElementsByTagNameNS('*', 'blip')[0];
        const id = blip?.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'embed',
        );
        if (!id) throw new Error('请将绘图替换为 PNG 或 JPEG 图片后再提交。');
        ids.push(id);
        return '【图' + ids.length + '】';
      }
      default:
        return node.localName.endsWith('Pr') ? '' : children().join('');
    }
  }
  const raw = read(body);
  const text = cell ? raw.replace(/\n$/, '') : raw.trim();
  if (mode === 'chat' && text.length > 3600)
    throw new Error('作答超过 3600 字，请精简后再提交。完整内容已保存在本机。');
  return { text, ids };
}

export async function readBankWordTable(
  file: Blob,
  content: WordAnswerTable['content'],
): Promise<Record<string, string>> {
  const { body } = await wordDocument(file);
  if (!body.children[0] || !isWordQuestion(body.children[0]))
    throw new Error('无法区分题面和作答，请重新打开本题。');
  return readTableCells(body, content);
}

// Embedded grids have their prompt outside the document. Only declared
// answer cells and the optional notes may supply text or image references.
export function readTableCells(
  body: Element,
  content: WordAnswerTable['content'],
  images?: string[],
) {
  const answers: Record<string, string> = {};
  for (const [key, cell] of answerTableCells(body, content)) {
    answers[key] = wordAnswerBody(cell, images ? 'rich-cell' : 'cell', images).text;
  }
  if (isWrittenGrid(content)) {
    const blocks = Array.from(body.children);
    answers[writtenNotes] = blocks
      .slice(blocks.findIndex((n) => n.localName === 'tbl') + 1)
      .filter((n) => n.localName === 'p')
      .map((n) => wordAnswerBody(n, images ? 'handout' : 'bank', images).text)
      .join('\n')
      .trim();
  }
  return answers;
}

export async function readBankWordAnswer(file: Blob): Promise<string> {
  const { body } = await wordDocument(file);
  // Unlike legacy chat drafts, bank documents are always opened with a tagged
  // question. Never grade the whole sheet if an export loses its boundary.
  if (!Array.from(body.children).some(isWordQuestion))
    throw new Error('无法区分题面和作答，请重新打开本题。');
  return wordAnswerBody(body, 'bank').text;
}

// Reuse the same embedded-media checks for course chat and bank grading.
// The editable file stays local. Only images actually referenced in the body
// are compressed and attached to the submission.
async function readAnswerFiles(
  file: Blob,
  available: number,
  mode: 'chat' | 'handout',
  table?: WordAnswerTable['content'],
) {
  const { body, zip } = await wordDocument(file);
  const ids: string[] = [];
  const text = table
    ? Object.values(readTableCells(body, table, ids)).join('\n')
    : wordAnswerBody(body, mode, ids).text;
  if (ids.length > available)
    throw new Error('每题最多提交 ' + MAX_CHAT_IMAGES + ' 张图片，手写作答占一张。');
  return { text, files: await embeddedWordImages(zip, ids) };
}

export async function embeddedWordImages(
  zip: Awaited<ReturnType<typeof wordDocument>>['zip'],
  ids: string[],
) {
  const files: File[] = [];
  if (ids.length) {
    const xml = await zip.file('word/_rels/document.xml.rels')?.async('string');
    const rels = new DOMParser().parseFromString(xml ?? '', 'application/xml');
    for (const id of ids) {
      const rel = Array.from(rels.documentElement.children).find(
        (r) => r.getAttribute('Id') === id,
      );
      const target = rel?.getAttribute('Target') ?? '';
      const path = target.startsWith('/') ? target.slice(1) : 'word/' + target;
      const ext = /^word\/media\/[^/]+\.(png|jpe?g|webp)$/i.exec(path)?.[1];
      const bytes =
        ext &&
        rel?.getAttribute('TargetMode') !== 'External' &&
        (await zip.file(path)?.async('arraybuffer'));
      if (!bytes) throw new Error('无法读取作答图片，请使用 PNG 或 JPEG 格式。');
      files.push(
        new File([bytes], '图' + (files.length + 1) + '.' + ext, {
          type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext),
        }),
      );
    }
  }
  return files;
}

export async function readWordAnswer(file: Blob, available = MAX_CHAT_IMAGES) {
  const { text, files } = await readAnswerFiles(file, available, 'chat');
  const images: PendingChatImage[] = [];
  for (const picture of files) images.push(await prepareChatImage(picture));
  return { text, images };
}

export async function bankWordImages(
  docx: string,
  maxBytes?: number,
  table?: WordAnswerTable['content'],
) {
  const { preparePhotoAnswer } = await import('../../../../../lib/problem-bank/photo-answer');
  const { files } = await readAnswerFiles(
    new Blob([Uint8Array.from(atob(docx), (c) => c.charCodeAt(0))]),
    4,
    'handout',
    table,
  );
  const images = [];
  for (const file of files) images.push(await preparePhotoAnswer(file, maxBytes));
  return images;
}
