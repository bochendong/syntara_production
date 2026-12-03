import { Fragment, type ReactNode } from 'react';
import { parseCodeTemplate } from './code-slots';
import type { NotebookProblemPublicCode } from './schema';
import styles from './readonly-code-template.module.css';

type CodeSource = Pick<
  NotebookProblemPublicCode,
  'template' | 'slots' | 'starterCode' | 'language'
>;

export function ReadonlyCodeTemplate({
  content,
  highlight,
}: {
  content: CodeSource;
  highlight: (code: string, language?: string) => ReactNode;
}) {
  const template = content.template?.trim() ? content.template : null;
  const source = template ?? content.starterCode;
  if (!source?.trim()) return null;
  const segments = template ? parseCodeTemplate(template, content.slots ?? []) : null;
  return (
    <pre aria-label="题目给定代码" className={styles.source}>
      <code>
        {segments
          ? segments.map((part, index) =>
              part.kind === 'text' ? (
                <Fragment key={index}>{highlight(part.text, content.language)}</Fragment>
              ) : (
                <Fragment key={index}>
                  {part.indent}
                  <span className={styles.blank} title={part.slot.hint}>
                    {part.slot.placeholder ??
                      (part.slot.kind === 'expr' ? '填写表达式' : '在这里写代码')}
                  </span>
                </Fragment>
              ),
            )
          : highlight(source, content.language)}
      </code>
    </pre>
  );
}
