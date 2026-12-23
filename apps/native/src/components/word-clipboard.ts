import { prepareOfficeParagraphs } from './word-paste-format';
import {
  restoreMath,
  wordMarkup,
  officeMathRuns,
  embeddedPictures,
  maxBytes,
  useFile,
  type Doc,
  type Fragment,
  type PictureInline,
  type Source,
} from './word-paste-data';
import { mml2omml } from 'mathml2omml';
import { equation } from './word-insert';
import { wordClipboardText } from './word-unicode-math';

export type PasteMode = 'source' | 'merge' | 'plain' | 'picture';
export const pasteModes = new WeakMap<ClipboardEvent, PasteMode>();
function imageData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error(useFile));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

function fromMathML(source: string) {
  const parsed = new DOMParser().parseFromString(source, 'application/xml');
  const tree = parsed.documentElement;
  if (tree.localName !== 'math' || parsed.querySelector('parsererror,merror,script,foreignObject'))
    throw Error(useFile);
  const tex = tree.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
  const formula = tex && equation(tex);
  if (formula) return formula.omml;
  for (const el of tree.querySelectorAll('annotation,annotation-xml')) el.remove();
  return mml2omml(new XMLSerializer().serializeToString(tree))
    .replaceAll('<w:rPr/>', '')
    .replaceAll('<m:sty m:val="undefined"/>', '')
    .replaceAll('<m:argPr><m:scrLvl m:val="0"/></m:argPr>', '');
}

// Preserve case-sensitive OOXML names before the HTML parser lowercases them.
const mixedCase = new Map(
  (
    'oMath accPr argPr barPr borderBox borderBoxPr boxPr brkBin chr ' +
    'ctrlPr dPr begChr endChr sepChr eqArr eqArrPr fPr funcPr groupChr groupChrPr limLow limLowPr limUpp limUppPr ' +
    'mPr mcs mcPr mcJ baseJ cGp cGpRule cSp rSp rSpRule naryPr limLoc subHide supHide phantPr rPr rFonts szCs ' +
    'radPr degHide sPre sPrePr sSub sSubPr sSubSup sSubSupPr sSup sSupPr noBreak opEmu'
  )
    .split(' ')
    .map((x) => [x.toLowerCase(), x]),
);
function mathXml(source: string) {
  if (source.length > 250000) throw Error(useFile);
  const xml = /^<math\b/i.test(source)
    ? fromMathML(source)
    : officeMathRuns(source).replace(
        /(<\/?[mw]:)(\w+)/gi,
        (_, prefix: string, tag: string) => prefix + (mixedCase.get(tag.toLowerCase()) ?? tag),
      );
  const root = new DOMParser().parseFromString(
    '<root xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      xml +
      '</root>',
    'application/xml',
  );
  const math = root.documentElement.firstElementChild;
  if (
    !math ||
    math.localName !== 'oMath' ||
    math.namespaceURI !== 'http://schemas.openxmlformats.org/officeDocument/2006/math' ||
    [...math.querySelectorAll('*')].some(
      (node) =>
        node.namespaceURI !== math.namespaceURI &&
        (node.namespaceURI !== 'http://schemas.openxmlformats.org/wordprocessingml/2006/main' ||
          !node.closest('rPr')),
    ) ||
    root.querySelector('parsererror') ||
    !math.getElementsByTagNameNS('*', 't').length
  )
    throw Error(useFile);
  return new XMLSerializer().serializeToString(math);
}

// Word puts most font properties in p.MsoNormal / span.* rules. Only
// materialize portable properties of simple selectors in the inert fragment.
// Never attach a source stylesheet, resource or node to the live document.
function applyOfficeStyles(body: DocumentFragment) {
  const styles = body.querySelectorAll('style');
  if (
    !styles.length ||
    !body.querySelector('[class],h1,h2,h3,h4,h5,h6') ||
    typeof CSSStyleSheet === 'undefined'
  )
    return;
  const rules = new Map<string, string[]>();
  const allowed =
    /^(?:font-(?:family|size|weight|style)|color|background-color|page-break-(?:before|after)|text-(?:align|decoration(?:-line)?|indent)|line-height|vertical-align|margin-(?:top|bottom|left|right))$/;
  for (const style of styles) {
    const css = new CSSStyleSheet();
    css.replaceSync(style.textContent.replace(/<!--|-->/g, ''));
    for (const rule of css.cssRules) {
      if (!(rule instanceof CSSStyleRule)) continue;
      const props = Array.from(rule.style)
        .filter((k) => allowed.test(k))
        .map((k) => k + ':' + rule.style.getPropertyValue(k) + ';')
        .join('');
      if (!props || /url\s*\(|var\s*\(/i.test(props)) continue;
      for (const selector of rule.selectorText.split(',')) {
        const key = selector.trim();
        if (!/^h[1-6]$/.test(key) && !/^(?:p|span|li|td|th|h[1-6])?\.[\w-]+$/.test(key)) continue;
        const list = rules.get(key) ?? [];
        list.push(props);
        rules.set(key, list);
      }
    }
  }
  let size = 0;
  for (const el of body.querySelectorAll('[class],h1,h2,h3,h4,h5,h6')) {
    const props =
      (rules.get(el.localName) ?? []).join('') +
      [...el.classList]
        .flatMap((cls) => [
          ...(rules.get('.' + cls) ?? []),
          ...(rules.get(el.localName + '.' + cls) ?? []),
        ])
        .join('');
    if (!props) continue;
    size += props.length;
    if (size > maxBytes) throw Error(useFile);
    el.setAttribute('style', props + (el.getAttribute('style') ?? ''));
  }
}

// HTML has no floating Word text boxes. Keep their paragraphs editable,
// and only replace an image when the clipboard carries its actual bytes.
function inlineOfficeObjects(
  body: DocumentFragment,
  floating: Map<HTMLImageElement, { left: number; top: number }>,
) {
  const alternatives = new Map<string, HTMLImageElement>();
  for (const img of body.querySelectorAll('img')) {
    for (const id of img.getAttribute('v:shapes')?.split(/\s+/) ?? []) alternatives.set(id, img);
  }
  let boxes = 0;
  for (const box of body.querySelectorAll('v\\:textbox')) {
    const shape = box.closest('v\\:shape') ?? box;
    const fallback = alternatives.get(shape.id);
    if (!box.textContent.trim() && fallback) {
      shape.remove();
      continue;
    }
    fallback?.remove();
    // A cover's white text otherwise vanishes on the blank page.
    for (const el of box.querySelectorAll<HTMLElement>('[style]')) {
      if (/^(white|rgb\(255, 255, 255\))$/i.test(el.style.color)) el.style.color = '#202124';
    }
    const group = body.ownerDocument.createElement('div');
    group.append(...box.childNodes);
    shape.replaceWith(group);
    boxes++;
  }
  for (const item of body.querySelectorAll('v\\:imagedata')) {
    const shape = item.closest<HTMLElement>('v\\:shape');
    const fallback = shape && alternatives.get(shape.id);
    const src = item.getAttribute('src') ?? '';
    if (fallback) {
      if (/^data:image\/(?:png|jpeg);base64,/i.test(src)) fallback.setAttribute('src', src);
      shape.remove();
      continue;
    }
    const img = body.ownerDocument.createElement('img');
    img.setAttribute('src', src);
    for (const dim of ['width', 'height'] as const) {
      const value = shape?.style[dim];
      if (value && /^\d+(?:\.\d+)?(?:pt|px)$/.test(value))
        img[dim] = Math.max(1, Math.round(parseFloat(value) * (value.endsWith('pt') ? 4 / 3 : 1)));
    }
    if (
      shape?.style.position === 'absolute' &&
      Number(shape.style.zIndex) < 0 &&
      shape.style.marginLeft.endsWith('pt') &&
      shape.style.marginTop.endsWith('pt')
    ) {
      const left = parseFloat(shape.style.marginLeft);
      const top = parseFloat(shape.style.marginTop);
      if (Math.abs(left) <= 1584 && Math.abs(top) <= 1584) floating.set(img, { left, top });
    }
    (shape ?? item).replaceWith(img);
  }
  return boxes;
}

export async function parseWordPaste(doc: Doc, source: Source, paper = false) {
  const { html, rtf, text, images } = source;
  if (html.length > maxBytes || images.reduce((n, i) => n + i.size, 0) > maxBytes)
    throw Error(useFile);
  const equations: (string | PictureInline)[] = [];
  const token = 'SYN' + crypto.randomUUID().replaceAll('-', '') + 'M';
  function placeholder(xml: string) {
    return token + (equations.push(mathXml(xml)) - 1) + 'Z';
  }
  const template = document.createElement('template');
  // Keep resources inert. Word puts native OMML and its image fallback in
  // separate conditional branches. Only retain the fallback without OMML.
  const markup = wordMarkup(html)
    .replace(/<m:oMath\b[^]*?<\/m:oMath>|<math\b[^]*?<\/math>/gi, placeholder)
    .replace(/<\/?m:oMathPara\b[^>]*>/gi, '');
  template.innerHTML = markup;
  const body = template.content;
  for (const el of body.querySelectorAll('script,link,meta,title,base,source,xml,v\\:shapetype'))
    el.remove();
  applyOfficeStyles(body);
  for (const el of body.querySelectorAll('style')) el.remove();
  const floating = new Map<HTMLImageElement, { left: number; top: number }>();
  const backgrounds = new Map<string, { left: number; top: number }>();
  const boxes = inlineOfficeObjects(body, floating);
  let missingImages = 0;
  if (body.querySelector('table table,object,embed,iframe,m\\:omath,math,svg'))
    throw Error(useFile);

  let previousList: { id: string; list: HTMLElement; next: number } | undefined;
  for (const p of body.querySelectorAll('p')) {
    if (/mso-list:\s*\w+\s+level/i.test(p.getAttribute('style') ?? '')) {
      // Reconstruct Word's numbered/bulleted HTML paragraphs before parsing.
      const marker = p.querySelector(
        'span[style*="mso-list:Ignore" i],span[style*="mso-list: Ignore" i]',
      );
      if (!marker || paper) continue;
      const label = marker.textContent.trim();
      const ordered = /^\d+[.)、]/.test(label);
      if (!ordered && !/^[·•▪●○\-]$/.test(label)) continue;
      const list = document.createElement(ordered ? 'ol' : 'ul');
      if (ordered) list.setAttribute('start', String(parseInt(label, 10)));
      marker.remove();
      const li = document.createElement('li');
      const id = p.getAttribute('style')?.match(/mso-list:\s*([^;]+)/i)?.[1] ?? '';
      const ordinal = parseInt(label, 10);
      li.append(...p.childNodes);
      if (
        previousList &&
        previousList.id === id &&
        previousList.list === p.previousElementSibling &&
        previousList.list.localName === list.localName &&
        (!ordered || previousList.next === ordinal)
      ) {
        previousList.list.append(li);
        previousList.next++;
        p.remove();
      } else {
        p.replaceWith(list);
        list.append(li);
        previousList = { id, list, next: ordinal + 1 };
      }
    }
  }
  const imgs = [...body.querySelectorAll('img')];
  const linear =
    imgs.length === 1 &&
    !body.textContent.replace(/[\u200b\ufeff]/g, '').trim() &&
    !body.querySelector('table') &&
    wordClipboardText(html, text);
  const formula = linear && equation(linear);
  if (formula) imgs[0].replaceWith(placeholder(formula.omml));
  else {
    const missing = imgs.filter(
      (i) => !/^data:image\/(?:jpeg|png);base64,/i.test(i.getAttribute('src') ?? ''),
    );
    if (missing.length) {
      const bytes = embeddedPictures(rtf);
      const files = images.filter((i) => /^image\/(png|jpeg)$/.test(i.type));
      if (bytes.length !== missing.length && files.length !== missing.length) {
        // Partial image arrays have no reliable positional correspondence.
        if (!/urn:schemas-microsoft-com|mso-|Microsoft Word|<v:(?:imagedata|textbox)\b/i.test(html))
          throw Error(useFile);
        missingImages = missing.length;
        for (const [i, img] of missing.entries())
          img.replaceWith('〔图片 ' + (i + 1) + ' 未传入〕');
      } else
        for (const [i, img] of missing.entries())
          img.setAttribute(
            'src',
            bytes.length === missing.length ? bytes[i] : await imageData(files[i]),
          );
    }
  }
  // Transfer large Office pictures as binary assets. Embedding megabytes
  // of base64 in HTML exceeds the HTML converter's separate source limit.
  const assets: NonNullable<Fragment['assets']>[number][] = [];
  let byteCount = 0;
  if (/urn:schemas-microsoft-com|mso-|Microsoft Word/i.test(html)) {
    for (const img of imgs) {
      if (!body.contains(img) || !img.width || !img.height) continue;
      const uri = img.getAttribute('src') ?? '';
      const mime = /^data:image\/(png|jpeg);base64,/i.exec(uri);
      if (!mime) continue;
      const binary = atob(uri.slice(mime[0].length));
      byteCount += binary.length;
      if (byteCount > maxBytes) throw Error(useFile);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const png = mime[1].toLowerCase() === 'png';
      if (png ? !binary.startsWith('\x89PNG\r\n\x1a\n') : !binary.startsWith('\xff\xd8\xff'))
        throw Error(useFile);
      const assetId = 'office-' + assets.length;
      assets.push({ id: assetId, bytes, mimeType: png ? 'image/png' : 'image/jpeg' });
      const anchor = floating.get(img);
      if (anchor) backgrounds.set(assetId, anchor);
      equations.push({ kind: 'image', assetId, widthPx: img.width, heightPx: img.height });
      img.replaceWith(token + (equations.length - 1) + 'Z');
    }
  }
  const applyParagraphs = /urn:schemas-microsoft-com|mso-style-name|Microsoft Word/i.test(html)
    ? prepareOfficeParagraphs(body, token)
    : undefined;
  const parsed = await doc.clipboard.parse(
    { items: [{ type: 'text/html', kind: 'string', data: template.innerHTML }] },
    { fallback: 'reject-rich' },
  );
  if (!parsed.success || parsed.plan.summary.plainFallback) throw Error(useFile);
  const fragment = parsed.plan.fragment;
  if (
    parsed.plan.summary.imageRefCount !== body.querySelectorAll('img').length ||
    fragment.blocks.filter((b) => b.kind === 'table').length !==
      body.querySelectorAll('table').length
  )
    throw Error(useFile);
  applyParagraphs?.(fragment);
  const restored = restoreMath(fragment, equations, token);
  if (assets.length) restored.assets = [...(restored.assets ?? []), ...assets];
  return { fragment: restored, missingImages, boxes, backgrounds };
}

export async function readPasteData(mode: PasteMode) {
  const data = new DataTransfer();
  if (mode === 'plain' || !navigator.clipboard.read) {
    if (mode === 'picture') throw Error();
    data.setData('text/plain', await navigator.clipboard.readText());
    return data;
  }
  for (const item of await navigator.clipboard.read()) {
    for (const type of ['text/plain', 'text/html', 'text/rtf', 'image/png', 'image/jpeg']) {
      if (!item.types.includes(type)) continue;
      const value = await item.getType(type);
      if (type.startsWith('image/'))
        data.items.add(new File([value], '剪贴板.' + type.slice(6), { type }));
      else data.setData(type, await value.text());
    }
  }
  return data;
}
