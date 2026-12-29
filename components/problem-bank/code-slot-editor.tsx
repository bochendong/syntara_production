'use client';

import { Code2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CodeSlots } from '../../lib/code/slots';
import { restoreSlotDraft, type CodeSlotTemplate } from '../../lib/problem-bank/code-slots';

/**
 * 带空位的代码编辑器：锁住的代码只读显示，只有发光的空位能填。
 * 对外仍然是整段代码（value / onChange），判分和运行不用关心空位。
 */
export function CodeSlotEditor({
  slotTemplate,
  value,
  onChange,
  disabled,
  locale,
  className,
}: {
  slotTemplate: CodeSlotTemplate;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  locale: 'zh-CN' | 'en-US';
  className?: string;
}) {
  const zh = locale === 'zh-CN';
  const values = restoreSlotDraft(slotTemplate, value);
  const filledCount = slotTemplate.slots.filter(({ id }) => values[id]?.trim()).length;

  return (
    <div
      className={cn(
        'flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-white',
        disabled && 'opacity-60',
        className,
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3 text-xs text-slate-600">
        <div className="flex items-center gap-2 font-semibold">
          <Code2 className="h-3.5 w-3.5 text-sky-600" />
          <span>Python</span>
        </div>
        <SlotProgress total={slotTemplate.slots.length} filled={filledCount} zh={zh} />
      </div>
      <CodeSlots
        template={slotTemplate}
        value={value}
        onChange={onChange}
        disabled={disabled}
        locale={locale}
        className="min-h-0 flex-1"
      />
    </div>
  );
}

/** 右上角一排小珠子：填了的亮起来。 */
function SlotProgress({ total, filled, zh }: { total: number; filled: number; zh: boolean }) {
  if (total <= 1) return null;
  return (
    <span
      className="flex items-center gap-1"
      aria-label={zh ? `已填 ${filled}/${total} 个空` : `${filled}/${total} blanks filled`}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-2.5 w-2.5 rounded-full border transition-colors',
            index < filled
              ? 'border-sky-400 bg-gradient-to-br from-white via-sky-300 to-sky-500 shadow-[0_0_6px_rgba(56,189,248,0.6)]'
              : 'border-slate-300 bg-white/70',
          )}
        />
      ))}
    </span>
  );
}
