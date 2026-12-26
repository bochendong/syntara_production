import type { Plugin } from 'vite';

// Vite's aggregate warning has one threshold and omits worker and asset JS.
// Keep 500 kB for every application chunk and all new dependencies. Only
// already-lazy vendor distributions get individual limits, in emitted bytes.
const limits = new Map<string, number>([
  ['word-body.worker', 8_000],
  ['word-collaboration', 12_800_000],
  ['docx-engine.engine', 18_000_000],
  ['word-sdk', 1_120_000],
  ['mathlive.min', 850_000],
  ['emacs-lisp', 800_000],
  ['cpp', 650_000],
  ['wasm', 650_000],
]);

export const vendorLimitKB = 1300;
export function scriptLimit(name: string) {
  if (/^pdf(?:-worker-inline|\.worker)(?:-[0-9a-f]+|\.min)$/.test(name))
    return vendorLimitKB * 1000;
  if (/^docx-zip-worker-[\w-]+$/.test(name)) return 800_000;
  return limits.get(name) ?? 500_000;
}

export function webBundleBudget(): Plugin {
  return {
    name: 'syntara-web-bundle-budget',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        const match = /^assets\/(.+)-[\w-]{8}\.m?js$/.exec(file.fileName);
        if (!match) continue;
        const limit = scriptLimit(match[1]);
        const content = file.type === 'chunk' ? file.code : file.source;
        const bytes = Buffer.byteLength(content);
        if (bytes > limit)
          this.error(
            file.fileName + ' exceeds its JS budget (' + bytes + ' > ' + limit + ' bytes)',
          );
      }
    },
  };
}
