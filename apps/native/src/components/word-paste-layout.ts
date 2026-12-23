import type { WordLayoutData } from './word-paste-package';
import { matchesWordBody } from './word-paste-data';
import JSZip from 'jszip';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const w14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
const main = 'word/document.xml';
const child = (e: Element, name: string) =>
  [...e.children].find((c) => c.namespaceURI === w && c.localName === name);
const all = (e: Element, name: string) => Array.from(e.getElementsByTagNameNS(w, name));
const text = (e: Element) =>
  all(e, 't')
    .map((t) => t.textContent)
    .join('');
const serialize = (e: Element) => new XMLSerializer().serializeToString(e.ownerDocument);
function parse(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || doc.doctype) throw Error();
  return doc.documentElement;
}
function blocks(root: Element) {
  const body = child(root, 'body');
  if (!body) throw Error();
  // Repeated Word copies can insert an OLE_LINK bookmark across paragraphs,
  // with its end directly under body. This marker occupies no layout space.
  return [...body.children].filter(
    (e) => !['sectPr', 'bookmarkStart', 'bookmarkEnd'].includes(e.localName),
  );
}
// Compare the complete sequence, including blank lines, tables, equations
// and SDT identities. An ordinary partial selection must stay partial.
function fingerprint(root: Element) {
  const copy = root.cloneNode(true) as Element;
  for (const field of all(copy, 'sdt')) {
    const props = child(field, 'sdtPr');
    if (props && child(props, 'dataBinding')) {
      const id = child(props, 'id')?.getAttributeNS(w, 'val');
      if (!id) throw Error();
      field.textContent = '[' + id + ']';
    }
  }
  return JSON.stringify(
    blocks(copy).map((e) => [
      e.localName,
      e.textContent,
      all(e, 'tc').length,
      all(e, 'drawing').length,
    ]),
  );
}
async function asFile(zip: JSZip, file: File) {
  return new File(
    [await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })],
    file.name,
    { type: file.type },
  );
}
export type SelectionLayout = {
  original: File;
  display: File;
  hints: Map<string, 'table' | 'paragraph'>;
  incomplete: boolean;
};

// Word clears property-bound controls in its embedded selection. Only use
// values from the verified source and only for the exact same control.
// Do not import material outside the pasted selection (comments, metadata, etc.).
function fillFields(target: Element, source?: Element, verified?: Record<string, string>) {
  const values = new Map<string, string>(Object.entries(verified ?? {}));
  const key = (e: Element) => {
    const pr = child(e, 'sdtPr');
    const path = pr && child(pr, 'dataBinding')?.getAttributeNS(w, 'xpath');
    const id = pr && child(pr, 'id')?.getAttributeNS(w, 'val');
    return path && id ? id + ' ' + path : undefined;
  };
  for (const e of source ? all(source, 'sdt') : []) {
    const id = key(e);
    if (id) values.set(id, text(e));
  }
  for (const e of all(target, 'sdt')) {
    const id = key(e),
      value = id && values.get(id);
    const content = child(e, 'sdtContent');
    if (!value?.trim() || !content || text(e).trim()) continue;
    // Keep run properties, but detach the placeholder from the destination's
    // empty document properties so Word doesn't erase it again on open.
    const original = all(content, 'r')[0];
    if (child(content, 'p')) continue;
    const run = original ?? e.ownerDocument.createElementNS(w, 'w:r');
    if (!original) {
      const pr = child(e, 'sdtPr');
      const props = pr && child(pr, 'rPr');
      if (props) run.append(props.cloneNode(true));
    }
    for (const c of [...run.children]) if (c.localName !== 'rPr') c.remove();
    const t = e.ownerDocument.createElementNS(w, 'w:t');
    t.textContent = value;
    run.append(t);
    e.replaceWith(run);
  }
}

// Word only records automatic page starts in a saved file. Treat those as
// view hints. Never turn them into permanent manual page breaks on export.
function applyHints(
  root: Element,
  source: Element,
  hints: SelectionLayout['hints'],
  pages?: number[],
) {
  const starts = new Set(pages);
  const pasted = blocks(root);
  const doc = root.ownerDocument;
  const make = (name: string) => doc.createElementNS(w, 'w:' + name);
  for (const [i, ref] of blocks(source).entries()) {
    if (!i || !['p', 'tbl'].includes(ref.localName)) continue;
    if (!starts.has(i)) {
      const marker = all(ref, 'lastRenderedPageBreak')[0];
      if (!marker || marker.parentNode !== all(ref, 'r')[0]) continue;
      if (
        [...marker.parentElement!.children].some(
          (n) =>
            n !== marker &&
            n.localName !== 'rPr' &&
            n.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
      )
        continue;
    }
    if (all(pasted[i - 1], 'br').some((e) => e.getAttributeNS(w, 'type') === 'page')) continue;
    const table = ref.localName === 'tbl';
    const p = table ? make('p') : pasted[i];
    const pr = child(p, 'pPr') ?? make('pPr');
    if (child(pr, 'pageBreakBefore')) continue;
    if (!pr.parentNode) p.prepend(pr);
    if (table) {
      const spacing = make('spacing');
      spacing.setAttributeNS(w, 'w:line', '20');
      spacing.setAttributeNS(w, 'w:lineRule', 'exact');
      pr.append(spacing);
      pasted[i].before(p);
    }
    const page = make('pageBreakBefore');
    const before = [...pr.children].find(
      (n) => !['pStyle', 'keepNext', 'keepLines'].includes(n.localName),
    );
    pr.insertBefore(page, before ?? null);
    let id = p.getAttributeNS(w14, 'paraId');
    if (!id) {
      id = (crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff)
        .toString(16)
        .toUpperCase()
        .padStart(8, '0');
      p.setAttributeNS(w14, 'w14:paraId', id);
    }
    hints.set(id, table ? 'table' : 'paragraph');
  }
}

// Retain just the last explicitly supplied reference within this running workspace.
// Reapply fields to the new paste; never replace its styles or formatting.
// Never reopen a disk path from an untrusted clipboard.
let previous: { scope: string; key: string; reference: File } | undefined;
async function digest(data: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join('.');
}
async function mediaKey(zip: JSZip) {
  const keys: string[] = [];
  for (const part of zip.file(/^word\/media\/[^/]+$/))
    keys.push(await digest(await part.async('arraybuffer')));
  return keys.sort().join('/');
}
export async function layoutSelection(
  file: File,
  scope: string,
  reference?: File,
  resolve?: () => Promise<WordLayoutData | null>,
): Promise<SelectionLayout> {
  const hints: SelectionLayout['hints'] = new Map();
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = await zip.file(main)!.async('string');
  const root = parse(xml);
  const missingFields = (part: Element) =>
    all(part, 'sdt').some((e) => all(e, 'dataBinding').length && !text(e).trim());
  const missingPages = !all(root, 'lastRenderedPageBreak').length && blocks(root).length > 30;
  const sections = zip.file(/^word\/(?:header|footer)\d+\.xml$/);
  let missing = missingFields(root);
  if (!missing && resolve) {
    for (const section of sections) {
      if (missingFields(parse(await section.async('string')))) {
        missing = true;
        break;
      }
    }
  }
  const checkPages = !all(root, 'lastRenderedPageBreak').length && blocks(root).length > 1;
  const verified = !reference && (missing || checkPages) ? await resolve?.() : undefined;
  let key = '';
  if (scope && (reference || (!resolve && previous?.scope === scope))) {
    key =
      (await digest(new TextEncoder().encode(fingerprint(root)).buffer)) +
      '/' +
      (await mediaKey(zip));
    if (!reference && previous?.scope === scope && previous.key === key)
      reference = previous.reference;
  }
  let original = file,
    source = root;
  const ref = reference && (await JSZip.loadAsync(await reference.arrayBuffer()));
  if (ref) {
    source = parse(await ref.file(main)!.async('string'));
    if (
      fingerprint(root) !== fingerprint(source) ||
      (await mediaKey(zip)) !== (await mediaKey(ref))
    )
      throw Error('正文不匹配');
  }
  if (ref || verified) {
    fillFields(root, ref ? source : undefined, verified?.fields[main]);
    zip.file(main, serialize(root));
    for (const part of sections) {
      const other = ref?.file(part.name);
      const values = verified?.fields[part.name];
      if (!other && !values) continue;
      const section = parse(await part.async('string'));
      fillFields(section, other ? parse(await other.async('string')) : undefined, values);
      zip.file(part.name, serialize(section));
    }
    original = await asFile(zip, file);
  }
  const incomplete =
    !reference &&
    (missingFields(root) || (missingPages && !verified?.pages.length) || (missing && !verified));
  applyHints(root, source, hints, verified?.pages);
  if (hints.size) zip.file(main, serialize(root));
  const layout = {
    original,
    display: hints.size ? await asFile(zip, file) : original,
    hints,
    incomplete,
  };
  if (reference && scope && key) previous = { scope, key, reference };
  return layout;
}
export async function removeSelectionHints(blob: Blob, hints: SelectionLayout['hints']) {
  if (!hints.size) return blob;
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const root = parse(await zip.file(main)!.async('string'));
  for (const p of blocks(root)) {
    const id = p.getAttributeNS(w14, 'paraId');
    const hint = id && hints.get(id);
    const pr = child(p, 'pPr');
    if (!hint || !pr) continue;
    child(pr, 'pageBreakBefore')?.remove();
    if (
      hint === 'table' &&
      [...p.children].every((c) => c === pr || (c.localName === 'r' && !c.children.length))
    )
      p.remove();
  }
  zip.file(main, serialize(root));
  return zip.generateAsync({ type: 'blob', mimeType: blob.type, compression: 'DEFLATE' });
}

// Browser clipboard APIs may expose only HTML with inaccessible file: links.
// Pair a complete selection with a user-picked DOCX for this page session.
export async function browserPasteKey(html: string, plain: string) {
  return digest(new TextEncoder().encode(JSON.stringify([html, plain])).buffer);
}
let browserPair: { scope: string; key: string; layout: SelectionLayout } | undefined;
export function pairedLayout(scope: string, key: string) {
  return scope && browserPair?.scope === scope && browserPair.key === key
    ? browserPair.layout
    : undefined;
}
export async function pairBrowserSelection(
  file: File,
  scope: string,
  request: { key: string; plain: string },
) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const root = parse(await zip.file(main)!.async('string'));
  for (const e of all(root, 'txbxContent')) e.remove();
  const body = child(root, 'body');
  if (
    !body ||
    !matchesWordBody(
      request.plain,
      Array.from(body.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''),
    )
  )
    throw Error('原稿正文不匹配');
  const layout = await layoutSelection(file, '');
  layout.incomplete = false;
  if (scope) browserPair = { scope, key: request.key, layout };
  return layout;
}
