import { lazy, Suspense, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Tooltip } from 'radix-ui';
import type { NotebookProblemPublicTable } from '../../../../../lib/problem-bank/schema';
import { renderMathToHtml } from '../../lib/math-engine';
import { wordKeyLabel, wordShortcut } from '../word-shortcuts';
import { isTableEquation, tableEquationRange, tableEquationValue } from './table-equation';
import '../word-editor.css';
import './exam-word-sheet.css';
import './table-equation.css';

const WordEquation = lazy(() => import('../WordEquation'));

type FieldProps = {
  label: string;
  expression?: string;
  kind: NotebookProblemPublicTable['columns'][number]['cellKind'];
  value: string;
  disabled?: boolean;
  zh: boolean;
  onChange: (value: string) => void;
};

function EquationDialog({
  label,
  expression,
  kind,
  zh,
  source,
  apply,
  close,
}: Pick<FieldProps, 'label' | 'expression' | 'kind' | 'zh'> & {
  source: string;
  apply: (source: string) => void;
  close: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [canvas, setCanvas] = useState<HTMLDivElement | null>(null);
  const [notice, setNotice] = useState('');
  const commit = useRef<(() => Promise<boolean>) | null>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="table-equation-dialog"
      aria-labelledby={title}
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="word-pane">
        <div className="table-equation-title" id={title}>
          <strong>{zh ? '公式' : 'Equation'}</strong>
          <span>{label}</span>
          {expression && <code>{expression}</code>}
        </div>
        <div className="word-ribbon">
          <Tooltip.Provider delayDuration={320} skipDelayDuration={160} disableHoverableContent>
            <Suspense
              fallback={
                <span role="status">{zh ? '正在加载公式编辑器…' : 'Loading equation editor…'}</span>
              }
            >
              {canvas && (
                <WordEquation
                  canvas={canvas}
                  anchor={null}
                  initialSource={source}
                  initialPixels={22}
                  scale={1}
                  writeSource={apply}
                  close={close}
                  notice={setNotice}
                  commit={commit}
                />
              )}
            </Suspense>
          </Tooltip.Provider>
        </div>
        <div className="table-equation-canvas" ref={setCanvas} />
        <div className="table-equation-actions">
          <span role="status">
            {notice ||
              (kind === 'python_value'
                ? zh
                  ? '请填写 Python 的结果值。公式不会自动求值。'
                  : 'Enter the Python value. Expressions are not evaluated.'
                : '')}
          </span>
          <button type="button" onClick={close}>
            {zh ? '取消' : 'Cancel'}
          </button>
          <button type="button" onClick={() => void commit.current?.()}>
            {zh ? '填入答案' : 'Insert'}
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

export function TableEquationField({
  label,
  kind,
  expression,
  value,
  disabled,
  zh,
  onChange,
}: FieldProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const output = useRef<HTMLButtonElement>(null);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const formula = zh ? '公式' : 'Equation';
  const preview = isTableEquation(value) && kind !== 'output' && kind !== 'code';
  function open() {
    const field = input.current;
    if (field && !disabled)
      setRange(tableEquationRange(value, field.selectionStart, field.selectionEnd));
  }
  function close() {
    setRange(null);
  }
  return (
    <div className="table-equation-field">
      <textarea
        ref={input}
        aria-label={label}
        data-kind={kind}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (wordShortcut(event.nativeEvent)?.[0] !== 'formula') return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) open();
        }}
        placeholder={zh ? '填写答案…' : 'Enter answer…'}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={Math.min(8, Math.max(kind === 'output' ? 3 : 1, value.split('\n').length))}
      />
      {preview && (
        <button
          type="button"
          ref={output}
          className="table-equation-preview"
          disabled={disabled}
          aria-label={label + ' · ' + value}
          onClick={() => setRange({ start: 0, end: value.length })}
          dangerouslySetInnerHTML={{ __html: renderMathToHtml(value) }}
        />
      )}
      <button
        type="button"
        className="table-equation-open"
        disabled={disabled}
        aria-label={formula + ' · ' + label}
        aria-haspopup="dialog"
        title={wordKeyLabel(formula, 'formula')}
        onClick={open}
      >
        <span aria-hidden="true">π</span>
        <span>{formula}</span>
      </button>
      {range && !disabled && (
        <EquationDialog
          label={label}
          expression={expression}
          zh={zh}
          kind={kind}
          source={value.slice(range.start, range.end)}
          apply={(source) => {
            const text = tableEquationValue(source);
            onChange(value.slice(0, range.start) + text + value.slice(range.end));
            const caret = range.start + text.length;
            requestAnimationFrame(() => {
              const field = input.current;
              if (!field) return;
              field.setSelectionRange(caret, caret);
              // showModal restores the previously focused textarea on close.
              // Leave source editing before focusing the rendered equation.
              if (output.current) field.blur();
              (output.current ?? field).focus({ preventScroll: true });
            });
          }}
          close={close}
        />
      )}
    </div>
  );
}
