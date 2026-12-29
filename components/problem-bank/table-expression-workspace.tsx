'use client';

import { Console } from '../../lib/code';

import { useState } from 'react';
import { Play } from 'lucide-react';
import { runPythonRowsInBrowser } from '../../lib/client/browser-python';
import type { NotebookProblemPublicTable } from '../../lib/problem-bank/schema';
import { tableRunResultText } from '../../lib/problem-bank/table-problem';

export function TableExpressionWorkspace({ content }: { content: NotebookProblemPublicTable }) {
  const [expression, setExpression] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState('');

  async function run() {
    const code = expression.trim();
    if (!code || running) return;
    setRunning(true);
    setResult('');
    try {
      const [reply] = await runPythonRowsInBrowser({
        rows: [{ id: 'expression', code }],
        setup: content.setupCode,
        files: (content.files ?? []).filter((file) => file.role !== 'expected_output'),
      });
      setResult(
        reply
          ? reply.errorType
            ? tableRunResultText(reply)
            : (reply.value ?? tableRunResultText(reply))
          : 'No result.',
      );
    } catch (cause) {
      setResult(cause instanceof Error ? cause.message : 'The Python workspace could not run.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <section
      aria-label="Python workspace"
      className="mb-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
    >
      <h3 className="text-sm font-semibold">Try a helper</h3>
      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <input
          aria-label="Python expression"
          className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-sm"
          placeholder={content.expressionWorkspace?.placeholder}
          value={expression}
          onChange={(event) => {
            setExpression(event.target.value);
            setResult('');
          }}
          disabled={running}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-50"
          disabled={!expression.trim() || running}
        >
          <Play size={13} aria-hidden="true" />
          {running ? 'Running…' : 'Run'}
        </button>
      </form>
      {result ? (
        <Console className="rounded-md bg-white px-2 py-1.5 font-mono text-sm" role="status">
          {result}
        </Console>
      ) : null}
    </section>
  );
}
