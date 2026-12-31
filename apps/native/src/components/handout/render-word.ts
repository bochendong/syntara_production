import { renderAsync } from 'docx-preview';
import { wordCrop } from '../../data/mat102-reading';
import { child } from '../../data/handout-template';
import { ensureWordFonts } from '../../data/word-fonts';
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export async function renderWordRows(
  file: File,
  body: Element,
  nodes: Element[],
  speedUp = false,
  originalSizes = false,
) {
  await ensureWordFonts();
  const content = document.createElement('div');
  await renderAsync(await file.arrayBuffer(), content, document.createElement('div'), {
    inWrapper: false,
    ignoreFonts: true,
    renderAltChunks: false,
    renderComments: false,
    renderHeaders: false,
    renderFooters: false,
    renderFootnotes: false,
    renderEndnotes: false,
    breakPages: false,
    useBase64URL: true,
  });
  const rows = Array.from(content.querySelectorAll<HTMLElement>('article > *'));
  if (rows.length !== nodes.length) throw Error('段落位置有变化，请查看静态版。');
  const section = child(body, 'sectPr');
  function size(part: string, name: string, fallback: number) {
    const val = child(section, part)?.getAttributeNS(w, name);
    return val && Number.isFinite(+val) ? +val / 15 : fallback;
  }
  const width = size('pgSz', 'w', 816),
    height = size('pgSz', 'h', 1056),
    left = size('pgMar', 'left', 96),
    right = size('pgMar', 'right', 96),
    top = size('pgMar', 'top', 100),
    bottom = size('pgMar', 'bottom', 100);
  if (width - left - right < 240 || height - top - bottom < 300 || width > 3000 || height > 4000)
    throw Error('请查看原稿版面。');

  for (const row of rows) {
    // Never mount the imported stylesheet, active links or externally sourced media.
    for (const elem of [row, ...row.querySelectorAll<HTMLElement>('*')]) {
      if (
        ['style', 'script', 'iframe', 'object', 'embed', 'svg', 'link'].includes(elem.localName)
      ) {
        elem.remove();
        continue;
      }
      // JSZip supplies a generic Blob type for embedded pictures. Only
      // re-type recognized raster signatures and never accept external URLs.
      if (elem instanceof HTMLImageElement) {
        const encoded = elem.getAttribute('src')?.match(/^data:[^,]*;base64,(.+)$/i)?.[1];
        const mime = encoded?.startsWith('iVBORw0KGgo')
          ? 'png'
          : encoded?.startsWith('/9j/')
            ? 'jpeg'
            : encoded?.startsWith('R0lGOD')
              ? 'gif'
              : encoded?.startsWith('UklGR')
                ? 'webp'
                : null;
        if (mime) elem.src = 'data:image/' + mime + ';base64,' + encoded;
        else throw Error('图片格式暂不支持，请查看原稿。');
      }
      for (const attr of [...elem.attributes]) {
        if (
          /^on|href|srcdoc|^id$|^class$/i.test(attr.name) ||
          (attr.name === 'src' && !/^data:image\/(png|jpeg|gif|webp);base64,/i.test(attr.value))
        )
          elem.removeAttribute(attr.name);
      }
      if (elem.style) {
        // Discard source run sizes before inserting typeset math. KaTeX handles scripts.
        if (!originalSizes) elem.style.removeProperty('font-size');
        // The Chinese body font gives a curly apostrophe a full character
        // of space. Keep isolated English contractions in a Latin font.
        if (
          speedUp &&
          elem.localName === 'span' &&
          /^[A-Za-z]+’[A-Za-z]+$/.test(elem.textContent ?? '')
        )
          elem.style.fontFamily = 'Arial, sans-serif';
        for (const prop of Array.from(elem.style))
          if (
            /url\(|var\(/i.test(elem.style.getPropertyValue(prop)) ||
            /position|transform|z-index|float/.test(prop)
          )
            elem.style.removeProperty(prop);
      }
      if (speedUp && elem instanceof HTMLImageElement && elem.parentElement?.localName === 'div') {
        const crop = wordCrop(elem.style.clipPath);
        if (crop) {
          elem.parentElement.style.overflow = 'hidden';
          elem.style.transformOrigin = 'top left';
          elem.style.transform = crop;
          elem.dataset.cropped = 'true';
        }
      }
    }
  }
  return { rows, width, height, left, right, top, bottom };
}
