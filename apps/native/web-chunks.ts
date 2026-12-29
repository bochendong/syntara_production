import type { Plugin, Rollup } from 'vite';

// Boundaries are static entry points. Rollup keeps dynamic imports (including
// the syntax grammars and the document engine) outside these groups.
const featureRoots = new Map(
  Object.entries({
    // Keep the transcriptions of scanned prompts and symbols separate from
    // the Word editor. They load with the interactive handout reader.
    'data/handout-prompt-map.ts': 'handout-sources',
    'components/handout/logic-figures.ts': 'handout-sources',
    'components/handout/logic-symbols.ts': 'handout-sources',
    'components/handout/mat102-notation.ts': 'handout-sources',
    'components/handout/phl-instructions.ts': 'handout-sources',
    'components/handout/mat135-symbols.ts': 'handout-sources',
    'components/handout/mat136-scan-text.ts': 'handout-sources',
    'components/handout/mat136-symbols.ts': 'handout-sources',
    'components/handout/symbol-sources.ts': 'handout-sources',
    'components/ChatDesk.tsx': 'chat-ui',
    'components/PhonePages.tsx': 'shared-pages',
    'components/chat-rich/ChatRichText.tsx': 'chat-rich',
    'components/problem-bank/ut/edition.ts': 'practice-editions',
    'components/ProblemBankPage.tsx': 'problem-bank',
    'components/TeachPage.tsx': 'classroom',
    'components/CourseWorkspace.tsx': 'course-workspace',
  }),
);

// Preserve the cascade of the original single entry. Walk static edges only:
// editor and preview styles must still arrive with their lazy modules.
export function webChunks(): Rollup.GetManualChunk {
  let entryStyles: Set<string> | undefined;
  return (id, { getModuleIds, getModuleInfo }) => {
    if (id.endsWith('.css')) {
      if (!entryStyles) {
        const seen = new Set(
          Array.from(getModuleIds()).filter((key) => getModuleInfo(key)?.isEntry),
        );
        seen.forEach((key) => {
          for (const dep of getModuleInfo(key)?.importedIds ?? []) seen.add(dep);
        });
        entryStyles = new Set(Array.from(seen).filter((key) => key.endsWith('.css')));
      }
      if (entryStyles.has(id)) return 'app-styles';
      return;
    }
    if (id.endsWith('/lib/paper-runtime.ts')) return 'paper-runtime';
    if (id.includes('/apps/native/src/')) return featureRoots.get(id.split('/apps/native/src/')[1]);
    if (id === '\0commonjsHelpers.js' || id === '\0vite/preload-helper.js') return 'react-runtime';
    const pkg = id.split('/node_modules/').pop()!;
    if (/^(?:react\/|react-dom\/(?:index|client|cjs\/react-dom(?:-client)?\.production))/.test(pkg))
      return 'react-runtime';
    if (pkg === 'katex/dist/katex.mjs') return 'math-runtime';
    if (pkg.startsWith('@lezer/python/')) return 'python-parser';
    if (/^(?:dexie\/|zod\/|@tauri-apps\/api\/core\.js)/.test(pkg)) return 'local-data';
    if (pkg.startsWith('@streamdown/code/')) return 'markdown-code';
    if (pkg.startsWith('zrender/')) return 'chart-canvas';
    if (pkg.startsWith('vue/') || pkg.startsWith('@vue/')) return 'word-vue';
    if (pkg.startsWith('yjs/')) return 'word-yjs';
    if (pkg === 'superdoc/dist/url/superdoc.es.js') return 'word-sdk';
    if (pkg.startsWith('jszip/')) return 'jszip';
    if (pkg.startsWith('docx-preview/')) return 'word-preview';
  };
}

export function wordWorkerChunk(id: string) {
  if (
    id.includes('/node_modules/superdoc/dist/public/collaboration-worker.') ||
    id.includes('/node_modules/yjs/')
  )
    return 'word-collaboration';
}

// Publish a URL only. Room eligibility and the decision to fetch it belong
// to the editor, so the browser does no worker work on the landing page.
export function wordWorkerAssets(): Plugin {
  return {
    name: 'syntara-word-worker-assets',
    apply: 'build',
    transformIndexHtml(_, { bundle }) {
      const runtime = Object.keys(bundle ?? {}).find((name) =>
        /^assets\/word-collaboration-[\w-]{8}\.js$/.test(name),
      );
      if (!runtime) throw new Error('Missing Word collaboration runtime');
      return [
        {
          tag: 'meta',
          attrs: { name: 'word-collaboration', content: runtime.slice('assets/'.length) },
        },
      ];
    },
  };
}
