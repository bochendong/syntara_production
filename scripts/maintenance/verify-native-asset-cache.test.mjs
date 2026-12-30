import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import test from 'node:test';
import { createJiti } from 'jiti';
import {
  nativeEntryAssets,
  nativeStartupAssets,
  nativeTransferAssets,
  shouldCompressNativeAsset,
} from '../deploy/native-web-assets.mjs';

// Next normally installs this global in its server runtime before loading route helpers.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const { unstable_getResponseFromNextConfig } = await import('next/experimental/testing/server.js');
const { default: nextConfig } = await createJiti(import.meta.url).import('../../next.config.ts');

async function cacheControl(path) {
  const response = await unstable_getResponseFromNextConfig({
    url: 'http://localhost' + path,
    nextConfig,
  });
  return response.headers.get('cache-control');
}

function googleStaging(t) {
  const previous = {
    SYNTARA_APP_ENV: process.env.SYNTARA_APP_ENV,
    SYNTARA_NATIVE_ACCESS_POLICY: process.env.SYNTARA_NATIVE_ACCESS_POLICY,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.SYNTARA_APP_ENV = 'staging';
  process.env.SYNTARA_NATIVE_ACCESS_POLICY = 'google-test';
}

test('webpack isolates staging CSS discovery and tracks PostCSS configuration', (t) => {
  googleStaging(t);
  function cacheFor(env) {
    process.env.SYNTARA_APP_ENV = env;
    const cache = {
      type: 'filesystem',
      version: 'next-version',
      buildDependencies: { config: ['next.config.ts'] },
    };
    return nextConfig.webpack({ cache }, { isServer: true }).cache;
  }
  const staging = cacheFor('staging');
  assert.notEqual(staging.version, cacheFor('production').version);
  assert.match(staging.version, /^next-version/);
  assert.deepEqual(staging.buildDependencies.config, ['next.config.ts']);
  assert.deepEqual(staging.buildDependencies.postcss, [join(process.cwd(), 'postcss.config.mjs')]);
});

test('Google staging caches fingerprinted native scripts, styles, fonts and images', async (t) => {
  googleStaging(t);
  for (const file of [
    'docx-engine.es-AFbxpyYs.js',
    'docx-zip-worker-C5Y2nf8k-BM-A_-4i.js',
    'pdf.worker.min-iDqQPrd3.mjs',
    'index-lrvexUpt.css',
    'KaTeX_AMS-Regular-DMm9YOAa.woff',
    'KaTeX_Caligraphic-Bold-Dq_IR9rO.woff2',
    'KaTeX_AMS-Regular-DRggAlZN.ttf',
    'lmmono8-regular-B0wu8mFc.otf',
    'engine-BYwI8W1i.png',
    'practice-intelligence-marble-v1-sPYavYQA.webp',
  ]) {
    assert.equal(
      await cacheControl('/native-web/assets/' + file),
      'public, max-age=31536000, immutable',
      file,
    );
  }
});

test('mutable files, other directories, login and APIs get no asset cache override', async (t) => {
  googleStaging(t);
  for (const path of [
    '/test/app',
    '/native-login',
    '/api/auth/session',
    '/api/native/v1/workspace-files',
    '/native-web/index.html',
    '/native-web/assets/index.js',
    '/native-web/assets/index-BMrua-a.js',
    '/native-web/assets/index-BMrua-aK9.js',
    '/native-web/assets/index-BMrua-aK.js.map',
    '/native-web/assets/index-BMrua-aK.js/',
    '/native-web/assets/index-BMrua-aK.html',
    '/native-web/assets/word-example-BCwnSBGI.docx',
    '/native-web/assets/sub/index-BMrua-aK.js',
    '/native-web/assets/sub%2Findex-BMrua-aK.js',
    '/native-web/games/index-BMrua-aK.js',
    '/api/native-web/assets/index-BMrua-aK.js',
  ]) {
    assert.equal(await cacheControl(path), null, path);
  }
});

test('the asset cache override requires both native web build flags', async (t) => {
  googleStaging(t);
  const path = '/native-web/assets/index-BMrua-aK.js';
  process.env.SYNTARA_APP_ENV = 'production';
  assert.equal(await cacheControl(path), null);
  process.env.SYNTARA_APP_ENV = 'staging';
  delete process.env.SYNTARA_NATIVE_ACCESS_POLICY;
  assert.equal(await cacheControl(path), null);
});

test('precompress fingerprinted startup scripts and styles while keeping the large script rule', () => {
  const entry = nativeEntryAssets(`
    <script type="module" crossorigin src="/native-web/assets/index-aBcd1234.js"></script>
    <link rel="modulepreload" href="/native-web/assets/chat-ui-aaBB1234.js">
    <link rel="stylesheet" crossorigin href="/native-web/assets/app-styles-AA_bb-12.css">
    <meta name="word-collaboration" content="/native-web/assets/word-collaboration-BBb1c234.js">
    <link rel="stylesheet" href="/home-showcase/assets/demo-00112233.css">
    <link rel="preload" href="/native-web/assets/math-aaa11122.woff2">
  `);
  assert.deepEqual(
    [...entry],
    ['index-aBcd1234.js', 'chat-ui-aaBB1234.js', 'app-styles-AA_bb-12.css'],
  );
  for (const name of entry) {
    assert.ok(shouldCompressNativeAsset(name, 1_024, entry));
    assert.equal(shouldCompressNativeAsset(name, 500, entry), false);
  }
  const manifest = {
    'index.html': { file: 'assets/index-aBcd1234.js', dynamicImports: ['workspace'] },
    'src/data/browser-repository.ts': { file: 'assets/browser-repository-0a1b2C3d.js' },
    workspace: {
      file: 'assets/workspace-entry-12345678.js',
      imports: ['shared'],
      dynamicImports: ['quiz', 'src/components/CourseWorkspace.tsx'],
    },
    shared: {
      file: 'assets/shared-12345678.js',
      css: ['assets/styles-12345678.css'],
      imports: ['workspace'],
    },
    quiz: { file: 'assets/quiz-12345678.js' },
    'src/components/CourseWorkspace.tsx': {
      file: 'assets/CourseWorkspace-12345678.js',
      imports: ['files'],
      dynamicImports: ['quiz'],
    },
    files: { file: 'assets/files-12345678.js', css: ['assets/files-12345678.css'] },
  };
  const startup = nativeStartupAssets(manifest);
  const compressed = nativeTransferAssets(manifest);
  for (const file of ['CourseWorkspace-12345678.js', 'files-12345678.js', 'files-12345678.css']) {
    assert.ok(!startup.has(file));
    assert.ok(shouldCompressNativeAsset(file, 25_000, compressed));
  }
  assert.ok(!compressed.has('quiz-12345678.js'));
  assert.ok(shouldCompressNativeAsset('browser-repository-0a1b2C3d.js', 25_000, startup));
  assert.ok(startup.has('styles-12345678.css'));
  assert.ok(startup.has('shared-12345678.js'));
  assert.ok(!startup.has('quiz-12345678.js'));
  assert.ok(shouldCompressNativeAsset('pdf.worker.min-ABC12345.mjs', 500_000, entry));
  assert.ok(shouldCompressNativeAsset('docx-engine.engine-ABcD1234.js', 600_000, entry));
  assert.equal(shouldCompressNativeAsset('editor-4321abcd.js', 499_999, entry), false);
  assert.equal(shouldCompressNativeAsset('editor-4321abcd.css', 600_000, entry), false);
  assert.equal(shouldCompressNativeAsset('index.js', 600_000, entry), false);
});

test('only complete staging asset pairs negotiate Brotli, preserving range and identity requests', async (t) => {
  googleStaging(t);
  const root = mkdtempSync(join(tmpdir(), 'native-encoding-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  t.mock.method(process, 'cwd', () => root);
  const dir = join(root, 'public/native-web/assets');
  mkdirSync(dir, { recursive: true });
  const word = 'word-collaboration-SWaj8-ab.js';
  const pdf = 'pdf.worker.min-TRau_w9X.mjs';
  const css = 'app-styles-abcD_123.css';
  const missing = 'word-collaboration-Missing0.js';
  const missingCss = 'app-styles-Missing1.css';
  const staleCss = 'app-styles-Missing2.css';
  for (const name of [
    word,
    word + '.br',
    pdf,
    pdf + '.br',
    css,
    css + '.br',
    missing,
    missingCss,
    staleCss + '.br',
    'index.js',
    'index.js.br',
  ]) {
    writeFileSync(join(dir, name), 'fixture');
  }
  const get = async (file, encoding, extra = {}) => {
    const url = 'http://localhost/native-web/assets/' + file;
    const { headers } = await unstable_getResponseFromNextConfig({
      url,
      nextConfig,
      headers: { 'accept-encoding': encoding, ...extra },
    });
    const compressed = headers.get('content-encoding');
    assert.equal(headers.get('x-middleware-rewrite'), compressed ? url + '.br' : null);
    if (compressed) {
      assert.equal(
        headers.get('content-type'),
        file === css ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
      );
    }
    return headers;
  };
  for (const name of [word, pdf, css]) {
    for (const value of ['br', 'gzip, br, zstd', 'gzip, BR;q=1.00']) {
      const headers = await get(name, value);
      assert.equal(headers.get('content-encoding'), 'br');
      assert.equal(headers.get('vary'), 'Accept-Encoding');
    }
    for (const value of [
      'identity',
      'gzip',
      'gzip, br;q=0',
      'br;q=0.000, gzip',
      'br;q=0.5',
      'xbr',
    ]) {
      const headers = await get(name, value);
      assert.equal(headers.get('content-encoding'), null);
      assert.equal(headers.get('vary'), 'Accept-Encoding');
    }
    const range = await get(name, 'gzip, br', { range: 'bytes=0-2047' });
    assert.equal(range.get('content-encoding'), null);
    assert.match(range.get('cache-control'), /no-transform/);
  }
  for (const file of [
    missing,
    missingCss,
    staleCss,
    css + '.br',
    'index.js',
    word + '.br',
    word + '.map',
    word.replace('.js', 'xjs'),
  ]) {
    assert.equal((await get(file, 'br')).get('content-encoding'), null);
  }
  process.env.SYNTARA_APP_ENV = 'production';
  assert.equal((await get(word, 'br')).get('content-encoding'), null);
  assert.equal((await get(css, 'br')).get('content-encoding'), null);
});
