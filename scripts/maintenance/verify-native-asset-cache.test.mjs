import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import test from 'node:test';
import { createJiti } from 'jiti';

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

test('only complete staging script pairs negotiate Brotli, preserving range and identity requests', async (t) => {
  googleStaging(t);
  const root = mkdtempSync(join(tmpdir(), 'native-encoding-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  t.mock.method(process, 'cwd', () => root);
  const dir = join(root, 'public/native-web/assets');
  mkdirSync(dir, { recursive: true });
  const word = 'word-collaboration-SWaj8-ab.js';
  const pdf = 'pdf.worker.min-TRau_w9X.mjs';
  const missing = 'word-collaboration-Missing0.js';
  for (const name of [word, word + '.br', pdf, pdf + '.br', missing, 'index.js', 'index.js.br']) {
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
    if (compressed) assert.match(headers.get('content-type'), /^application\/javascript/);
    return headers;
  };
  for (const name of [word, pdf]) {
    for (const value of ['br', 'gzip, br, zstd', 'gzip, BR;q=1.00']) {
      const headers = await get(name, value);
      assert.equal(headers.get('content-encoding'), 'br');
      assert.equal(headers.get('vary'), 'Accept-Encoding');
    }
    for (const value of ['identity', 'gzip', 'gzip, br;q=0', 'br;q=0.000, gzip', 'xbr']) {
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
    'index.js',
    word + '.br',
    word + '.map',
    word.replace('.js', 'xjs'),
  ]) {
    assert.equal((await get(file, 'br')).get('content-encoding'), null);
  }
  process.env.SYNTARA_APP_ENV = 'production';
  assert.equal((await get(word, 'br')).get('content-encoding'), null);
});
