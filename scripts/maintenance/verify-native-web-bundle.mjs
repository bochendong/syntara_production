// Run after scripts/deploy/build-native-web.mjs with the Google staging flags.
// Measure emitted files, including workers and SDK assets Vite omits from its gzip report.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { brotliDecompressSync, gzipSync } from 'node:zlib';
import {
  nativeEntryAssets,
  nativeStartupAssets,
  nativeTransferAssets,
} from '../deploy/native-web-assets.mjs';

const root = new URL('../../public/native-web/', import.meta.url);
assert.ok(!existsSync(new URL('mock-mini-lectures/', root)), 'Offline preview assets in web build');
for (const file of [
  'games/sandbox-brawl/index.html',
  'licenses/NotoSansSC.txt',
  'python-runtime/pyodide.mjs',
]) {
  assert.ok(existsSync(new URL(file, root)), 'Missing web asset: ' + file);
}
const assets = new URL('assets/', root);
const files = readdirSync(assets);
const html = readFileSync(new URL('index.html', root), 'utf8');
const bytes = (file) => readFileSync(new URL(file, assets));

function asset(pattern) {
  const found = files.filter((name) => pattern.test(name));
  assert.equal(found.length, 1, 'Expected one ' + pattern + ', found ' + found.join(', '));
  return found[0];
}

function measure(label, names) {
  let raw = 0;
  let gzip = 0;
  let negotiated = 0;
  for (const name of names) {
    const content = bytes(name);
    raw += content.length;
    const size = gzipSync(content).length;
    gzip += size;
    negotiated += files.includes(name + '.br') ? bytes(name + '.br').length : size;
  }
  console.log(label, { raw, gzip, negotiated });
  return { raw, gzip, negotiated };
}

const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', root), 'utf8'));
const gate = nativeEntryAssets(html);
assert.ok(gate.has(manifest['index.html'].file.slice('assets/'.length)));
const startup = nativeStartupAssets(manifest);
const compressed = nativeTransferAssets(manifest);
// Check the complete static graph, including the browser repository. A lazy
// import can still end up in the entry through a shared helper or manual chunk.
for (const name of [
  'CourseWorkspace',
  'CourseFiles',
  'ChatRichText',
  'problem-rich-text',
  'math-runtime',
  'python-parser',
  'AdminPage',
  'StorePage',
]) {
  const file = asset(new RegExp('^' + name + '-[\\w-]{8}\\.js$'));
  assert.ok(!startup.has(file), 'Unexpected initial download: ' + file);
  assert.ok(
    compressed.has(file) && files.includes(file + '.br'),
    'Missing on-demand Brotli: ' + file,
  );
}
for (const file of gate) {
  assert.ok(startup.has(file), 'Unexpected preload: ' + file);
  assert.doesNotMatch(
    file,
    /^(?:workspace-entry|course-workspace|app-styles|chat-|math-runtime|python-parser|local-data)/,
  );
}
const login = measure('Before browser authentication (JS and CSS)', gate);
assert.ok(login.gzip < 110_000, 'Browser auth gate regression');
const entry = new Set([...startup].filter((name) => /\.m?js$/.test(name)));
const styles = [...startup].filter((name) => name.endsWith('.css'));
assert.ok(styles.length, 'Expected a stylesheet in the web entry');
const practice = asset(/^ProblemPracticePage-[\w-]{8}\.js$/);
assert.ok(!entry.has(practice), 'Load the practice editor only when opening a question');
const engine = asset(/^docx-engine\.engine-[\w-]{8}\.js$/);
const worker = asset(/^word-body\.worker-[\w-]{8}\.js$/);
const runtime = asset(/^word-collaboration-[\w-]{8}\.js$/);
assert.ok(bytes(worker).includes(runtime), 'Worker must load the shared runtime');
assert.ok(
  html.includes('name="word-collaboration" content="' + runtime + '"'),
  'Wrong worker hint',
);
const zip = asset(/^docx-zip-worker-.*\.js$/);
const loader = bytes(asset(/^docx-engine\.url-[\w-]{8}\.js$/));
for (const file of [engine, zip]) {
  assert.ok(loader.includes('/native-web/assets/' + file), 'Unresolved Word asset: ' + file);
}
for (const file of entry) {
  assert.doesNotMatch(
    file,
    /^(?:WordEditor|docx-|word-|pdf|mathlive|jszip|paper-plan|markdown-code|paper-runtime|practice-editions|ClassroomPage|TeachPage|ChatActivity|ChatProblemPeek|ProblemBankPage)/,
  );
}
for (const file of files) {
  if (file.endsWith('.br')) {
    const original = bytes(file.slice(0, -3));
    const encoded = bytes(file);
    assert.ok(
      encoded.length < original.length && brotliDecompressSync(encoded).equals(original),
      'Invalid Brotli representation of ' + file,
    );
  } else if (/\.m?js$/.test(file) && bytes(file).length >= 500_000) {
    assert.ok(files.includes(file + '.br'), 'Missing Brotli representation of ' + file);
  }
  assert.doesNotMatch(
    file,
    /^(?:sqlite-repository|browser-preview-seed|bundled-learning-content|docx-engine\.es)-/,
  );
}
for (const weight of [400, 700]) {
  asset(new RegExp('^noto-sans-sc-chinese-simplified-' + weight + '-normal-[\\w-]{8}\\.woff2$'));
}
asset(/^NotoSansSC-Regular-[\w-]{8}\.ttf$/);
asset(/^NotoSansSC-Bold-[\w-]{8}\.ttf$/);

// These groups are independent. The collaboration worker is only needed for eligible documents.
assert.ok(entry.has(asset(/^browser-repository-[\w-]{8}\.js$/)));
for (const name of [...entry, ...styles]) {
  if (bytes(name).length >= 1_024) {
    assert.ok(files.includes(name + '.br'), 'Missing startup Brotli representation of ' + name);
  }
}
const initial = measure('Authenticated startup scripts including browser repository', entry);
assert.ok(initial.raw < 2_750_000 && initial.gzip < 950_000, 'Initial bundle size regression');
const css = measure('Startup stylesheets', styles);
assert.ok(css.raw < 510_000, 'Workspace stylesheet regression');
assert.ok(initial.negotiated + css.negotiated < 480_000, 'Signed-in startup transfer regression');
measure('Word engine', [engine]);
const bootstrap = measure('Collaboration worker entry', [worker]);
assert.ok(bootstrap.raw <= 8_000);
const collaboration = measure('Collaboration worker with runtime', [worker, runtime]);
assert.ok(collaboration.negotiated < 3_550_000, 'Collaboration transfer regression');
measure('DOCX ZIP worker', [zip]);
