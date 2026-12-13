import { notebookSections, withoutInlineImages } from '../ai/context';
import type { LocalNotebookDocument } from '../domain/models';
import { decodeNotebook } from '../lib/ink-notebook';
import { assetResolver, pageImageSource } from '../lib/notebook-images';
import { readLocalAsset } from './asset-storage';
import { MAX_CHAT_IMAGES } from './chat-images';
import { readChatFile, readPractice, type TemporaryFile } from './chat-temporary-files';
import { loadNotebookForReading } from './course-sync';
import { miniLectureManifestToRuntime } from './mini-lecture-persistence';
import { getNativeMiniLecture } from './platform-api-client';
import { getLocalRepository } from './repository';
import { loadWorkspaceFile, type WorkspaceRecord } from './workspace-files';

export function markdownFile(name: string, text: string) {
  if (!text.trim()) throw new Error('“' + name + '”暂无可添加的正文。');
  const stem = name
    .replace(/\.(md|markdown)$/i, '')
    .replace(/[/\\\r\n]/g, '-')
    .slice(0, 120);
  return [new File([text], stem + '.md', { type: 'text/markdown' })];
}

export async function notebookAttachments(doc: LocalNotebookDocument, pageNumber?: number) {
  const pages = new Map(doc.pages.map((p) => [p.id, p]));
  const resolve = assetResolver(doc.assets);
  const images: File[] = [];
  const sections: string[] = [];
  for (const [index, { id, title, text }] of notebookSections(doc).entries()) {
    if (pageNumber !== undefined && index + 1 !== pageNumber) continue;
    const page = pages.get(id);
    if (page && doc.notebook.kind === 'image') {
      const source = pageImageSource(doc, page, resolve);
      if (source) {
        if (images.length >= MAX_CHAT_IMAGES)
          throw new Error('一次最多添加 ' + MAX_CHAT_IMAGES + ' 张图片，请分批添加讲义截图。');
        const url = typeof source === 'string' ? source : await readLocalAsset(source);
        const mime = url?.match(/^data:(image\/[\w.+-]+);base64,/i)?.[1];
        if (!url || !mime) throw new Error('无法读取第' + (index + 1) + '页图片。');
        const bytes = Uint8Array.from(atob(url.split(',')[1]), (char) => char.charCodeAt(0));
        images.push(
          new File([bytes], doc.notebook.name + ' - 第' + (index + 1) + '页.' + mime.slice(6), {
            type: mime,
          }),
        );
      }
    }
    const speech =
      page?.actions.flatMap((action) => {
        const item = action as { type?: string; text?: string } | null;
        return item?.type === 'speech' && typeof item.text === 'string' ? [item.text] : [];
      }) ?? [];
    const body = withoutInlineImages([text, ...speech].filter(Boolean).join('\n\n'));
    if (body.trim()) sections.push([title && '## ' + title, body].filter(Boolean).join('\n\n'));
  }
  if (!sections.length && images.length) return images;
  return [...markdownFile(doc.notebook.name, sections.join('\n\n')), ...images];
}

export async function notebookFiles(courseId: string, id: string) {
  const doc = await loadNotebookForReading(await getLocalRepository(), id);
  if (doc?.notebook.courseId !== courseId || doc.notebook.id !== id)
    throw new Error('无法读取这份课程资料。');
  return notebookAttachments(doc);
}

export async function savedFiles(scope: string, row: WorkspaceRecord) {
  const file = await loadWorkspaceFile(scope, row.id);
  if (row.kind !== 'ink') return [file];
  const { renderHandwritingPage } = await import('./handwriting-answer');
  const { pages } = await decodeNotebook(row.id, file);
  const canvas = document.createElement('canvas');
  const images: File[] = [];
  for (const [index, page] of pages.entries()) {
    if (!renderHandwritingPage(canvas, page)) continue;
    if (images.length >= MAX_CHAT_IMAGES)
      throw new Error('手写笔记超过 ' + MAX_CHAT_IMAGES + ' 页，请分批导出为图片后添加。');
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('无法读取手写笔记。');
    images.push(new File([blob], row.name + ' - 第' + (index + 1) + '页.png', { type: blob.type }));
  }
  if (!images.length) throw new Error('这份手写笔记还没有笔迹。');
  return images;
}

export async function loadChatLecture(id: string) {
  const repository = await getLocalRepository();
  return (
    (await repository.loadMiniLectureDeck(id)) ??
    miniLectureManifestToRuntime(await getNativeMiniLecture(id))
  );
}

export async function temporaryFiles(scope: string, row: TemporaryFile) {
  if (row.scope !== scope) throw new Error('临时文件不可用。');
  if (row.kind === 'practice') return markdownFile(row.name, (await readPractice(scope, row)).text);
  if (row.kind === 'lecture') {
    const deck = await loadChatLecture(row.deckId);
    const text = deck.pages
      .map((page) =>
        [
          '## ' + page.title,
          ...page.actions.flatMap((action) => (action.type === 'speech' ? [action.text] : [])),
        ].join('\n\n'),
      )
      .join('\n\n');
    return markdownFile(row.name, text);
  }
  return [await readChatFile(scope, row)];
}

export async function conversationFiles(id: string, title: string) {
  const messages = await (await getLocalRepository()).listMessages(id);
  return markdownFile(
    title,
    messages
      .filter((m) => m.conversationId === id && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => (m.role === 'user' ? '## 我' : '## Agent') + '\n\n' + m.text)
      .join('\n\n'),
  );
}
