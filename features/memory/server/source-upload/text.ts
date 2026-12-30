import { createHash } from 'node:crypto';
import { replaceLoneUnicodeSurrogates } from '@/lib/server/prisma-json';
import type { SourceUploadKind } from '@/features/memory/server/source-packet';

// Keep the persistence boundary aligned with the server upload contract. The
// learn UI deliberately accepts smaller files, but a valid 220k-character API
// upload must not be silently truncated again during ingestion.
export const MAX_SOURCE_TEXT_CHARS = 220_000;

export function compact(input: string | null | undefined, maxChars: number): string {
  const text = replaceLoneUnicodeSurrogates(String(input || ''))
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1)).trim()}...`;
}

export function sentenceFragment(input: string | null | undefined, maxChars: number): string {
  return compact(input, maxChars).replace(/[。.!！？!?]+$/g, '');
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function computeSourceUploadHash(args: {
  sourceTitle: string;
  sourceKind?: SourceUploadKind;
  text: string;
  rawFileHash?: string | null;
}): string {
  const sourceKind = args.sourceKind || 'plain_text';
  const processedText = compact(args.text.trim(), MAX_SOURCE_TEXT_CHARS);
  return (
    args.rawFileHash?.trim() || sha256([args.sourceTitle, sourceKind, processedText].join('\n\n'))
  );
}

export function normalizeSpaces(input: string): string {
  return input.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function collapseSpaces(input: string): string {
  return input.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export function tokenize(input: string): string[] {
  const normalized = normalizeSpaces(input);
  const latin = normalized.match(/[a-z][a-z0-9_+\-]{1,}/g) || [];
  const han = normalized.match(/[\u3400-\u9fff]{2,}/g) || [];
  return Array.from(new Set([...latin, ...han])).slice(0, 80);
}

function stripExtension(name: string): string {
  return name.replace(/\.[a-z0-9]{1,8}$/i, '').trim();
}

export function cleanTitle(input: string, fallback = '上传资料'): string {
  const title = stripExtension(input).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return compact(title || fallback, 90);
}

function isDocumentTitleLine(line: string): boolean {
  const trimmed = collapseSpaces(line);
  if (trimmed.length < 8 || trimmed.length > 120) return false;
  if (!/[A-Za-z\u3400-\u9fff]/.test(trimmed)) return false;
  if (
    /\b(?:doi|https?:\/\/|received|accepted|published|department|university|e-?mail|abstract|references|nature machine intelligence|article)\b/i.test(
      trimmed,
    )
  ) {
    return false;
  }
  if ((trimmed.match(/,/g) || []).length > 1) return false;
  if (/^\d+\s*$/.test(trimmed)) return false;
  return true;
}

export function inferDocumentTitle(text: string): string | null {
  // Some PDF parsers flatten the whole first page into one line. Preserve the
  // common journal shape "Article <title> <First Author> <affiliation>" before
  // falling back to line-based title detection.
  const firstPageText = collapseSpaces(text.slice(0, 4_000));
  const inlineArticleTitle = firstPageText.match(
    /\bArticle\s+(.{8,180}?)\s+(?=[A-Z][A-Za-z'’.-]+\s+[A-Z][A-Za-z'’.-]+\s+\d)/,
  )?.[1];
  if (inlineArticleTitle && isDocumentTitleLine(inlineArticleTitle)) {
    return inlineArticleTitle;
  }

  const lines = text
    .split('\n')
    .slice(0, 90)
    .map((line) => collapseSpaces(line))
    .filter(Boolean);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!isDocumentTitleLine(line)) continue;
    const titleLines = [line];
    for (let offset = 1; offset <= 2; offset += 1) {
      const next = lines[index + offset];
      if (!next || !isDocumentTitleLine(next)) break;
      if (/\.$/.test(titleLines[titleLines.length - 1])) break;
      titleLines.push(next);
    }
    const title = titleLines.join(' ');
    const wordCount = title.split(/\s+/).length;
    if (wordCount >= 3 && wordCount <= 24) return title;
  }

  return null;
}
