import type { wordDocument } from '../../ai/workspace-word';

type Sheet = Awaited<ReturnType<typeof wordDocument>>;
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const links = 'word/_rels/document.xml.rels';
const types = '[Content_Types].xml';

async function readPart(zip: Sheet['zip'], path: string, name: string) {
  const xml = await zip.file(path)?.async('string');
  if (!xml || /<!DOCTYPE/i.test(xml)) throw Error('无法读取试卷页眉。');
  const part = new DOMParser().parseFromString(xml, 'application/xml');
  if (part.documentElement.localName !== name) throw Error('无法读取试卷页眉。');
  return part.documentElement;
}

// Move just the running title paragraph, including its bottom border.
// The numbered question and its illustrations stay in the locked body.
export async function examHeader({ zip, element: w }: Sheet, section: Element, heading: Element) {
  const rels = await readPart(zip, links, 'Relationships');
  const manifest = await readPart(zip, types, 'Types');
  const serializer = new XMLSerializer();
  const relNodes = Array.from(rels.children);
  let index = 0;
  let id: string, file: string, existing: Element | undefined;
  // Reuse the sheet's own part on reopen, without overwriting a header
  // or a relationship that belongs to an imported draft.
  do {
    index++;
    id = 'rIdSyntaraExamHeader' + index;
    file = 'header' + index + '.xml';
    existing = relNodes.find((item) => item.getAttribute('Id') === id);
  } while (
    existing
      ? existing.getAttribute('Type') !== relationships + '/header' ||
        existing.getAttribute('Target') !== file ||
        existing.hasAttribute('TargetMode')
      : zip.file('word/' + file) || relNodes.some((item) => item.getAttribute('Target') === file)
  );
  const part = 'word/' + file;
  const header = w('hdr');
  header.append(heading);
  for (const ref of Array.from(section.children)) {
    if (ref.localName === 'headerReference' || ref.localName === 'titlePg') ref.remove();
  }
  const ref = w('headerReference', { type: 'default' });
  ref.setAttributeNS(relationships, 'r:id', id);
  section.insertBefore(ref, section.firstChild);
  const rel = existing ?? rels.ownerDocument.createElementNS(rels.namespaceURI, 'Relationship');
  rel.setAttribute('Id', id);
  rel.setAttribute('Type', relationships + '/header');
  rel.setAttribute('Target', file);
  if (!rel.parentNode) rels.appendChild(rel);
  if (!Array.from(manifest.children).some((item) => item.getAttribute('PartName') === '/' + part)) {
    const override = manifest.ownerDocument.createElementNS(manifest.namespaceURI, 'Override');
    override.setAttribute('PartName', '/' + part);
    override.setAttribute(
      'ContentType',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml',
    );
    manifest.appendChild(override);
  }
  if (existing) zip.remove('word/_rels/' + file + '.rels');
  zip.file(part, serializer.serializeToString(header));
  zip.file(links, serializer.serializeToString(rels));
  zip.file(types, serializer.serializeToString(manifest));
}
