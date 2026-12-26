import type { PyodideInterface } from 'pyodide';

// A document owns one worker. The UI serializes runs and terminates the
// worker on stop, timeout, restart or document close.
let python: PyodideInterface | undefined;
self.onmessage = async ({
  data: { indexURL, code },
}: MessageEvent<{ indexURL: string; code: string }>) => {
  let output = '',
    error = false;
  const decoder = new TextDecoder();
  let remaining = 16384;
  const write = (buffer: Uint8Array) => {
    output += decoder.decode(buffer.subarray(0, Math.max(0, remaining)), { stream: true });
    if (remaining >= 0 && buffer.length > remaining) self.postMessage({ type: 'limit', output });
    remaining -= buffer.length;
    return buffer.length;
  };
  try {
    if (!python) {
      const { loadPyodide } = (await import(
        /* @vite-ignore */ indexURL + 'pyodide.mjs'
      )) as typeof import('pyodide');
      python = await loadPyodide({
        indexURL,
        jsglobals: {},
        stdin: () => null,
        stdout: () => {},
        stderr: () => {},
      });
    }
    python.setStdout({ write });
    python.setStderr({ write });
    self.postMessage({ type: 'ready' });
    // displayhook prints the last expression with Python's own repr.
    python.runPython(
      `__import__('sys').displayhook(__import__('pyodide').code.eval_code(${JSON.stringify(code)}, globals=globals(), filename='<代码块>'))`,
    );
  } catch (e) {
    error = true;
    const message = e instanceof Error ? e.message : String(e);
    const at = message.indexOf('File "<代码块>"');
    output += (output ? '\n' : '') + message.slice(Math.max(at, 0)).slice(-8000);
  } finally {
    try {
      python?.runPython("__import__('sys').stdout.flush(); __import__('sys').stderr.flush()");
    } catch {
      /* stream closed by code */
    }
    self.postMessage({
      type: 'done',
      output: (output + decoder.decode()).slice(0, 17000).trimEnd(),
      error,
    });
  }
};
