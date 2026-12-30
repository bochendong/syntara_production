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
    // Group the data, not the helpers also used by the course picker.
    'components/problem-bank/ut/editions.json': 'practice-editions',
    'components/problem-bank/ut/placements.json': 'practice-editions',
  }),
);

// Preserve the cascade of the original single entry. Walk static edges only:
// editor and preview styles must still arrive with their lazy modules.
export function webChunks(): Rollup.GetManualChunk {
  let login: Set<string> | undefined;
  let workspace: Set<string> | undefined;
  return (id, { getModuleIds, getModuleInfo }) => {
    if (!login || !workspace) {
      const reachable = (roots: string[]) => {
        const seen = new Set(roots);
        seen.forEach((key) => {
          for (const dep of getModuleInfo(key)?.importedIds ?? []) seen.add(dep);
        });
        return seen;
      };
      const ids = Array.from(getModuleIds());
      login = reachable(ids.filter((key) => getModuleInfo(key)?.isEntry));
      workspace = reachable(ids.filter((key) => key.endsWith('/src/workspace-entry.ts')));
    }
    if (id.endsWith('.css')) {
      if (login.has(id)) return 'login-styles';
      if (workspace.has(id)) return 'app-styles';
      return;
    }
    if (id.endsWith('/lib/paper-runtime.ts')) return 'paper-runtime';
    if (id.includes('/apps/native/src/')) {
      const source = id.split('/apps/native/src/')[1];
      // Shared helpers must stay on the login side of the dynamic import.
      if (login.has(id) && source !== 'web-main.tsx') return 'auth';
      return featureRoots.get(source);
    }
    if (id === '\0commonjsHelpers.js' || id === '\0vite/preload-helper.js') return 'react-runtime';
    const pkg = id.split('/node_modules/').pop()!;
    if (/^(?:react\/|react-dom\/(?:index|client|cjs\/react-dom(?:-client)?\.production))/.test(pkg))
      return 'react-runtime';
    if (pkg === 'katex/dist/katex.mjs') return 'math-runtime';
    if (pkg.startsWith('@lezer/python/')) return 'python-parser';
    if (pkg === '@tauri-apps/api/core.js') return 'auth';
    if (/^(?:dexie\/|zod\/)/.test(pkg)) return 'local-data';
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
