import { chatFileKind } from './chat-files';

export function officeKind(file: File) {
  const kind = chatFileKind(file);
  return kind === 'doc' || kind === 'slides' ? kind : null;
}

export async function materialText(file: File) {
  const kind = officeKind(file);
  if (!kind) return file.text();
  const { slidesText, officeArchive } = await import('./office');
  if (kind === 'slides') return slidesText(file);
  await officeArchive(file);
  const { wordText } = await import('../ai/workspace-word');
  const text = await wordText(file);
  if (!text) throw new Error('Word 文档没有可提取文字');
  return text;
}
