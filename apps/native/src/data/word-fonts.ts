import { loadWordMathFonts, notoFont, wordFont, yaheiFont } from './word-defaults';

// DOCX embedding and comparison require the original, unmodified TTF bytes.
const sources = [
  { weight: '400', url: new URL('../assets/fonts/NotoSansSC-Regular.ttf', import.meta.url).href },
  { weight: '700', url: new URL('../assets/fonts/NotoSansSC-Bold.ttf', import.meta.url).href },
];

async function readFonts(fonts = sources) {
  return Promise.all(
    fonts.map(async ({ weight, url }) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('文档字体加载失败');
      return { weight, data: await response.arrayBuffer() };
    }),
  );
}

let files: ReturnType<typeof readFonts> | undefined;
export function wordFontFiles() {
  return (files ??= readFonts().catch((error) => {
    files = undefined;
    throw error;
  }));
}

// SuperDoc measures text on canvas before painting the first page. Register
// both weights together, including in the separate document used for print.
const registrations = new WeakMap<Document, Promise<void>>();
async function register(doc: Document) {
  // Start alongside the document fonts. Math fonts are optional and must
  // never block opening a document, even on an offline cache miss.
  void loadWordMathFonts(doc.fonts);
  // The same two Fontsource weights are much smaller as WOFF2. Preserve
  // the bundled TTF path for native, export and failed browser font loads.
  // Use the build flag here so Vite drops the WOFF2 assets from native packages.
  if (import.meta.env.SYNTARA_WEB_WORD_FONTS) {
    try {
      const { screenFonts } = await import('./word-screen-fonts');
      return await registerFaces(doc, await readFonts(screenFonts));
    } catch {
      // Older renderers and interrupted downloads can still use the originals.
    }
  }
  await registerFaces(doc, await wordFontFiles());
}

async function registerFaces(doc: Document, fonts: Awaited<ReturnType<typeof readFonts>>) {
  const names = wordFont === notoFont ? [notoFont, yaheiFont, '微软雅黑'] : [notoFont];
  const faces = await Promise.all(
    fonts.flatMap(({ weight, data }) =>
      names.map((name) => new FontFace(name, data, { weight }).load()),
    ),
  );
  for (const face of faces) doc.fonts.add(face);
}

export function ensureWordFonts(doc: Document = document) {
  let ready = registrations.get(doc);
  if (!ready) {
    ready = register(doc).catch((error) => {
      registrations.delete(doc);
      files = undefined;
      throw error;
    });
    registrations.set(doc, ready);
  }
  return ready;
}
