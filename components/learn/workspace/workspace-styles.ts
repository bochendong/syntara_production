import { cn } from '@/lib/utils';
export const courseMarkdownClassName = cn(
  'w-full max-w-none select-text break-words text-[12px] leading-[1.7] text-[#28251f] dark:text-slate-100',
  '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
  '[&_p]:mb-2.5 [&_p]:mt-0',
  '[&_strong]:font-semibold [&_strong]:text-foreground',
  '[&_h1]:mb-[7px] [&_h1]:mt-[18px] [&_h1]:text-[15px] [&_h1]:font-semibold [&_h1]:leading-[1.35]',
  '[&_h2]:mb-[7px] [&_h2]:mt-[18px] [&_h2]:text-[15px] [&_h2]:font-semibold [&_h2]:leading-[1.35]',
  '[&_h3]:mb-[7px] [&_h3]:mt-[18px] [&_h3]:text-[13px] [&_h3]:font-semibold [&_h3]:leading-[1.35]',
  '[&_ul]:mb-[11px] [&_ul]:mt-0 [&_ol]:mb-[11px] [&_ol]:mt-0 [&_ul]:pl-5 [&_ol]:pl-5',
  '[&_li]:mb-1',
  '[&_blockquote]:my-[11px] [&_blockquote]:rounded-r-[7px] [&_blockquote]:border-l-[3px] [&_blockquote]:border-[#c7a678] [&_blockquote]:bg-[#faf7f1] [&_blockquote]:px-2.5 [&_blockquote]:py-[7px] dark:[&_blockquote]:border-slate-600 dark:[&_blockquote]:bg-white/5',
  '[&_blockquote]:text-foreground [&_blockquote_p]:my-0',
  '[&_hr]:my-3.5 [&_hr]:border-border',
  '[&_code]:rounded-[4px] [&_code]:bg-[#f7f1e9] [&_code]:px-[0.32em] [&_code]:py-[0.1em] [&_code]:font-mono [&_code]:text-[0.9em] dark:[&_code]:bg-white/10',
  '[&_[data-streamdown=code-block]]:my-5 [&_[data-streamdown=code-block]]:max-w-full [&_[data-streamdown=code-block]]:overflow-hidden [&_[data-streamdown=code-block]]:rounded-lg [&_[data-streamdown=code-block]]:border [&_[data-streamdown=code-block]]:border-border [&_[data-streamdown=code-block]]:bg-muted/60',
  '[&_[data-streamdown=code-block-body]]:text-sm [&_[data-streamdown=code-block-body]]:leading-6',
  '[&_table]:my-5 [&_table]:block [&_table]:w-full [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:rounded-lg [&_table]:border [&_table]:border-border [&_table]:border-separate [&_table]:border-spacing-0',
  '[&_thead]:bg-muted/80',
  '[&_th]:border-b [&_th]:border-r [&_th]:border-border [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-sm [&_th]:font-semibold [&_th:last-child]:border-r-0',
  '[&_td]:border-b [&_td]:border-r [&_td]:border-border/70 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_td]:text-sm [&_td:last-child]:border-r-0',
  '[&_tbody_tr:last-child_td]:border-b-0',
);
export const learnAssistantActionCardWidthClassName = 'w-full max-w-none';

export const rightRailCardClassName =
  'rounded-[13px] border border-slate-200/80 bg-white/[0.94] shadow-[0_5px_16px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-slate-950/[0.88]';

export const rightRailRowClassName =
  'rounded-[10px] border border-slate-200/70 bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-white/5';

export const rightRailSectionTitleClassName =
  'text-[13px] font-semibold leading-5 text-slate-700 dark:text-slate-200';
export const rightRailSectionIconClassName = 'size-3.5 text-slate-400 dark:text-slate-500';

export const rightRailIconButtonClassName =
  'grid size-8 shrink-0 place-items-center rounded-full bg-white/75 text-slate-500 shadow-sm ring-1 ring-slate-200/80 transition hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-100 dark:bg-white/5 dark:text-slate-400 dark:ring-white/10 dark:hover:bg-white/10 dark:hover:text-slate-100 dark:focus-visible:ring-sky-300/20';
