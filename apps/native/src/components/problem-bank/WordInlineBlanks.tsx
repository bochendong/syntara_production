import { Fragment, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { renderMathToHtml } from '../../lib/math-engine';
import { wordPromptBlocks, wordPromptInline } from '../chat-rich/word-prompt-blocks';
import { wordExampleLines } from '../word-code-example';
import { BlankEquationContext, type BlankField } from '../word-editor/blank-equation';
import { wordKeyLabel, wordShortcut } from '../word-shortcuts';
import { isTableEquation } from './table-equation';
import type { WordFields } from './word-fields';
import './word-inline-blanks.css';

type Props = {
  content: NonNullable<WordFields['inline']>;
  values?: Record<string, string>;
  marks?: Record<string, boolean | undefined>;
  locale: 'zh-CN' | 'en-US';
  onChange?: (id: string, value: string) => void;
};

function BlankAnswer({
  label,
  value,
  width,
  marker,
  canUseMath,
  mark,
  write,
}: {
  label: string;
  value: string;
  width?: string;
  marker?: string;
  canUseMath: boolean;
  mark?: boolean;
  write?: (value: string) => void;
}) {
  const commands = useContext(BlankEquationContext);
  const field = useRef<BlankField['current']>(null);
  const [typing, setTyping] = useState(false);
  const math = canUseMath && isTableEquation(value);
  if (!write)
    return (
      <span
        className="word-blank is-answer"
        style={{ minWidth: width }}
        aria-label={label}
        data-mark={mark}
      >
        {math ? (
          <span dangerouslySetInnerHTML={{ __html: renderMathToHtml(value) }} />
        ) : (
          value || '—'
        )}
      </span>
    );
  const connect = (element: HTMLElement | null) => {
    field.current = element ? { element, source: value, write, canUseMath } : null;
  };
  const select = () => commands?.current?.select(field);
  const shortcut = (event: React.KeyboardEvent) => {
    if (!canUseMath || !commands?.current || wordShortcut(event.nativeEvent)?.[0] !== 'formula')
      return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) commands.current.open(field);
  };
  if (math && !typing && commands)
    return (
      <button
        type="button"
        ref={connect}
        className="word-blank is-equation"
        aria-label={label + ' · ' + value}
        title={wordKeyLabel('编辑公式', 'formula')}
        onFocus={select}
        onClick={() => commands.current?.open(field)}
        onKeyDown={(event) => {
          shortcut(event);
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            write('');
            requestAnimationFrame(() => field.current?.element.focus({ preventScroll: true }));
          }
        }}
        dangerouslySetInnerHTML={{ __html: renderMathToHtml(value) }}
      />
    );
  return (
    <input
      ref={connect}
      aria-label={label}
      className="word-blank"
      style={{ width }}
      placeholder={marker}
      value={value}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      onFocus={() => {
        setTyping(true);
        select();
      }}
      onBlur={() => setTyping(false)}
      onKeyDown={shortcut}
      onChange={(event) => write(event.currentTarget.value)}
    />
  );
}

// Only declared IDs denote blanks. Other braces can belong to a program
// or a formula. Repeated occurrences read and edit the same answer.
export function WordInlineBlanks({ content, values = {}, locale, marks, onChange }: Props) {
  const { template, blanks, figure, figures } = content;
  const [failedImages, setFailedImages] = useState(() => new Set<string>());
  const used = new Set<string>();
  const zh = locale === 'zh-CN';
  const blocks = useMemo(() => {
    try {
      return wordPromptBlocks(template);
    } catch {
      // Imported rows with unequal column counts are still answerable as text.
      return [{ kind: 'prose' as const, value: template }];
    }
  }, [template]);
  function field(index: number, placed = false, program = false) {
    const { id, placeholder, answerKind } = blanks[index];
    used.add(id);
    const mark = marks && Object.hasOwn(marks, id) ? marks[id] : undefined;
    const verdict =
      mark === undefined ? undefined : mark ? (zh ? '正确' : 'Correct') : zh ? '错误' : 'Incorrect';
    const label = [zh ? `第 ${index + 1} 空` : `Blank ${index + 1}`, placeholder, verdict]
      .filter(Boolean)
      .join(' · ');
    const value = Object.hasOwn(values, id) && typeof values[id] === 'string' ? values[id] : '';
    const min = answerKind === 'number' ? 6 : answerKind === 'math_expression' ? 9 : 12;
    const width = Math.min(32, Math.max(min, Array.from(value).length + 2)) + 'ch';
    return (
      <BlankAnswer
        label={label}
        value={value}
        mark={mark}
        width={placed ? undefined : width}
        marker={placed ? `[${index + 1}]` : undefined}
        canUseMath={!program && answerKind !== 'code_token'}
        write={onChange ? (next) => onChange(id, next) : undefined}
      />
    );
  }
  function fill(source: string, render: (text: string) => ReactNode, program = false) {
    const nodes: ReactNode[] = [];
    let start = 0;
    for (const match of source.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
      const index = blanks.findIndex(({ id }) => id === match[1].trim());
      if (index < 0) continue;
      nodes.push(
        <Fragment key={match.index}>
          {render(source.slice(start, match.index))}
          {field(index, false, program)}
        </Fragment>,
      );
      start = match.index + match[0].length;
    }
    return (
      <>
        {nodes}
        {render(source.slice(start))}
      </>
    );
  }
  function prose(value: string) {
    return Array.from(wordPromptInline(value), (run, index) => (
      <Fragment key={index}>
        {fill(run.value, (text) => {
          if (!text) return null;
          if (run.type === 'code') return <code>{text}</code>;
          if (run.type === 'math')
            return (
              <span
                dangerouslySetInnerHTML={{
                  __html: renderMathToHtml(text, { displayMode: run.displayMode }),
                }}
              />
            );
          return text
            .split(/\*\*([^*]+)\*\*/g)
            .map((piece, n) => (n % 2 ? <strong key={n}>{piece}</strong> : piece));
        })}
      </Fragment>
    ));
  }
  const body = blocks.map((block, index) => {
    if (block.kind === 'prose') return <p key={index}>{prose(block.value)}</p>;
    if (block.kind === 'code')
      return (
        <pre key={index}>
          {fill(
            block.lines.join('\n'),
            (text) =>
              wordExampleLines(text.split('\n'), block.language).map((line, row) => (
                <Fragment key={row}>
                  {row > 0 && '\n'}
                  {line.map((run, n) => (
                    <span key={n} style={{ color: '#' + run.color }}>
                      {run.text}
                    </span>
                  ))}
                </Fragment>
              )),
            true,
          )}
        </pre>
      );
    return (
      <table key={index}>
        <tbody>
          {block.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{prose(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  });
  return (
    <div
      className="word-inline-blanks"
      role="group"
      aria-label={
        onChange
          ? zh
            ? '填空'
            : 'Fill in the blanks'
          : marks
            ? zh
              ? '历史作答'
              : 'Submitted answers'
            : zh
              ? '参考答案'
              : 'Reference answer'
      }
    >
      {body}
      {figures.map(({ image, positions }) => (
        <figure className="word-blank-figure" key={image.id}>
          {failedImages.has(image.src) ? (
            image.alt || (zh ? '题图加载失败' : 'Image unavailable')
          ) : (
            <div className="word-blank-image">
              <img
                src={image.src}
                alt={image.alt || (zh ? '题图' : 'Question diagram')}
                width={image.width}
                height={image.height}
                draggable={false}
                onError={() => setFailedImages((previous) => new Set(previous).add(image.src))}
              />
              {positions.map(({ index, centerX, centerY, width }) => (
                <span
                  key={index}
                  className="word-blank-marker"
                  style={{
                    left: centerX * 100 + '%',
                    top: centerY * 100 + '%',
                    width: width * 100 + '%',
                  }}
                >
                  {field(index, true)}
                </span>
              ))}
            </div>
          )}
          {image.caption && <figcaption>{prose(image.caption)}</figcaption>}
        </figure>
      ))}
      {blanks.map(({ id, placeholder }, index) =>
        used.has(id) ? null : (
          <label key={id}>
            {figure
              ? `[${index + 1}]`
              : placeholder || (zh ? `第 ${index + 1} 空` : `Blank ${index + 1}`)}
            {field(index)}
          </label>
        ),
      )}
    </div>
  );
}
