import { invoke, isTauri } from '@tauri-apps/api/core';
import JSZip from 'jszip';
import { maxBytes } from './word-paste-data';

const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function macWordPaste() {
  return isTauri() && /Mac/.test(navigator.platform);
}

// The Word selection is a separate document, not a link to the original.
// Accept only a bounded, non-macro DOCX. Never dereference clipboard URLs.
export async function selectionFile(plain: string, attachment?: File) {
  if (!attachment && (!macWordPaste() || !plain)) return;
  if (attachment && attachment.size > maxBytes) return;
  const bytes = attachment
    ? await attachment.arrayBuffer()
    : await invoke<ArrayBuffer>('word_paste_package', { plain });
  if (!bytes.byteLength || bytes.byteLength > maxBytes) return;
  const zip = await JSZip.loadAsync(bytes);
  const parts = Object.keys(zip.files);
  if (
    parts.length > 2048 ||
    parts.some((p) => /vbaProject|word\/(?:activeX|embeddings)\//i.test(p))
  )
    return;
  const types = await zip.file('[Content_Types].xml')?.async('string');
  if (!types?.includes('wordprocessingml.document.main+xml') || /macroEnabled/i.test(types)) return;
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml || xml.length > maxBytes || /<w:(?:altChunk|object)\b/.test(xml)) return;
  // Only native text selections should fall through to the inline clipboard.
  if (
    !attachment &&
    !/<w:(?:drawing|pict|tbl|txbxContent|pageBreakBefore)\b|<w:br\b[^>]*w:type="page"|<m:oMath\b/.test(
      xml,
    ) &&
    !/<w:p[ >][\s\S]*?<w:p[ >]/.test(xml)
  )
    return;
  return new File([bytes], 'Word 选区.docx', { type: mime });
}

export type WordLayoutData = {
  pages: number[];
  fields: Record<string, Record<string, string>>;
};

// Bind the request to the original clipboard bytes, before font and equation
// preparation. Word may have replaced its clipboard while we were preparing it.
export async function activeWordLayout(file: File, plain: string) {
  const digest = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
  );
  return invoke<WordLayoutData | null>('word_paste_layout', { plain, digest }).catch(() => null);
}
