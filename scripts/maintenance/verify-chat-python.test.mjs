import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { loadPyodide } from 'pyodide';
const { traceProgram, readReplay } = await createJiti(import.meta.url).import(
  '../../apps/native/src/components/chat-rich/python-trace.ts',
);
const py = await loadPyodide({ jsglobals: {} });
function replay(script) {
  let output = '';
  py.setStdout({
    batched: (line) => {
      output += line;
    },
  });
  py.runPython(traceProgram(script));
  assert.ok(Buffer.byteLength(output) < 65536);
  return readReplay(output);
}
test('traces mutations after each Python line, with object identity and stdout', () => {
  const { steps, error, output } = replay(
    'a = [1,2]\nb = a\nc = a[:]\nb[0] = 9\nprint("改变", c, a)',
  );
  assert.equal(error, '');
  assert.deepEqual(
    steps.map((s) => s.line),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(steps[3].variables, [
    ['a, b', '[9, 2]'],
    ['c', '[1, 2]'],
  ]);
  assert.equal(steps[3].printed, 0);
  assert.equal(output, '改变 [1, 2] [9, 2]\n');
  assert.equal(steps[4].printed, output.length);
});
test('captures nested calls, loops, exceptions, strings and cycles', () => {
  const { steps, output } = replay(
    'def f(x):\n    return x+1\nfor i in range(2):\n    print(f(i))',
  );
  assert.deepEqual(
    steps.filter((s) => s.scope === 'f').map((s) => s.variables),
    [
      [
        ['x', '0'],
        ['return', '1'],
      ],
      [
        ['x', '1'],
        ['return', '2'],
      ],
    ],
  );
  assert.equal(output, '1\n2\n');
  assert.match(replay('x = 0\nprint(1/x)').error, /第 2 行 · ZeroDivisionError/);
  assert.match(replay('if True').error, /第 1 行 · SyntaxError/);
  assert.equal(replay('a=[]\na.append(a)\nprint(a)').output, '[[...]]\n');
  assert.equal(replay('print("a\\nb")').output, 'a\nb\n');
});
test('bounds replay storage and rejects malformed records', () => {
  const result = replay('for i in range(10000):\n    x=i\nprint(i)');
  assert.ok(result.truncated);
  assert.ok(result.steps.length <= 240);
  assert.equal(result.output, '9999\n');
  assert.throws(() => readReplay('{"steps":[{"line":1}]}'));
});
