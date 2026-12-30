import { Fragment, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { renderMathToHtml } from '../../lib/math-engine';
import { wordPromptBlocks, wordPromptInline } from '../chat-rich/word-prompt-blocks';
import { CodeBlock, InlineCode, highlightCode } from '../../../../../lib/code';
import { BlankEquationContext, type BlankField } from '../word-editor/blank-equation';
import { wordKeyLabel, wordShortcut } from '../word-shortcuts';
import { isTableEquation } from './table-equation';
import { statementReasonKey, type WordFields } from './word-fields';
import './word-inline-blanks.css';

type Props = {
  content: NonNullable<WordFields['inline']>;
  values?: Record<string, string>;
  marks?: Record<string, boolean | undefined>;
  locale: 'zh-CN' | 'en-US';
  multiline?: boolean;
  onChange?: (id: string, value: string) => void;
};

// Format only the visible label. The raw tilde and formula strings are
// still the choice IDs, saved drafts and accepted answers.
function logicFormula(value: string) {
  if (/^[A-Zpq() ~∼∧∨→↔]+$/.test(value) && /[~∼∧∨→↔]/.test(value))
    return value.replace(/[~∼]/g, '{\\sim}');
}

function BlankAnswer({
  id,
  label,
  value,
  width,
  marker,
  multiline,
  canUseMath,
  inlineLogic,
  mark,
  write,
}: {
  id: string;
  label: string;
  value: string;
  width?: string;
  marker?: string;
  multiline: boolean;
  canUseMath: boolean;
  inlineLogic?: boolean;
  mark?: boolean;
  write?: (value: string) => void;
}) {
  const commands = useContext(BlankEquationContext);
  const field = useRef<BlankField['current']>(null);
  const [typing, setTyping] = useState(false);
  const math = canUseMath && isTableEquation(value);
  if (!write) {
    const equation = math ? value : inlineLogic && logicFormula(value);
    return (
      <span
        className="word-blank is-answer"
        style={{ minWidth: width }}
        aria-label={label}
        data-mark={mark}
      >
        {equation ? (
          <span dangerouslySetInnerHTML={{ __html: renderMathToHtml(equation) }} />
        ) : (
          value || '—'
        )}
      </span>
    );
  }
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
        data-blank-id={id}
        style={{ minWidth: width }}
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
  const Input = multiline ? 'textarea' : 'input';
  return (
    <Input
      ref={connect}
      aria-label={label}
      data-blank-id={id}
      className="word-blank"
      rows={multiline ? 1 : undefined}
      style={multiline ? { minWidth: 'min(' + width + ', 100% - 6px)' } : { width }}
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
      onChange={(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        write(event.currentTarget.value)
      }
    />
  );
}

// Only declared IDs denote blanks. Other braces can belong to a program
// or a formula. Repeated occurrences read and edit the same answer.
export function WordInlineBlanks({
  content,
  values = {},
  locale,
  marks,
  multiline = false,
  onChange,
}: Props) {
  const { template, blanks, figure, figures } = content;
  const commands = useContext(BlankEquationContext);
  const reasonField = useRef<BlankField['current']>(null);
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
  // Row decisions and choices embedded in a table share draft IDs, keyboard
  // behavior, marking and answer replay with the corresponding written fields.
  function choices(id: string, options: string[], label?: string) {
    const raw =
      Object.hasOwn(values, id) && typeof values[id] === 'string' ? values[id].trim() : '';
    const truth = options[0] === 'True' || options[0] === 'T';
    const current =
      truth && /^(true|t|真)$/i.test(raw)
        ? options[0]
        : truth && /^(false|f|假)$/i.test(raw)
          ? options[1]
          : options.find((s) => s.toLowerCase() === raw.toLowerCase());
    const either = raw === 'T 或 F' && truth && !onChange;
    const mark = marks && Object.hasOwn(marks, id) ? marks[id] : undefined;
    return (
      <span className="word-truth-options" role={label ? 'group' : undefined} aria-label={label}>
        {raw && !current && !either && <span>{raw}</span>}
        {options.map((option) => {
          const selected = current === option || either;
          const symbol = content.inlineLogic && logicFormula(option);
          return (
            <button
              key={option}
              type="button"
              className="practice-answer-select"
              aria-label={symbol ? option : undefined}
              aria-pressed={selected}
              disabled={!onChange}
              data-mark={selected && !onChange ? (mark ?? (marks ? undefined : true)) : undefined}
              onClick={() => onChange?.(id, selected ? '' : option)}
            >
              {symbol ? (
                <span dangerouslySetInnerHTML={{ __html: renderMathToHtml(symbol) }} />
              ) : option === 'Not Well-Formed' ? (
                <abbr title={option}>NWF</abbr>
              ) : (
                option
              )}
            </button>
          );
        })}
      </span>
    );
  }
  function field(index: number, placed = false, program = false) {
    const { id, placeholder, answerKind } = blanks[index];
    used.add(id);
    const mark = marks && Object.hasOwn(marks, id) ? marks[id] : undefined;
    const verdict =
      mark === undefined ? undefined : mark ? (zh ? '正确' : 'Correct') : zh ? '错误' : 'Incorrect';
    const label = [zh ? `第 ${index + 1} 空` : `Blank ${index + 1}`, placeholder, verdict]
      .filter(Boolean)
      .join(' · ');
    const pair = content.fieldOptions?.[index];
    if (pair) return choices(id, pair, label);
    const value = Object.hasOwn(values, id) && typeof values[id] === 'string' ? values[id] : '';
    const min = answerKind === 'number' ? 6 : answerKind === 'math_expression' ? 9 : 12;
    const width = Math.min(32, Math.max(min, Array.from(value).length + 2)) + 'ch';
    return (
      <BlankAnswer
        id={id}
        label={label}
        value={value}
        mark={mark}
        multiline={multiline && !placed}
        width={placed ? undefined : width}
        marker={placed ? `[${index + 1}]` : undefined}
        inlineLogic={content.inlineLogic}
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
          if (run.type === 'code')
            return <InlineCode code={text} language={content.inlinePython ? 'python' : 'text'} />;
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
  // Keep the original answer IDs for existing drafts, submissions and replay.
  if (content.choiceStatements) {
    const options = content.statementOptions ?? ['True', 'False'];
    const title =
      options.length > 2 ? (zh ? '分类题' : 'Classification') : zh ? '判断题' : 'True or false';
    return (
      <div
        className="word-truth"
        role="group"
        aria-label={title}
        data-compact={options.length > 2 || undefined}
        data-quadrants={
          (content.choiceStatements.join(',') === '左上,右上,左下,右下' && options.length === 4) ||
          undefined
        }
        data-reasons={!!content.reasonOption || content.requireReason || undefined}
        data-written-reason={content.requireReason || content.reasonOption === '无效' || undefined}
      >
        {content.choiceStatements.map((statement, index) => {
          const { id } = blanks[index];
          const marker = /^(\d+\.)[ \t]+/.exec(statement);
          const reasonId = statementReasonKey(id);
          const reason = values[reasonId] ?? '';
          const explain = content.requireReason
            ? options.includes(values[id])
            : content.reasonOption && values[id] === content.reasonOption;
          const hint =
            content.reasonOption === '无效'
              ? zh
                ? '反例'
                : 'Counterexample'
              : zh
                ? '理由'
                : 'Reason';
          return (
            <div className="word-truth-row" key={id} role="group" aria-label={statement}>
              <span className="word-truth-statement">
                {marker && <span className="word-truth-index">{marker[1]}</span>}
                <span>{prose(statement.slice(marker?.[0].length ?? 0))}</span>
              </span>
              {explain &&
                (onChange ? (
                  <textarea
                    data-blank-id={reasonId}
                    className="word-truth-reason"
                    rows={1}
                    aria-label={
                      zh
                        ? '第 ' +
                          (index + 1) +
                          (content.reasonOption === 'Not Official'
                            ? ' 式不合规的原因'
                            : ' 项的' + hint)
                        : hint + ' for expression ' + (index + 1)
                    }
                    placeholder={hint}
                    value={reason}
                    onFocus={(event) => {
                      reasonField.current = {
                        element: event.currentTarget,
                        canUseMath: false,
                        source: reason,
                        write: (next) => onChange(reasonId, next),
                      };
                      commands?.current?.select(reasonField);
                    }}
                    onChange={(event) => onChange(reasonId, event.currentTarget.value)}
                  />
                ) : reason ? (
                  <span className="word-truth-reason">{reason}</span>
                ) : null)}
              {choices(id, options)}
            </div>
          );
        })}
      </div>
    );
  }
  const body = blocks.map((block, index) => {
    if (block.kind === 'prose') return <p key={index}>{prose(block.value)}</p>;
    if (block.kind === 'code')
      return (
        <CodeBlock key={index}>
          {fill(block.lines.join('\n'), (text) => highlightCode(text, block.language), true)}
        </CodeBlock>
      );
    // With two sets of choices the statement needs a full line of its own.
    const paired =
      block.rows[0]?.length === 3 &&
      content.fieldOptions?.every((options) => options && options.length > 2);
    return (
      <table key={index} className={paired ? 'word-choice-pairs' : undefined}>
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
