import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const require = createRequire(import.meta.url);
export const indexURL = `${dirname(require.resolve('pyodide/package.json'))}/`;

// Load the real entry in its source directory so relative TypeScript imports
// (including the CPSC 103 runtime) resolve just as they do in the native build.
export function pythonWorker(entry) {
  const path = fileURLToPath(new URL('../../apps/native/src/data/' + entry, import.meta.url));
  return new Worker(
    `
      const { parentPort } = require('node:worker_threads');
      const { createJiti } = require(${JSON.stringify(require.resolve('jiti'))});
      const entry = ${JSON.stringify(path)};
      globalThis.self = { postMessage: message => parentPort.postMessage(message) };
      createJiti(entry).import(entry).then(() => {
        parentPort.on('message', data => self.onmessage({data}));
      });
    `,
    { eval: true, env: {}, execArgv: [] },
  );
}
