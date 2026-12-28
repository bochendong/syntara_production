import { entryKey, type Entry } from './workspace-directory';

export type SearchBody = { pages: string[]; total?: number };
type Passage = {
  text: string;
  offset: number;
  page?: number;
  pages?: number;
  nextOffset?: number;
  counts: Map<string, number>;
  length: number;
};
export type DocumentIndex = { passages: Passage[]; size: number; partial: boolean };
type Hit = { entry: Entry; passage: Passage; score: number };

const normalize = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
function tokens(text: string) {
  const terms: string[] = [];
  for (const match of normalize(text).matchAll(
    /\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}_])+/gu,
  )) {
    const word = match[0];
    if (/^\p{Script=Han}/u.test(word) && word.length > 1) {
      const chars = Array.from(word);
      for (let i = 1; i < chars.length; i++) terms.push(chars[i - 1] + chars[i]);
    } else terms.push(word);
  }
  return terms;
}

// A lookup like "define X1" can also be answered by a test that uses X1.
// Keep names and complete alternative phrases, not isolated "define", "make"
// or numbers. Check each passage before the best hit per document is chosen.
function declarationTargets(phrases: string[]) {
  const declaration =
    /^\(?\s*(?:define(?:-struct)?|def|class|const|let|var)\s+\(?\s*([a-z_][\w-]*[?!]?)(?=$|[():=]|\s+.*\)$)/;
  const names = phrases.map((phrase) => declaration.exec(phrase)?.[1]);
  if (!phrases.length || (!names[0] && !names.includes(phrases[0]))) return;
  const targets = new Set<string>();
  for (const [i, phrase] of phrases.entries()) {
    const name = names[i];
    if (name) targets.add(name);
    else if (!/^(?:define(?:-struct)?|def|class|const|let|var|make|\d+)$/.test(phrase))
      targets.add(phrase);
  }
  return [...targets].map((target) => {
    const escaped = target.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
    return new RegExp('(?:^|[^\\w?!-])' + escaped + '(?![\\w?!-])');
  });
}

function buildIndex({ pages, total }: SearchBody): DocumentIndex {
  const passages: Passage[] = [];
  let size = 0;
  let partial = total !== undefined && (total > pages.length || pages.some((page) => !page.trim()));
  for (const [index, text] of pages.entries()) {
    const limit = Math.min(text.length, 600000 - size);
    if (limit < text.length) partial = true;
    for (let offset = 0; offset < limit; ) {
      let end = Math.min(limit, offset + 1200);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      const body = text.slice(offset, end);
      if (body.trim()) {
        const words = tokens(body);
        const counts = new Map<string, number>();
        for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
        passages.push({
          text: body,
          offset,
          counts,
          length: words.length,
          nextOffset: end < text.length ? end : undefined,
          page: total ? index + 1 : undefined,
          pages: total,
        });
      }
      if (offset + 1200 >= limit) break;
      offset = end - 160;
      if (/[\uDC00-\uDFFF]/.test(text[offset])) offset--;
    }
    size += limit;
    if (size >= 600000) {
      if (index + 1 < pages.length) partial = true;
      break;
    }
  }
  return { passages, size, partial };
}

// Query expansion comes from the course Agent. Rank actual passages locally
// with BM25, favor the original phrase and return one passage per source.
export class WorkspaceIndex {
  private bodies = new Map<string, { body: SearchBody; size: number }>();
  private bodySize = 0;

  // Only after resolving the visible entry in a fresh catalog. Never cache images.
  async text(scope: string, entry: Entry, load: () => Promise<SearchBody>) {
    if (entry.version === undefined) return load();
    const key = entryKey(scope, entry);
    const cached = this.bodies.get(key);
    if (cached) return cached.body;
    const body = await load();
    const size = body.pages.reduce((sum, page) => sum + page.length, 0);
    if (size && size <= 400000 && !this.bodies.has(key)) {
      while (this.bodies.size >= 24 || this.bodySize + size > 1600000) {
        const oldest = this.bodies.keys().next().value;
        if (oldest === undefined) break;
        this.bodySize -= this.bodies.get(oldest)!.size;
        this.bodies.delete(oldest);
      }
      this.bodies.set(key, { body, size });
      this.bodySize += size;
    }
    return body;
  }

  private cache = new Map<string, DocumentIndex>();
  private size = 0;

  async document(
    scope: string,
    entry: Entry,
    load: (entry: Entry) => Promise<SearchBody>,
    deadline: number,
  ) {
    const key = entryKey(scope, entry);
    let index = this.cache.get(key);
    if (!index) {
      if (Date.now() > deadline) throw new Error('本次索引时间已到');
      index = buildIndex(await load(entry));
      if (index.passages.length && entry.version !== undefined) {
        while (this.cache.size >= 250 || this.size + index.size > 3000000) {
          const oldest = this.cache.keys().next().value;
          if (oldest === undefined) break;
          this.size -= this.cache.get(oldest)!.size;
          this.cache.delete(oldest);
        }
        if (!this.cache.has(key)) {
          this.cache.set(key, index);
          this.size += index.size;
        }
      }
    }
    return index;
  }

  async search(
    scope: string,
    entries: Entry[],
    query: string,
    related: string[],
    load: (entry: Entry) => Promise<SearchBody>,
    exact = false,
    requirePhrase = false,
  ) {
    const phrases = [...new Set([query, ...related].map(normalize).filter(Boolean))];
    // Match English identifiers as words. Keep literal lookup for symbols,
    // single Han characters and explicitly requested substring searches.
    const boundaries = phrases.map((phrase) =>
      !exact && /^\w+$/.test(phrase) ? new RegExp('\\b' + phrase + '\\b') : null,
    );
    const targets = exact ? undefined : declarationTargets(phrases);
    const terms = new Map<string, number>();
    for (const [i, phrase] of phrases.entries())
      for (const term of tokens(phrase)) if (!terms.has(term)) terms.set(term, i ? 0.65 : 1);
    const docs: { entry: Entry; passages: Passage[] }[] = [];
    const frequency = new Map<string, number>();
    let count = 0,
      length = 0,
      incomplete = 0;
    const start = Date.now();
    let lastYield = start;
    for (const entry of entries) {
      if (Date.now() - lastYield > 25) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = Date.now();
      }
      if (entry.kind === 'directory') continue;
      if (entry.row.kind === 'ink' || entry.row.kind === 'image') {
        incomplete++;
        continue;
      }
      let index: DocumentIndex;
      try {
        index = await this.document(scope, entry, load, start + 6000);
      } catch {
        incomplete++;
        continue;
      }
      if (index.partial || !index.passages.length) incomplete++;
      docs.push({ entry, passages: index.passages });
      for (const passage of index.passages) {
        length += passage.length;
        count++;
        for (const term of terms.keys())
          if (passage.counts.has(term)) frequency.set(term, (frequency.get(term) ?? 0) + 1);
      }
      if (length > 4000000) {
        incomplete++;
        break;
      }
    }
    const average = length / count || 1;
    const hits: Hit[] = [];
    for (const { entry, passages } of docs) {
      let best: Hit | undefined;
      const required = entry.root === '讲义' ? targets : undefined;
      for (const passage of passages) {
        const text = normalize(passage.text);
        if (exact && !text.includes(phrases[0])) continue;
        if (required && !required.some((target) => target.test(text))) continue;
        let score = 0;
        for (const [term, weight] of terms) {
          const tf = passage.counts.get(term);
          if (!tf) continue;
          const idf = Math.log(
            1 + (count - frequency.get(term)! + 0.5) / (frequency.get(term)! + 0.5),
          );
          score +=
            (weight * idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * passage.length) / average));
        }
        let phraseScore = 0;
        for (const [i, phrase] of phrases.entries()) {
          if (boundaries[i]?.test(text) ?? text.includes(phrase)) phraseScore += i ? 2 : 5;
        }
        if (requirePhrase && !required && !phraseScore) continue;
        score += phraseScore;
        if (score > (best?.score ?? 0)) best = { entry, passage, score };
      }
      if (best) hits.push(best);
    }
    return { hits: hits.sort((a, b) => b.score - a.score).slice(0, 4), incomplete };
  }
}

// Never persist a second copy of a student's documents. A new repository
// session gets a new cache. A fresh scoped catalog gates every lookup.
const indexes = new WeakMap<object, WorkspaceIndex>();
export function workspaceIndex(repository: object) {
  let index = indexes.get(repository);
  if (!index) {
    index = new WorkspaceIndex();
    indexes.set(repository, index);
  }
  return index;
}
