import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import test, { after } from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = readFileSync(resolve(root, 'apps/native/src/data/word-python.worker.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const temporary = mkdtempSync(resolve(tmpdir(), 'syntara-debug-worker-'));
const modulePath = resolve(temporary, 'worker.mjs');
writeFileSync(modulePath, compiled);
const moduleURL = pathToFileURL(modulePath).href;
const indexURL = `${dirname(require.resolve('pyodide/package.json'))}/`;
after(() => rmSync(temporary, { recursive: true, force: true }));

// Execute the browser worker's real code and installed Python runtime. Only the
// worker message bridge is adapted to Node; submitted code sees no host globals.
function session(t) {
  const worker = new Worker(
    `
      const {parentPort} = require('node:worker_threads');
      globalThis.self = {postMessage: message => parentPort.postMessage(message)};
      import(${JSON.stringify(moduleURL)}).then(() => {
        parentPort.on('message', data => self.onmessage({data}));
      });
    `,
    { eval: true, env: {}, execArgv: [] },
  );
  t.after(() => worker.terminate());
  return (code) =>
    new Promise((done, reject) => {
      const receive = (message) => {
        if (message.type === 'ready') return;
        worker.off('message', receive);
        worker.off('error', reject);
        done(message);
      };
      worker.once('error', reject);
      worker.on('message', receive);
      worker.postMessage({ code, indexURL });
    });
}
test('Word cells share Python state within one document only', { timeout: 40000 }, async (t) => {
  const run = session(t);
  assert.equal((await run('numbers = [2,3]\nprint(numbers)')).output, '[2, 3]');
  assert.equal((await run('[x*x for x in numbers]')).output, '[4, 9]');
  assert.equal((await run('1/0')).error, true);
  assert.equal((await run('sum(numbers)')).output, '5');
  assert.match((await session(t)('print(numbers)')).output, /NameError/);
  assert.equal((await run('print("x"*20000)')).type, 'limit');
});
