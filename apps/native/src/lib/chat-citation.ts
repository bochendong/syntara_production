// Navigation hints stay out of the model request. Never put the query or a
// second copy of the source text into a synced message to support highlighting.
export type Citation = { chunkId?: string; paragraph?: string; page?: number };

function plain(text: string) {
  return text
    .normalize('NFKC')
    .replace(/^\s*(?:#{1,6}|[-*+]|\d+[.)])\s+/, '')
    .replace(/[\s*`]/g, '');
}

// A compact layout hint for a whole line. Resolve only inside the requested
// document and only if exactly one rendered paragraph matches.
export function paragraphKey(text: string) {
  const value = plain(text);
  if (value.length < 4) return;
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return value.length + '-' + (hash >>> 0).toString(36);
}

export function passageKey(text: string, query = '') {
  const needle = plain(query).toLowerCase();
  for (const line of text.split('\n')) {
    if (needle && !plain(line).toLowerCase().includes(needle)) continue;
    const key = paragraphKey(line);
    if (key) return key;
  }
}

export function workspaceCitation(metadata?: Record<string, unknown>): Citation | undefined {
  const page = metadata?.workspacePage;
  const paragraph = metadata?.workspaceParagraph;
  if (typeof page === 'number' && Number.isSafeInteger(page) && page > 0) return { page };
  if (typeof paragraph === 'string' && /^\d{1,6}-[a-z0-9]{1,7}$/.test(paragraph))
    return { paragraph };
}
