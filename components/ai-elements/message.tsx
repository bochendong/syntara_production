'use client';

import { cn } from '@/lib/utils';
import { CodeBlock, InlineCode } from '../../lib/code';
import { chatCodeLanguage, codeLanguageLabel } from '../../lib/code/syntax';
import { createMathPlugin } from '@streamdown/math';
import { memo, useMemo, type ComponentProps } from 'react';
import { Streamdown, CodeBlockCopyButton, CodeBlockDownloadButton } from 'streamdown';

const math = createMathPlugin({ singleDollarTextMath: true });

export type MessageResponseProps = ComponentProps<typeof Streamdown>;

// Streamdown handles incremental Markdown and math. The source itself uses
// the document renderer, including untagged fences and code inside tables.
type CodeElementProps = { children?: unknown; className?: unknown; node?: unknown };
function messageCode(
  controls: MessageResponseProps['controls'],
): NonNullable<MessageResponseProps['components']> {
  const buttons = typeof controls === 'object' ? controls.code : controls;
  const copy = typeof buttons === 'object' ? buttons.copy !== false : buttons !== false;
  const download = typeof buttons === 'object' ? buttons.download !== false : buttons !== false;
  return {
    inlineCode: ({ children }: CodeElementProps) => (
      <InlineCode code={String(children ?? '')} className="problem-rich-inline-code" />
    ),
    code: ({ children, className }: CodeElementProps) => {
      const source = String(children ?? '').replace(/\n$/, '');
      const language = chatCodeLanguage(
        source,
        /(?:^|\s)language-([^\s]+)/.exec(String(className ?? ''))?.[1] ?? '',
      );
      return (
        <div
          data-streamdown="code-block"
          className="my-3 overflow-hidden rounded-lg border bg-white text-slate-900"
        >
          <div
            data-streamdown="code-block-header"
            className="flex h-8 items-center gap-2 border-b bg-slate-50 px-3 text-xs"
          >
            <span className="mr-auto">{codeLanguageLabel(language)}</span>
            {download && <CodeBlockDownloadButton code={source} language={language} />}
            {copy && <CodeBlockCopyButton code={source} />}
          </div>
          <CodeBlock code={source} language={language} lineNumbers />
        </div>
      );
    },
  };
}

export const MessageResponse = memo(
  ({ className, plugins, components, controls, ...props }: MessageResponseProps) => {
    const renderers = useMemo(
      () => ({ ...messageCode(controls), ...components }),
      [controls, components],
    );
    return (
      <Streamdown
        className={cn(
          'size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
          '[&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1',
          className,
        )}
        plugins={{ math, ...plugins }}
        controls={controls}
        components={renderers}
        {...props}
      />
    );
  },
);

MessageResponse.displayName = 'MessageResponse';
