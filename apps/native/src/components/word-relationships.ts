import JSZip from 'jszip';

const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Minimal DOCX files can omit xmlns:r until their first relationship. The
// editor emits r:id for links and section references without adding it,
// leaving the document invalid and preventing subsequent image insertion.
export async function prepareWordFile(
  file: File,
  transform?: (xml: string) => string,
  prepareFonts?: (zip: JSZip) => Promise<boolean>,
) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const part = zip.file('word/document.xml');
  if (!part) return file;
  const original = await part.async('string');
  let xml = original;
  const root = /^\s*(?:<\?xml[^>]*>\s*)?(<w:document\s[^>]*>)/.exec(xml);
  if (root && !/\sxmlns:r\s*=/.test(root[1])) {
    const at = root[0].length - 1;
    xml = xml.slice(0, at) + ' xmlns:r="' + relationships + '"' + xml.slice(at);
  }
  if (transform) xml = transform(xml);
  const changedFonts = await prepareFonts?.(zip);
  if (xml === original && !changedFonts) return file;
  zip.file(part.name, xml);
  const data = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  return new File([data], file.name, { type: file.type, lastModified: file.lastModified });
}
