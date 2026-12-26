import { spawnSync } from 'node:child_process';
import { copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
if (
  process.env.SYNTARA_APP_ENV !== 'staging' ||
  process.env.SYNTARA_NATIVE_ACCESS_POLICY !== 'google-test'
) {
  console.log('Native web: skipped outside Google staging.');
  process.exit(0);
}
const result = spawnSync(
  'pnpm',
  [
    '--filter',
    '@syntara/native',
    'exec',
    'vite',
    'build',
    '--base',
    '/native-web/',
    '--outDir',
    '../../public/native-web',
    '--emptyOutDir',
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, VITE_SYNTARA_CHANNEL: 'staging', VITE_SYNTARA_WEB_APP: '1' },
  },
);
if (result.status !== 0) process.exit(result.status ?? 1);
// Keep the originals for clients without Brotli, range requests and static
// previews. Compress only the heavy, fingerprinted JavaScript files once.
const assets = new URL('../../public/native-web/assets/', import.meta.url);
for (const file of readdirSync(assets)) {
  if (!/^\w[\w.-]*-[\w-]{8}\.m?js$/.test(file)) continue;
  const source = new URL(file, assets);
  if (statSync(source).size < 500_000) continue;
  const compressed = brotliCompressSync(readFileSync(source), {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_QUALITY]: 9,
      [constants.BROTLI_PARAM_LGWIN]: 24,
    },
  });
  writeFileSync(new URL(file + '.br', assets), compressed);
}
// This isolated browser check uses normal Google staging authentication and never saves attempts.
copyFileSync(
  new URL('../qa/native-grading-check.html', import.meta.url),
  new URL('../../public/native-web/grading-check.html', import.meta.url),
);
process.exit(0);
