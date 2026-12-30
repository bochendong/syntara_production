import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBuildRevision } from '../../lib/version/source-revision';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { pythonRuntimePlugin } from './python-runtime-plugin';
import { handwritingGradingPlugin } from './handwriting-grading-plugin.mjs';
import { previewChatPlugin } from './preview-chat-plugin.mjs';
import { stagingPreviewPlugin } from './staging-preview-plugin.mjs';
import { webChunks, wordWorkerAssets, wordWorkerChunk } from './web-chunks';
import { vendorLimitKB, webBundleBudget } from './web-bundle-budget';

const host = process.env.TAURI_DEV_HOST;
const web = process.env.VITE_SYNTARA_WEB_APP === '1';

export default defineConfig({
  worker: {
    format: 'es',
    rollupOptions: web ? { output: { manualChunks: wordWorkerChunk } } : undefined,
  },
  // The browser entry keeps the engine and individual fonts as separate, cacheable
  // assets. Only alias the root used by the SDK and its React wrapper. Desktop and
  // mobile retain the packaged engine for offline use and custom protocol URLs.
  resolve: {
    alias: web
      ? [
          { find: /^superdoc$/, replacement: 'superdoc/url' },
          // Only the hosted App needs a network boundary before the workspace.
          {
            find: /^\/src\/main\.tsx$/,
            replacement: fileURLToPath(new URL('./src/web-main.tsx', import.meta.url)),
          },
        ]
      : [],
  },
  build: web
    ? {
        copyPublicDir: false,
        manifest: true,
        // The per-file guard below fails the build above 500 kB for app code.
        chunkSizeWarningLimit: vendorLimitKB,
        rollupOptions: { output: { manualChunks: webChunks() } },
      }
    : undefined,
  define: {
    'import.meta.env.SYNTARA_WEB_WORD_FONTS': JSON.stringify(web),
    'import.meta.env.VITE_SYNTARA_REVISION': JSON.stringify(
      readBuildRevision(fileURLToPath(new URL('../../', import.meta.url))) ||
        execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    ),
  },
  plugins: [
    react(),
    tailwindcss(),
    web && wordWorkerAssets(),
    web && webBundleBudget(),
    // SuperDoc registers compiler options. Use the compiler-enabled entry in
    // the development server only, leaving production's Vue runtime intact.
    {
      name: 'syntara-vue-dev',
      apply: 'serve',
      config() {
        return {
          resolve: { alias: [{ find: /^vue$/, replacement: 'vue/dist/vue.esm-bundler.js' }] },
        };
      },
    },
    // The web repository never installs the offline demo lectures. Keep serving
    // them in dev and copying them in native builds along with the seed data.
    web && {
      name: 'syntara-web-public-files',
      apply: 'build',
      writeBundle({ dir }) {
        if (!dir) return;
        const source = fileURLToPath(new URL('./public/', import.meta.url));
        const offline = join(source, 'mock-mini-lectures');
        cpSync(source, dir, { recursive: true, filter: (path) => path !== offline });
      },
    },
    pythonRuntimePlugin(),
    handwritingGradingPlugin(),
    previewChatPlugin(),
    stagingPreviewPlugin(),
  ],
  // Avoid reloading the app on the first lazy document preview in development.
  optimizeDeps: {
    // The DOCX engine resolves its ZIP worker relative to import.meta.url.
    // Prebundling moves only the engine into .vite/deps, leaving the worker behind.
    exclude: ['@superdoc/docx-engine'],
    include: [
      'pdfjs-dist',
      '@superdoc/react',
      // Use the importer name, not its alias target. Prebundling both creates a
      // shared chunk with no package origin for the external DOCX engine.
      'superdoc',
      // Share runtime instances between the external engine and the SDK.
      'superdoc > vue',
      'yjs',
      ...(web ? ['superdoc/collaboration-worker'] : []),
      'mathlive',
      'echarts/core',
      'echarts/components',
      'echarts/charts',
      'echarts/renderers',
    ],
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
});
