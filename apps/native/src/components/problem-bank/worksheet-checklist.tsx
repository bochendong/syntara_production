import { useState } from 'react';
import { Check, ChevronRight, Loader2, X } from 'lucide-react';
import type { NotebookDesignRecipeCheck } from '../../../../../lib/problem-bank/schema';

const labels: Partial<Record<NotebookDesignRecipeCheck['id'], string>> = {
  read: 'Python syntax',
  signature: 'Required function',
  parameter_type: 'Parameter types',
  return_type: 'Return type',
  typecheck: '@typecheck',
  purpose: 'Purpose statement',
  stub: 'Commented stub',
  template_origin: 'Template comment',
  template: 'Template function',
  accumulator: 'Accumulator description and type',
  test_coverage: 'Student test coverage',
  composition: 'Helper composition',
  helper_usage: 'Helper requirements',
  data_definition: 'Data type',
  interpretation: 'Interpretation',
  range_comment: 'Range comment',
  data_examples: 'Data examples',
  empty_list_example: 'Empty-list example',
};

function groupChecks(items: NotebookDesignRecipeCheck[], field: 'target' | 'id') {
  const groups = new Map<string, NotebookDesignRecipeCheck[]>();
  for (const item of items) {
    const group = groups.get(item[field]);
    if (group) group.push(item);
    else groups.set(item[field], [item]);
  }
  return [...groups];
}

function CheckRows({ items, passed }: { items: NotebookDesignRecipeCheck[]; passed: boolean }) {
  return (
    <ul className="space-y-1 px-3 py-2">
      {groupChecks(items, 'id').map(([id, checks]) => {
        const label = labels[checks[0].id] ?? id;
        const details = passed
          ? []
          : [...new Set(checks.flatMap((check) => (check.detail ? [check.detail] : [])))];
        return (
          <li key={id} className="grid grid-cols-[14px_minmax(0,1fr)] gap-2 text-[13px] leading-5">
            {passed ? (
              <Check
                size={14}
                className="mt-[3px] text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
            ) : (
              <X size={14} className="mt-[3px] text-rose-600 dark:text-rose-400" aria-hidden />
            )}
            <div>
              <span className="sr-only">{passed ? 'Passed: ' : 'Needs attention: '}</span>
              <span className="font-medium">{label}</span>
              {details.length ? (
                <ul className="text-slate-600 dark:text-slate-300">
                  {details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function WorksheetChecklist({
  code,
  onCheck,
}: {
  code: string;
  onCheck: (code: string) => Promise<NotebookDesignRecipeCheck[]>;
}) {
  const [report, setReport] = useState<{ code: string; items: NotebookDesignRecipeCheck[] }>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const items = report?.code === code ? report.items : [];

  async function run() {
    setRunning(true);
    setError('');
    try {
      setReport({ code, items: await onCheck(code) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The checklist could not run.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <section aria-label="Design checklist" className="native-code-playground space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 className="text-sm font-semibold leading-5">Design checklist</h3>
          {items.length > 0 ? (
            <span
              role="status"
              className="text-xs leading-5 tabular-nums text-slate-600 dark:text-slate-300"
            >
              {items.filter((item) => item.passed).length}/{items.length} passed
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="pp-run-button shrink-0"
          disabled={running || !code.trim()}
          onClick={() => void run()}
        >
          {running ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          Run checklist
        </button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {report && report.code !== code ? (
        <p role="status">Code changed. Run the checklist again.</p>
      ) : null}
      {groupChecks(items, 'target').map(([target, checks]) => {
        const pending = checks.filter((check) => !check.passed);
        const passed = checks.filter((check) => check.passed);
        return (
          <details
            key={target}
            open={pending.length > 0}
            className="group rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <summary className="grid cursor-pointer list-none grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-[13px] leading-5 [&::-webkit-details-marker]:hidden">
              <ChevronRight size={14} className="text-slate-500 group-open:rotate-90" aria-hidden />
              <span className="break-all font-semibold">{target || 'Python syntax'}</span>
              <span className="tabular-nums text-slate-600 dark:text-slate-300">
                {passed.length}/{checks.length}
                <span className="sr-only"> passed</span>
              </span>
            </summary>
            <div className="border-t border-slate-200 dark:border-slate-700">
              {pending.length > 0 ? <CheckRows items={pending} passed={false} /> : null}
              {passed.length > 0 && pending.length > 0 ? (
                <details className="group/passed">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs leading-5 text-slate-600 dark:text-slate-300 [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={14} className="group-open/passed:rotate-90" aria-hidden />
                    {passed.length} passed checks
                  </summary>
                  <CheckRows items={passed} passed />
                </details>
              ) : passed.length > 0 ? (
                <CheckRows items={passed} passed />
              ) : null}
            </div>
          </details>
        );
      })}
    </section>
  );
}
