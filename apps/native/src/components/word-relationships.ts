import JSZip from 'jszip';

const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Minimal DOCX files can omit xmlns:r until their first relationship. The
// editor emits r:id for links and section references without adding it,
// leaving the document invalid and preventing subsequent image insertion.
export async function prepareWordFile(
  file: File,
  transform?: (xml: string) => string,
  prepareFonts?: (zip: JSZip) => Promise<boolean>,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const bytes = await file.arrayBuffer();
  signal?.throwIfAborted();
  const zip = await JSZip.loadAsync(bytes);
  signal?.throwIfAborted();
  const part = zip.file('word/document.xml');
  if (!part) return file;
  const original = await part.async('string');
  signal?.throwIfAborted();
  let xml = original;
  const root = /^\s*(?:<\?xml[^>]*>\s*)?(<w:document\s[^>]*>)/.exec(xml);
  if (root && !/\sxmlns:r\s*=/.test(root[1])) {
    const at = root[0].length - 1;
    xml = xml.slice(0, at) + ' xmlns:r="' + relationships + '"' + xml.slice(at);
  }
  if (transform) xml = transform(xml);
  const changedFonts = await prepareFonts?.(zip);
  signal?.throwIfAborted();
  const selectors = await headerWashouts(zip).catch(() => []);
  signal?.throwIfAborted();
  if (xml === original && !changedFonts) {
    washouts.set(file, selectors);
    return file;
  }
  zip.file(part.name, xml);
  const data = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  signal?.throwIfAborted();
  const prepared = new File([data], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  });
  washouts.set(prepared, selectors);
  return prepared;
}

// Word's picture watermark preset uses fixed-point VML gain and blacklevel.
// SuperDoc exposes the unprocessed bitmap in the header layer. Keep the
// original image and XML for export, and let the layer handle focus dimming.
const washouts = new WeakMap<File, string[]>();

export function isWashedPicture(id: string, gain: string | null, blacklevel: string | null) {
  const fixed = (s: string | null) => {
    if (!s) return NaN;
    return /f$/i.test(s) ? Number(s.slice(0, -1)) / 65536 : Number(s);
  };
  return (
    /^WordPictureWatermark/i.test(id) &&
    Math.abs(fixed(gain) - 0.3) < 1 / 65536 &&
    Math.abs(fixed(blacklevel) - 0.35) < 1 / 65536
  );
}

async function headerWashouts(zip: JSZip) {
  const selectors = new Set<string>();
  const vml = 'urn:schemas-microsoft-com:vml';
  for (const part of zip.file(/^word\/header\d*\.xml$/i)) {
    const xml = await part.async('string');
    if (!/WordPictureWatermark/i.test(xml)) continue;
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.doctype || doc.querySelector('parsererror')) continue;
    for (const shape of doc.getElementsByTagNameNS(vml, 'shape')) {
      const data = shape.getElementsByTagNameNS(vml, 'imagedata')[0];
      if (
        !data ||
        !isWashedPicture(shape.id, data.getAttribute('gain'), data.getAttribute('blacklevel'))
      )
        continue;
      let parent = shape.parentElement;
      while (parent && parent.localName !== 'p') parent = parent.parentElement;
      const para = parent?.getAttributeNS(
        'http://schemas.microsoft.com/office/word/2010/wordml',
        'paraId',
      );
      const title = data.getAttributeNS('urn:schemas-microsoft-com:office:office', 'title');
      // A regular DrawingML banner can share the same header and paragraph.
      const story = '[data-layout-story="header:/' + part.name + '"]';
      const anchor = para ? '[data-float-para="' + CSS.escape(para) + '" i]' : '';
      const pic = title ? '[title="' + CSS.escape(title) + '"]' : ':is(:not([title]),[title=""])';
      selectors.add(
        story +
          anchor +
          '[data-behind-doc="true"]:not([data-sd-image-id]) > img.ts-float-pic' +
          pic,
      );
    }
  }
  return [...selectors];
}

export async function wordWatermarkRules(file: File, scope: string) {
  let selectors = washouts.get(file);
  if (!selectors) {
    selectors = await headerWashouts(await JSZip.loadAsync(await file.arrayBuffer()));
    washouts.set(file, selectors);
  }
  // The inactive header is already at 50%. Match the ~10% effective
  // contrast of a washed picture on Word's white page.
  return selectors
    .map(
      (selector) =>
        '[data-word-document="' + CSS.escape(scope) + '"] ' + selector + '{filter:opacity(0.2)}',
    )
    .join('\n');
}
