import assert from 'node:assert/strict';
import test from 'node:test';
import { indexURL, pythonWorker } from './python-worker-fixture.mjs';

function session(t) {
  const worker = pythonWorker('word-python.worker.ts');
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
