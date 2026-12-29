import type { NotebookProblemImageAsset } from '../../../../../lib/problem-bank/schema';
import type { wordDocument } from '../../ai/workspace-word';
import { printedImageBounds } from './word-figure-bounds';

type Sheet = Awaited<ReturnType<typeof wordDocument>>;
const ns = 'http://schemas.openxmlformats.org/';
const rel = ns + 'officeDocument/2006/relationships';
const drawing = ns + 'drawingml/2006/';
const links = 'word/_rels/document.xml.rels';
const types = '[Content_Types].xml';

export function printedFigureScale(width: number, height: number) {
  const emuPerInch = 914400;
  const maxHeight = height >= 600 && height >= width * 0.8 ? 7.65 : 3.2;
  return Math.min((5.5 * emuPerInch) / width, (maxHeight * emuPerInch) / height, 12700);
}

// Decode only embedded images. In particular SVG is never inserted as markup in the
// page or carried into Word. A failed conversion must fall back to the full question.
async function raster(src: string, tablePrinted: boolean) {
  if (
    src.length > 8_000_000 ||
    !/^data:image\/(?:png|webp|jpeg|gif|svg\+xml)(?:;charset=[\w-]+)?(?:;base64)?,/i.test(src)
  )
    throw Error('不支持的题图格式。');
  const image = new Image();
  image.src = src;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw Error('题图尺寸无效。');
  const { x, y, width, height } = await printedImageBounds(
    src,
    image.naturalWidth,
    image.naturalHeight,
    tablePrinted,
  );
  const scale = Math.min(1, 1600 / width, 1600 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw Error('题图转换失败。');
  context.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
  const png = canvas.toDataURL('image/png');
  if (!png.startsWith('data:image/png;base64,')) throw Error('题图转换失败。');
  return { width, height, data: png.slice('data:image/png;base64,'.length) };
}

async function readPart(zip: Sheet['zip'], path: string, root: string) {
  const source = await zip.file(path)?.async('string');
  if (!source || /<!DOCTYPE/i.test(source)) throw Error('无法读取题图关系。');
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.documentElement.localName !== root) throw Error('无法读取题图关系。');
  return doc;
}

async function prepare(zip: Sheet['zip']) {
  const content = await readPart(zip, types, 'Types');
  const root = content.documentElement;
  if (
    !Array.from(root.children).some(
      (node) => node.getAttribute('Extension')?.toLowerCase() === 'png',
    )
  ) {
    const png = content.createElementNS(root.namespaceURI, 'Default');
    png.setAttribute('Extension', 'png');
    png.setAttribute('ContentType', 'image/png');
    root.insertBefore(png, root.firstChild);
    zip.file(types, new XMLSerializer().serializeToString(content));
  }
  return readPart(zip, links, 'Relationships');
}

export function promptPictures({ doc, zip }: Sheet) {
  let relationships: Document | undefined;
  let serial = 0;
  let bytes = 0;
  return async (image: NotebookProblemImageAsset, tablePrinted = false, maxTwips?: number) => {
    const { width, height, data } = await raster(image.src, tablePrinted);
    bytes += (data.length * 3) / 4;
    if (!data || bytes > 8_000_000) throw Error('题图过大。');
    relationships ??= await prepare(zip);
    const root = relationships.documentElement;
    // Reuse our previous prompt slots on draft reload. Skip anything still used by an answer.
    const used = new Set(
      Array.from(doc.getElementsByTagNameNS('*', 'blip'), (el) => el.getAttributeNS(rel, 'embed')),
    );
    const records = Array.from(root.children);
    let id: string, target: string, existing: Element | undefined;
    do {
      serial++;
      id = 'rIdSyntaraPrompt' + serial;
      target = 'media/syntara-prompt-' + serial + '.png';
      existing = records.find((node) => node.getAttribute('Id') === id);
    } while (
      used.has(id) ||
      (existing &&
        (existing.getAttribute('Target') !== target ||
          existing.getAttribute('Type') !== rel + '/image' ||
          existing.hasAttribute('TargetMode'))) ||
      (!existing && zip.file('word/' + target)) ||
      records.some((node) => node !== existing && node.getAttribute('Target') === target)
    );
    if (!existing) {
      const record = relationships.createElementNS(root.namespaceURI, 'Relationship');
      record.setAttribute('Id', id);
      record.setAttribute('Type', rel + '/image');
      record.setAttribute('Target', target);
      root.appendChild(record);
      zip.file(links, new XMLSerializer().serializeToString(relationships));
    }
    zip.file('word/' + target, data, { base64: true });
    // Let tall, detailed figures use the available page height rather than
    // shrinking a full page of labelled diagrams into a thumbnail.
    const scale = Math.min(
      printedFigureScale(width, height),
      maxTwips ? (maxTwips * 635) / width : Infinity,
    );
    const size = `cx="${Math.round(width * scale)}" cy="${Math.round(height * scale)}"`;
    const num = 73129418 + serial;
    // All interpolated values are package constants or generated ids and dimensions.
    const xml = `<w:r xmlns:w="${ns}wordprocessingml/2006/main" xmlns:wp="${drawing}wordprocessingDrawing"
        xmlns:a="${drawing}main" xmlns:pic="${drawing}picture" xmlns:r="${rel}">
      <w:drawing><wp:inline>
        <wp:extent ${size}/><wp:docPr id="${num}" name="Figure ${serial}"/>
        <a:graphic><a:graphicData uri="${drawing}picture"><pic:pic>
          <pic:nvPicPr>
            <pic:cNvPr id="${num}" name="Figure ${serial}"/>
            <pic:cNvPicPr><a:picLocks noChangeAspect="1" noSelect="1" noMove="1" noResize="1"/></pic:cNvPicPr>
          </pic:nvPicPr>
          <pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
          <pic:spPr>
            <a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm>
            <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          </pic:spPr>
        </pic:pic></a:graphicData></a:graphic>
      </wp:inline></w:drawing>
    </w:r>`;
    const run = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
    if (image.alt) run.getElementsByTagNameNS('*', 'docPr')[0].setAttribute('descr', image.alt);
    return doc.importNode(run, true);
  };
}
