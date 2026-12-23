import JSZip from 'jszip';
import { notoFont } from './word-defaults';
import { wordFontFiles } from './word-fonts';

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = 'http://schemas.openxmlformats.org/package/2006/relationships';
const table = 'word/fontTable.xml';
const tableLinks = 'word/_rels/fontTable.xml.rels';
const docLinks = 'word/_rels/document.xml.rels';
const types = '[Content_Types].xml';

async function part(zip: JSZip, path: string, initial = '') {
  const text = (await zip.file(path)?.async('string')) ?? initial;
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw Error('无法解析 Word 字体信息');
  return doc.documentElement;
}

function append(root: Element, name: string, attrs: Record<string, string>) {
  const child = root.ownerDocument.createElementNS(root.namespaceURI, name);
  for (const [key, value] of Object.entries(attrs)) child.setAttribute(key, value);
  root.append(child);
}

function contentType(root: Element, path: string, mime: string) {
  const PartName = '/' + path;
  if (!Array.from(root.children).some((child) => child.getAttribute('PartName') === PartName))
    append(root, 'Override', { PartName, ContentType: mime });
}

// OOXML embedded OpenType parts use the fontKey in reverse byte order.
// Never modify the buffer shared with the on-screen FontFace.
function fontPart(data: ArrayBuffer, key: string) {
  const bytes = new Uint8Array(data.slice(0));
  const mask = key
    .replaceAll('-', '')
    .match(/../g)!
    .reverse()
    .map((pair) => parseInt(pair, 16));
  for (let i = 0; i < 32; i++) bytes[i] ^= mask[i % 16];
  return bytes;
}

// Only package the bundled OFL fonts on download. Platform drafts share the
// application assets and never include a user's system fonts.
export async function embedWordFonts(blob: Blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const usesNoto = /<(?:\w+:)?rFonts\b[^>]*\b(?:ascii|hAnsi|eastAsia|cs)=["']Noto Sans SC["']/i;
  const parts = zip.file(/^word\/(?:styles|document|footnotes|endnotes|header\d+|footer\d+)\.xml$/);
  let found = false;
  for (const item of parts) {
    if (usesNoto.test(await item.async('string'))) {
      found = true;
      break;
    }
  }
  if (!found) return blob;

  const emptyLinks = '<Relationships xmlns="' + rels + '"/>';
  const manifest = await part(zip, types);
  const doc = await part(zip, docLinks, emptyLinks);
  const fonts = await part(zip, table, '<w:fonts xmlns:w="' + w + '" xmlns:r="' + r + '"/>');
  const links = await part(zip, tableLinks, emptyLinks);
  const reference = Array.from(doc.children).find(
    (node) => node.getAttribute('Type') === r + '/fontTable',
  );
  if (
    reference &&
    !['fontTable.xml', '/word/fontTable.xml'].includes(reference.getAttribute('Target') ?? '')
  )
    return blob;
  if (!reference)
    append(doc, 'Relationship', {
      Id: 'rId' + crypto.randomUUID(),
      Type: r + '/fontTable',
      Target: 'fontTable.xml',
    });
  contentType(
    manifest,
    table,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml',
  );
  let font = Array.from(fonts.children).find((node) => node.getAttributeNS(w, 'name') === notoFont);
  if (!font) {
    font = fonts.ownerDocument.createElementNS(w, 'w:font');
    font.setAttributeNS(w, 'w:name', notoFont);
    fonts.append(font);
  }
  for (const { weight, data } of await wordFontFiles()) {
    const tag = weight === '400' ? 'embedRegular' : 'embedBold';
    if (font.getElementsByTagNameNS(w, tag).length) continue;
    const key = crypto.randomUUID().toUpperCase();
    const Id = 'rId' + key;
    const Target = 'fonts/Syntara-NotoSansSC-' + key + '.odttf';
    zip.file('word/' + Target, fontPart(data, key));
    contentType(
      manifest,
      'word/' + Target,
      'application/vnd.openxmlformats-officedocument.obfuscatedFont',
    );
    append(links, 'Relationship', { Id, Type: r + '/font', Target });
    const face = fonts.ownerDocument.createElementNS(w, 'w:' + tag);
    face.setAttributeNS(r, 'r:id', Id);
    face.setAttributeNS(w, 'w:fontKey', '{' + key + '}');
    const next = Array.from(font.children).find(
      (node) =>
        node.localName.startsWith('embed') &&
        (tag === 'embedRegular' ||
          node.localName.startsWith('embedItalic') ||
          node.localName === 'embedBoldItalic'),
    );
    font.insertBefore(face, next ?? null);
  }
  writeParts(zip, {
    [types]: manifest,
    [docLinks]: doc,
    [table]: fonts,
    [tableLinks]: links,
  });
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: blob.type });
}

function writeParts(zip: JSZip, roots: Record<string, Element>) {
  for (const [path, root] of Object.entries(roots))
    zip.file(path, new XMLSerializer().serializeToString(root.ownerDocument));
}

// SuperDoc uses different line-height rules for embedded vs. browser fonts.
// On the editor's private copy, reuse the registered faces only for our own
// byte-identical exports. Leave third-party fonts and subsets untouched.
export async function useBundledWordFonts(zip: JSZip) {
  if (!zip.file(/^word\/fonts\/Syntara-NotoSansSC-[A-F0-9-]{36}\.odttf$/).length) return false;
  const fonts = await part(zip, table);
  const font = Array.from(fonts.children).find(
    (node) => node.getAttributeNS(w, 'name') === notoFont,
  );
  if (!font) return false;
  const links = await part(zip, tableLinks);
  const manifest = await part(zip, types);
  let changed = false;
  for (const { weight, data } of await wordFontFiles()) {
    const tag = weight === '400' ? 'embedRegular' : 'embedBold';
    const face = font.getElementsByTagNameNS(w, tag)[0];
    const key = face?.getAttributeNS(w, 'fontKey')?.match(/^\{([A-F0-9-]{36})\}$/)?.[1];
    if (!key) continue;
    const target = 'fonts/Syntara-NotoSansSC-' + key + '.odttf';
    const link = Array.from(links.children).find(
      (node) =>
        node.getAttribute('Id') === face.getAttributeNS(r, 'id') &&
        node.getAttribute('Target') === target,
    );
    if (!link) continue;
    const path = 'word/' + target;
    const bytes = await zip.file(path)?.async('uint8array');
    if (!bytes || bytes.length !== data.byteLength) continue;
    const expected = fontPart(data, key);
    if (!bytes.every((byte, index) => byte === expected[index])) continue;
    face.remove();
    link.remove();
    Array.from(manifest.children)
      .find((node) => node.getAttribute('PartName') === '/' + path)
      ?.remove();
    zip.remove(path);
    changed = true;
  }
  if (changed) writeParts(zip, { [types]: manifest, [table]: fonts, [tableLinks]: links });
  return changed;
}
