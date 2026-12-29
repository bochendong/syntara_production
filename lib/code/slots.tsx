'use client';
import { codeRows } from './format';
import { renderRuns, highlightCode } from './InlineCode';
import { useMemo, useState, type ReactNode } from 'react';
import { CodeBlock } from './CodeBlock';
import { bindCodeBackspace } from './python-editor-indentation';
import { codeSlotLabel } from './code-slot-label';
import { useCodeSlotDraft } from '../problem-bank/use-code-slot-draft';
import {
  assembleCodeFromSlots,
  codeSlotTemplateFor,
  editableCodeDocument,
  editCodeDocument,
  extractSlotValues,
  restoreSlotDraft,
  parseCodeTemplate,
  type CodeSlotTemplate,
} from '../problem-bank/code-slots';

type SlotProps = {
  template: CodeSlotTemplate;
  value: string;
  previewCode?: string;
  onChange: (code: string, values?: Record<string, string>) => void;
  savedValues?: Record<string, string>;
  disabled?: boolean;
  className?: string;
  locale: 'zh-CN' | 'en-US';
};

export function CodeSlots(props: SlotProps) {
  const segments = useMemo(
    () => parseCodeTemplate(props.template.template, props.template.slots) ?? [],
    [props.template],
  );
  if (segments.some((part) => part.kind === 'slot' && part.slot.kind !== 'block'))
    return <InlineCodeSlots {...props} segments={segments} />;
  return <BlockCodeSlots {...props} />;
}

// Standalone answer views (including code parts of mixed papers) have no
// active editor. Use the same controls without creating an editable draft.
export function CodeReferenceEditor({
  content,
  code,
  locale,
}: {
  content: Record<string, unknown>;
  code: string;
  locale: SlotProps['locale'];
}) {
  const template = codeSlotTemplateFor(content);
  const props = { locale, value: code, previewCode: code, onChange: () => {} };
  return template ? (
    <CodeSlots template={template} {...props} />
  ) : (
    <CodeBlock plain {...props} language={String(content.language ?? 'python')} />
  );
}

function InlineCodeSlots({
  template,
  value,
  previewCode,
  savedValues,
  onChange,
  disabled,
  className,
  locale,
  segments,
}: SlotProps & { segments: NonNullable<ReturnType<typeof parseCodeTemplate>> }) {
  const { values, update } = useCodeSlotDraft(template, value, onChange, savedValues);
  const completed =
    previewCode === undefined
      ? undefined
      : extractSlotValues(template.template, template.slots, previewCode);
  if (completed === null) {
    // A published alternative may be a different implementation. Never
    // substitute the student's own values for a key that doesn't fit.
    return (
      <CodeBlock
        plain
        locale={locale}
        value={value}
        previewCode={previewCode}
        onChange={() => {}}
      />
    );
  }
  return (
    <InlineCodeFields
      values={completed ?? values}
      update={update}
      readOnly={previewCode !== undefined}
      disabled={disabled}
      className={className}
      locale={locale}
      segments={segments}
    />
  );
}

export function InlineCodeBlanks({
  template,
  values,
  onChange,
  disabled,
}: {
  template: CodeSlotTemplate;
  values: Record<string, string>;
  onChange: (id: string, value: string) => void;
  disabled?: boolean;
}) {
  const segments = useMemo(
    () => parseCodeTemplate(template.template, template.slots) ?? [],
    [template],
  );
  return (
    <InlineCodeFields
      values={values}
      update={onChange}
      disabled={disabled}
      locale="en-US"
      segments={segments}
    />
  );
}

type Segments = NonNullable<ReturnType<typeof parseCodeTemplate>>;
type Slot = Extract<Segments[number], { kind: 'slot' }>;
type SlotRow = Array<Slot | { kind: 'text'; tokens: ReactNode; commentNumber?: string }>;

function repeatsBlankNumber(row: SlotRow, placeholder: string) {
  const end = row.at(-1);
  if (end?.kind !== 'text' || !end.commentNumber) return false;
  const number =
    /^(?:complete\s+)?blank\s+(\d+)$/i.exec(placeholder.trim()) ??
    /^第\s*(\d+)\s*空$/.exec(placeholder.trim());
  return number?.[1] === end.commentNumber;
}

// Keep the template punctuation on the code line. Prompts live beside it, never
// in the source used by the compiler, the clipboard or the student's draft.
function slotLines(segments: Segments) {
  // One lexer pass keeps triple-quoted examples open across answer fields.
  // Only actual newlines in each fragment advance the source line number.
  const fragments = segments.map((part) =>
    part.kind === 'text' ? part.text.split(/\r?\n/) : part,
  );
  const highlighted = codeRows(
    fragments.flatMap((part) => (Array.isArray(part) ? part : [])).join('\n'),
  ).map(renderRuns);
  let cursor = 0;
  const rows: SlotRow[] = [[]];
  for (const part of fragments) {
    if (!Array.isArray(part)) rows.at(-1)!.push(part);
    else {
      for (let index = 0; index < part.length; index++) {
        const tokens = highlighted[cursor++];
        if (index) rows.push([]);
        if (tokens.length) {
          const commentNumber = /#\s*(\d+)\s*$/.exec(part[index])?.[1];
          rows.at(-1)!.push({ kind: 'text', tokens, commentNumber });
        }
      }
    }
  }
  return rows;
}

function InlineCodeFields({
  values,
  update,
  disabled,
  readOnly,
  className,
  locale,
  segments,
}: {
  values: Record<string, string>;
  update: (id: string, value: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  className?: string;
  locale: SlotProps['locale'];
  segments: Segments;
}) {
  const slots = segments.filter((part) => part.kind === 'slot');
  function field(part: Slot, index: number, multiple: boolean) {
    const ordinal = slots.indexOf(part) + 1;
    const numbered = multiple || !part.slot.placeholder;
    const { id, kind, hint } = part.slot;
    const placeholder = codeSlotLabel(part.slot.placeholder, locale);
    const text = values[id] ?? '';
    const label = locale === 'zh-CN' ? `第 ${ordinal} 空` : `Blank ${ordinal}`;
    const attributes = {
      'aria-label': label,
      'aria-description': [placeholder, hint].filter(Boolean).join(' · ') || undefined,
      title: hint || placeholder || label,
      value: text,
      disabled,
      readOnly,
      spellCheck: false,
      autoCapitalize: 'off',
      autoComplete: 'off',
      autoCorrect: 'off',
    };
    if (kind === 'block')
      return (
        <span key={index} className="native-code-block">
          <span>{part.indent}</span>
          <textarea
            {...attributes}
            ref={readOnly ? undefined : bindCodeBackspace}
            placeholder={placeholder || `〔${ordinal}〕`}
            rows={text.split('\n').length}
            wrap="off"
            onChange={readOnly ? undefined : (e) => update(id, e.target.value)}
          />
        </span>
      );
    return (
      <span
        key={index}
        className="native-code-blank"
        data-empty={!text.trim() || undefined}
        data-numbered={numbered || undefined}
      >
        <span aria-hidden="true">{text ? highlightCode(text) : '\u00a0'}</span>
        <input
          {...attributes}
          onKeyDown={(event) => {
            if (
              event.key !== 'Enter' ||
              event.nativeEvent.isComposing ||
              event.defaultPrevented ||
              readOnly
            )
              return;
            const input = event.currentTarget;
            const fields = Array.from(
              input
                .closest('.native-slot-sheet')
                ?.querySelectorAll<
                  HTMLInputElement | HTMLTextAreaElement
                >('input:not(:disabled),textarea:not(:disabled)') ?? [],
            );
            const next = fields[fields.indexOf(input) + 1];
            if (next) {
              event.preventDefault();
              event.stopPropagation();
              next.focus();
            }
          }}
          size={1}
          placeholder={numbered ? `〔${ordinal}〕` : undefined}
          onChange={readOnly ? undefined : (e) => update(id, e.target.value)}
        />
      </span>
    );
  }

  const rows = useMemo(() => slotLines(segments), [segments]);
  let lineNumber = 1;
  return (
    <div className={`native-slot-sheet native-code-blanks ${className ?? ''}`}>
      <CodeBlock className="native-slot-source code-answer-highlight">
        {rows.map((row, i) => {
          const fields = row.filter((part) => part.kind === 'slot');
          const notes = fields.flatMap((part) => {
            const { id, kind } = part.slot;
            const placeholder = codeSlotLabel(part.slot.placeholder, locale);
            if (kind === 'block' || !placeholder || values[id]?.trim()) return [];
            if (fields.length === 1 && repeatsBlankNumber(row, placeholder)) return [];
            return [
              fields.length === 1 ? placeholder : `〔${slots.indexOf(part) + 1}〕${placeholder}`,
            ];
          });
          const block = fields.find((part) => part.slot.kind === 'block');
          const height = block ? (values[block.slot.id] ?? '').split('\n').length : 1;
          const numbers = Array.from({ length: height }, () => lineNumber++).join('\n');
          return (
            <span key={i} className="native-code-row">
              <span className="native-slot-numbers" aria-hidden="true">
                {numbers}
              </span>
              <span className="native-code-content">
                <span className="native-code-line">
                  {row.map((part, j) =>
                    part.kind === 'text' ? (
                      <span key={j}>{part.tokens}</span>
                    ) : (
                      field(part, j, fields.length > 1)
                    ),
                  )}
                </span>
                {notes.length > 0 && (
                  <span className="native-code-note" aria-hidden="true">
                    # {notes.join(' · ')}
                  </span>
                )}
              </span>
            </span>
          );
        })}
      </CodeBlock>
    </div>
  );
}

/** Block answers keep the full editor, including indentation and multiline editing. */
function BlockCodeSlots({
  template,
  value,
  previewCode,
  onChange,
  disabled,
  className,
  locale,
}: SlotProps) {
  const templateKey = JSON.stringify(template);
  const read = () => editableCodeDocument(template, restoreSlotDraft(template, value));
  const [draft, setDraft] = useState(() => ({ templateKey, code: value, document: read() }));
  const current =
    draft.templateKey === templateKey && draft.code === value
      ? draft
      : { templateKey, code: value, document: read() };
  if (current !== draft) setDraft(current);

  return (
    <CodeBlock
      value={current.document.text}
      previewCode={previewCode}
      editableRanges={current.document.ranges}
      disabled={disabled}
      locale={locale}
      plain
      emptyRegionHints={current.document.ranges
        .filter((range) => !current.document.text.slice(range.start, range.end).trim())
        .map((range) => ({
          offset: range.end,
          text:
            codeSlotLabel(
              template.slots.find((slot) => slot.id === range.id)?.placeholder,
              locale,
            ) ?? (locale === 'zh-CN' ? '在这里写代码' : 'Write code here'),
        }))}
      className={`native-unified-code ${className ?? ''}`}
      onChange={(text, caretAfterEdit) => {
        const document = editCodeDocument(current.document, text, caretAfterEdit);
        if (!document) return false;
        const values = Object.fromEntries(
          document.ranges.map((range) => [range.id, text.slice(range.start, range.end)]),
        );
        const code = assembleCodeFromSlots(template.template, template.slots, values);
        setDraft({ templateKey, code, document });
        onChange(code, values);
        return true;
      }}
    />
  );
}
