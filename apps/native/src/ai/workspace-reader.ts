import type { WorkspaceRequest } from '../../../../lib/workspace-read';
import { readDirectory, loadWorkspaceFile } from '../data/workspace-files';
import { listChatFiles } from '../data/chat-temporary-files';
import { notebookAttachments, temporaryFiles } from '../data/workspace-chat-files';
import { prepareChatImage } from '../data/chat-images';
import { notebookSections, searchAliases } from './context';
import { workspaceIndex, type SearchBody } from './workspace-index';
import { fileProfiles } from './workspace-profile';
import {
  directoryEntries,
  directoryItems,
  listDirectory,
  type Entry,
  type FileRoot,
  type WorkspaceHandles,
} from './workspace-directory';
import type { ReadContext } from './workspace';
import type { WorkspaceMatch, WorkspaceResponse } from './types';

type Page = { text: string; pages?: number; image?: string; needsImage?: boolean };

function editable(entry: Entry) {
  if (
    entry.root === '笔记' &&
    entry.kind === 'file' &&
    !entry.row.id.startsWith('handout:') &&
    (entry.row.kind === 'doc' || entry.row.kind === 'text')
  )
    return entry.row.kind;
}

async function sourceFile(ctx: ReadContext, entry: Extract<Entry, { kind: 'file' | 'temporary' }>) {
  return entry.kind === 'file'
    ? (ctx.storage?.loadWorkspaceFile ?? loadWorkspaceFile)(ctx.scope, entry.row.id, entry.version)
    : (await temporaryFiles(ctx.scope, entry.row))[0];
}

async function readPage(
  ctx: ReadContext,
  entry: Entry,
  page: number,
  visual: boolean,
): Promise<Page> {
  if (entry.kind === 'directory') throw Error();
  const id = entry.row.id;
  if (entry.kind === 'notebook') {
    let doc = await ctx.repository.loadNotebookDocument(id);
    if (doc && entry.version !== undefined && doc.notebook.updatedAt !== entry.version)
      throw Error();
    if (!doc?.pages.length && !doc?.markdownSections.length && ctx.syncedNotebook) {
      const archive = await ctx.syncedNotebook(id);
      if (archive) doc = { ...archive, pages: archive.notebookPages };
    }
    if (!doc || doc.notebook.id !== id || doc.notebook.courseId !== ctx.workspace.course.id)
      throw Error();
    const paged = doc.notebook.kind === 'image';
    if (!paged && page !== 1) throw Error();
    const files = await notebookAttachments(doc, paged ? page : undefined);
    const picture = files.find((file) => file.type.startsWith('image/'));
    return {
      pages: paged ? notebookSections(doc).length : undefined,
      text: (await files.find((file) => file.type.startsWith('text/'))?.text()) ?? '',
      image: picture && visual ? (await prepareChatImage(picture)).dataBase64 : undefined,
      needsImage: !!picture,
    };
  }
  const kind = entry.row.kind;
  const file = await sourceFile(ctx, entry);
  if (kind === 'pdf') {
    const { readPdfPage } = await import('../data/workspace-pdf');
    return { ...(await readPdfPage(file, page, visual)), needsImage: true };
  }
  if (kind === 'slides') {
    const { slidePages } = await import('../data/office');
    const slides = await slidePages(file);
    if (!slides[page - 1]) throw Error();
    return { text: slides[page - 1], pages: slides.length };
  }
  if (kind === 'ink') {
    const { decodeNotebook } = await import('../lib/ink-notebook');
    const { renderHandwritingPage } = await import('../data/handwriting-answer');
    const { pages } = await decodeNotebook(id, file);
    if (!pages[page - 1]) throw Error();
    if (!visual) return { text: '', pages: pages.length, needsImage: true };
    const canvas = document.createElement('canvas');
    if (!renderHandwritingPage(canvas, pages[page - 1]))
      return { text: '本页没有笔迹。', pages: pages.length };
    return {
      text: '',
      image: canvas.toDataURL('image/jpeg', 0.83).split(',')[1],
      pages: pages.length,
      needsImage: true,
    };
  }
  if (page !== 1) throw Error();
  if (kind === 'image')
    return {
      text: '',
      needsImage: true,
      image: visual ? (await prepareChatImage(file)).dataBase64 : undefined,
    };
  if (kind === 'doc') {
    const { wordText } = await import('./workspace-word');
    return { text: await wordText(file) };
  }
  return { text: await file.text() };
}

export function textRange(text: string, offset: number) {
  if (offset > 0 && offset >= text.length) throw Error('偏移量超出正文');
  let end = Math.min(text.length, offset + 4400);
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  return { text: text.slice(offset, end), nextOffset: end < text.length ? end : undefined };
}

function reusable(entry: Entry) {
  if (entry.kind === 'directory') return false;
  if (entry.kind === 'notebook') return entry.row.kind === 'markdown';
  return ['doc', 'slides', 'text'].includes(entry.row.kind);
}

function indexText(ctx: ReadContext, entry: Entry) {
  const load = () => extractText(ctx, entry);
  return reusable(entry) ? workspaceIndex(ctx.repository).text(ctx.scope, entry, load) : load();
}

async function extractText(ctx: ReadContext, entry: Entry): Promise<SearchBody> {
  if (entry.kind === 'file' || entry.kind === 'temporary') {
    if (entry.row.kind === 'pdf') {
      const { pdfSearchText } = await import('../data/workspace-pdf');
      return pdfSearchText(await sourceFile(ctx, entry));
    }
    if (entry.row.kind === 'slides') {
      const { slidePages } = await import('../data/office');
      const pages = await slidePages(await sourceFile(ctx, entry));
      return { pages, total: pages.length };
    }
  }
  return { pages: [(await readPage(ctx, entry, 1, false)).text] };
}

async function searchText(
  ctx: ReadContext,
  handles: WorkspaceHandles,
  root: FileRoot,
  entries: Entry[],
  request: WorkspaceRequest,
  partial: boolean,
  catalog: Entry[] = entries,
): Promise<WorkspaceMatch[]> {
  const { query } = request;
  const related = request.related ?? searchAliases(query);
  const { hits, incomplete } = await workspaceIndex(ctx.repository).search(
    ctx.scope,
    entries,
    query,
    related,
    (entry) => indexText(ctx, entry),
    request.related?.length === 0,
  );
  const warning = incomplete || partial ? '部分资料没有可检索文字或尚未完整索引。' : '';
  if (!hits.length)
    return [
      { folder: root, title: query, text: '未检索到匹配段落。' + warning, unavailable: true },
    ];
  const profiles = request.overview
    ? await fileProfiles(
        ctx,
        hits.map((hit) => hit.entry),
        catalog,
        (entry) => indexText(ctx, entry),
      )
    : null;
  return hits.map(({ entry, passage }, i) => {
    const { text, offset, nextOffset, page, pages } = passage;
    const id = handles.expose(ctx.scope, entry);
    return {
      folder: root,
      title: entry.path.slice(root.length + 1) + (page ? ' · 第' + page + '/' + pages + '页' : ''),
      text: [
        i === 0 ? warning : '',
        profiles ? '概览 ' + JSON.stringify(profiles.get(entry)) + '\n正文节选' : '',
        text,
      ]
        .filter(Boolean)
        .join('\n'),
      target: { kind: entry.kind, id: entry.row.id },
      location: {
        id,
        path: entry.path.slice(0, 600),
        query,
        offset,
        editable: profiles || (i === 0 && warning) ? undefined : editable(entry),
        nextOffset,
        page,
        pages,
        movable: handles.movable(ctx.scope, id) ? [id] : undefined,
      },
      ...(root === '笔记' && entry.kind === 'file' && entry.row.kind === 'doc'
        ? { document: { id: entry.row.id, savedAt: entry.row.savedAt } }
        : {}),
    };
  });
}

async function readEntry(
  ctx: ReadContext,
  handles: WorkspaceHandles,
  entry: Entry,
  request: WorkspaceRequest,
  images: WorkspaceResponse['images'],
): Promise<WorkspaceMatch> {
  const { page = 1, offset = 0, folder } = request;
  const location = { id: handles.expose(ctx.scope, entry), path: entry.path.slice(0, 600), offset };
  const title = entry.path.slice(folder.length + 1);
  const missing = (text: string) => ({ folder, title, location, text, unavailable: true });
  try {
    let content: Page;
    if (reusable(entry)) {
      const body = await indexText(ctx, entry);
      const text = body.pages[page - 1];
      if (text === undefined || (body.total && !text)) throw Error();
      content = { text, pages: body.total };
    } else content = await readPage(ctx, entry, page, images.length < ctx.imageSlots && !offset);
    const range = textRange(content.text, offset);
    let imageNumber: number | undefined;
    if (content.image && content.image.length <= 2800000) {
      images.push({
        name: location.id + '-' + page + '.jpg',
        mimeType: 'image/jpeg',
        dataBase64: content.image,
      });
      imageNumber = 4 - ctx.imageSlots + images.length;
    }
    const note = imageNumber
      ? '见附图 ' + imageNumber + '。'
      : content.needsImage && !offset
        ? '图片超出本轮容量，未提供。'
        : '';
    if (!imageNumber && !range.text.trim()) return missing(note || '本页没有可读正文。');
    return {
      folder,
      title: content.pages ? title + ' · 第' + page + '/' + content.pages + '页' : title,
      target: { kind: entry.kind, id: entry.row.id },
      text: [range.text, note].filter(Boolean).join('\n'),
      location: {
        ...location,
        editable: editable(entry),
        movable: handles.movable(ctx.scope, location.id) ? [location.id] : undefined,
        page: content.pages ? page : undefined,
        pages: content.pages,
        nextOffset: range.nextOffset,
        imageNumber,
      },
      ...(folder === '笔记' && entry.kind === 'file' && entry.row.kind === 'doc'
        ? { document: { id: entry.row.id, savedAt: entry.row.savedAt } }
        : {}),
    };
  } catch {
    return missing('无法读取此版本、页码或位置。请核对目录后重试。');
  }
}

export async function exploreFiles(
  ctx: ReadContext,
  handles: WorkspaceHandles,
  root: FileRoot,
  request: WorkspaceRequest,
  images: WorkspaceResponse['images'],
  search: () => Promise<WorkspaceMatch[]>,
): Promise<WorkspaceMatch[]> {
  const { scope, workspace, layers } = ctx;
  const { query, id, list } = request;
  const directory = await (ctx.storage?.readDirectory ?? readDirectory)(scope).catch(() => null);
  const temporary = root === '临时文件' ? await listChatFiles(scope) : [];
  const entries = directoryEntries(
    root,
    workspace.notebooks,
    layers.privateNotebookIds,
    directory ?? { folders: [], documents: [] },
    temporary,
  );
  const selected = id ? handles.find(scope, entries, id) : undefined;
  const unavailable = (text: string) => [
    { folder: root, title: query || root, text, unavailable: true },
  ];
  if (id && !selected) return unavailable('文件编号不存在、已更改或不可访问。请重新列目录。');
  if (request.overview) {
    if (request.page || (selected && selected.kind !== 'directory' && request.offset))
      return unavailable('概览不需要页码或文件正文偏移。');
    const offset = request.offset ?? 0;
    const file = selected && selected.kind !== 'directory' ? selected : undefined;
    const candidates = file
      ? [file]
      : directoryItems(entries, request, selected).slice(offset, offset + 6);
    const otherRoots: FileRoot[] =
      root === '临时文件' ? ['讲义', '笔记'] : [root === '笔记' ? '讲义' : '笔记'];
    const catalog = [
      ...entries,
      ...otherRoots.flatMap((other) =>
        directoryEntries(
          other,
          workspace.notebooks,
          layers.privateNotebookIds,
          directory ?? { folders: [], documents: [] },
          [],
        ),
      ),
    ];
    if (query && !list && !file && !offset) {
      const searchable = selected
        ? entries.filter((e) => e.path.startsWith(selected.path + '/'))
        : entries;
      const hits = await searchText(ctx, handles, root, searchable, request, !directory, catalog);
      if (hits.some((hit) => !hit.unavailable)) return hits;
    }
    const profiles = await fileProfiles(ctx, candidates, catalog, (entry) => indexText(ctx, entry));
    if (!file)
      return [listDirectory(scope, handles, entries, request, selected, !directory, profiles)];
    const handle = handles.expose(scope, file);
    return [
      {
        folder: root,
        title: file.row.name + ' · 概览',
        text: JSON.stringify(profiles.get(file)).slice(0, 4000),
        target: { kind: file.kind, id: file.row.id },
        location: {
          id: handle,
          path: file.path.slice(0, 600),
          overview: true,
          movable: handles.movable(scope, handle) ? [handle] : undefined,
        },
      },
    ];
  }
  if (
    request.related?.length ||
    (request.related && query && !list && !request.page && !request.offset)
  ) {
    if (!query || list || request.offset || request.page)
      return unavailable('请提供全文检索关键词，勿同时列目录或翻页。');
    const candidates = !selected
      ? entries
      : selected.kind === 'directory'
        ? entries.filter((e) => e.path.startsWith(selected.path + '/'))
        : [selected];
    return searchText(ctx, handles, root, candidates, request, !directory);
  }
  if (list || selected?.kind === 'directory') {
    if (request.page || (selected && selected.kind !== 'directory'))
      return unavailable('请使用目录编号列目录。');
    return [listDirectory(scope, handles, entries, request, selected, !directory)];
  }
  if (selected) return [await readEntry(ctx, handles, selected, request, images)];
  if (!query && ctx.activeNote?.folder === root) {
    const current = entries.find((e) => e.kind !== 'directory' && e.row.id === ctx.activeNote?.id);
    return current
      ? [await readEntry(ctx, handles, current, request, images)]
      : unavailable('当前文件尚未保存或已不可用。');
  }
  if (request.offset) return unavailable('续读需要指定文件编号。');
  const key = query.normalize('NFKC').toLowerCase();
  const named = entries.filter(
    (e) => e.kind !== 'directory' && e.row.name.normalize('NFKC').toLowerCase().includes(key),
  );
  if (query && named.length === 1)
    return [await readEntry(ctx, handles, named[0], request, images)];
  if (query && !named.length && !request.page)
    return searchText(ctx, handles, root, entries, request, !directory);
  if (root === '临时文件' || (query && named.length > 1))
    return [listDirectory(scope, handles, entries, request, undefined, !directory)];
  if (request.page) return unavailable('请先列目录确认文件编号，再指定页码。');
  // Preserve content search for a topic that is not a file name. Attach handles so
  // the next round can inspect the complete document, including sibling sections.
  const rows = await search();
  return rows.map((row) => {
    const entry = entries.find((e) => e.kind === row.target?.kind && e.row.id === row.target.id);
    return entry
      ? {
          ...row,
          location: { query, id: handles.expose(scope, entry), path: entry.path.slice(0, 600) },
        }
      : row;
  });
}
