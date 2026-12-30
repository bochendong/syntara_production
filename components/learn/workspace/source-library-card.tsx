import { BookOpenCheck, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LearnSourceUploadStatus } from './source-uploads';

export type SourceLibraryTile = {
  id: string;
  courseId: string;
  tileKind: 'source' | 'notebook' | 'transient';
  title: string;
  subtitle: string;
  dateLabel: string;
  coverImagePath: string | null;
  placeholderLabel: string;
  typeLabel: string;
  updatedAt: number;
  isProblemBank: boolean;
  status: LearnSourceUploadStatus | null;
  error: string | null;
  sourceHash: string | null;
  textNotebookIds: string[];
  textSectionIds: string[];
  textBlocks: Array<{
    id: string;
    title: string;
    markdown: string;
  }>;
};

function sourceLibraryCoverTone(seed: string) {
  const tones = [
    {
      shell:
        'bg-[radial-gradient(circle_at_78%_12%,rgba(125,211,252,0.72),transparent_34%),radial-gradient(circle_at_16%_76%,rgba(167,139,250,0.42),transparent_32%),linear-gradient(150deg,#f8fbff,#dff4ff_48%,#b9e3f8)] text-slate-800',
      accent: 'bg-sky-500',
      soft: 'bg-white/42',
    },
    {
      shell:
        'bg-[radial-gradient(circle_at_22%_18%,rgba(252,165,165,0.62),transparent_32%),radial-gradient(circle_at_80%_72%,rgba(134,239,172,0.48),transparent_34%),linear-gradient(150deg,#fffaf4,#fde7da_45%,#c6f6d5)] text-slate-800',
      accent: 'bg-emerald-500',
      soft: 'bg-white/46',
    },
    {
      shell:
        'bg-[radial-gradient(circle_at_82%_18%,rgba(253,224,71,0.62),transparent_32%),radial-gradient(circle_at_18%_72%,rgba(147,197,253,0.58),transparent_36%),linear-gradient(150deg,#fffdf7,#eef6ff_45%,#dbeafe)] text-slate-800',
      accent: 'bg-amber-500',
      soft: 'bg-white/48',
    },
  ];
  const hash = Array.from(seed).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return tones[hash % tones.length];
}

export function SourceLibraryGeneratedCover({
  tile,
  size = 'grid',
}: {
  tile: SourceLibraryTile;
  size?: 'grid' | 'detail';
}) {
  const tone = sourceLibraryCoverTone(tile.sourceHash || tile.title);
  const isDetail = size === 'detail';
  return (
    <div
      className={cn(
        'relative flex size-full flex-col overflow-hidden text-left',
        tone.shell,
        isDetail ? 'p-8' : 'p-3',
      )}
    >
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,0.24)_1px,transparent_1px),linear-gradient(180deg,rgba(255,255,255,0.22)_1px,transparent_1px)] bg-[size:36px_36px]" />
      <div className="absolute -left-10 top-10 size-32 rounded-full bg-white/30 blur-2xl" />
      <div className="absolute -right-12 bottom-8 size-40 rounded-full bg-sky-200/34 blur-2xl" />
      <div
        className={cn(
          'absolute rounded-full shadow-[0_0_0_10px_rgba(255,255,255,0.22)]',
          tone.accent,
          isDetail ? 'right-14 top-20 size-5' : 'right-5 top-12 size-2.5',
        )}
      />
      <div
        className={cn(
          'absolute rotate-[-26deg] rounded-full bg-white/58',
          isDetail ? 'left-16 top-36 h-2 w-44' : 'left-7 top-16 h-1 w-20',
        )}
      />
      <div
        className={cn(
          'absolute rotate-[33deg] rounded-full bg-white/46',
          isDetail ? 'right-20 top-44 h-2 w-36' : 'right-6 top-20 h-1 w-16',
        )}
      />

      <div className="relative z-10 flex items-start justify-between gap-3">
        <span
          className={cn(
            'rounded-full bg-white/72 font-bold uppercase tracking-normal text-slate-600 shadow-sm',
            isDetail ? 'px-3 py-1.5 text-xs' : 'px-2 py-0.5 text-[10px]',
          )}
        >
          {tile.placeholderLabel}
        </span>
        <FileText
          className={cn('text-white/86 drop-shadow-sm', isDetail ? 'size-6' : 'size-4')}
          strokeWidth={1.8}
        />
      </div>

      <div className={cn('relative z-10 mt-auto', isDetail ? 'space-y-5' : 'space-y-2')}>
        <div
          className={cn(
            'w-fit rounded-full font-semibold text-slate-700 shadow-sm',
            tone.soft,
            isDetail ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-[10px]',
          )}
        >
          {tile.typeLabel}
        </div>
        <h3
          className={cn(
            'font-semibold leading-tight tracking-normal text-slate-900',
            isDetail ? 'max-w-[520px] text-5xl' : 'line-clamp-3 text-[17px]',
          )}
        >
          {tile.title}
        </h3>
        <div
          className={cn(
            'border-t border-slate-900/10 pt-2 font-medium text-slate-700/82',
            isDetail ? 'flex items-center justify-between gap-3 text-sm' : 'space-y-0.5 text-[9px]',
          )}
        >
          <span className={cn(!isDetail && 'block truncate')}>{tile.subtitle}</span>
          <span className={cn(!isDetail && 'block truncate')}>{tile.dateLabel}</span>
        </div>
      </div>
    </div>
  );
}

/** Lightweight grid face: no cover image fetch; real cover loads only in detail view. */
export function SourceLibraryListCardFace({ tile }: { tile: SourceLibraryTile }) {
  if (tile.tileKind === 'notebook') {
    return (
      <div className="relative size-full text-left">
        <span className="absolute inset-y-1 left-0 z-[3] flex w-[18px] flex-col items-center justify-evenly rounded-l-[10px] bg-[linear-gradient(90deg,#1e3a5f_0%,#2b4d78_55%,#243f63_100%)] shadow-[inset_-1px_0_0_rgba(255,255,255,0.18),inset_1px_0_0_rgba(0,0,0,0.18)]">
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              className="size-2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#f8fafc_0%,#94a3b8_45%,#475569_100%)] shadow-[0_0_0_1px_rgba(15,23,42,0.25),inset_0_1px_1px_rgba(255,255,255,0.55)]"
            />
          ))}
        </span>
        <span className="absolute bottom-2 right-0 top-2 z-[1] w-2.5 rounded-r-lg bg-[repeating-linear-gradient(180deg,#fff_0_2px,#e2e8f0_2px_3px)] shadow-[2px_0_0_#f1f5f9,4px_0_0_#e2e8f0,6px_0_8px_rgba(15,23,42,0.08)]" />
        <span
          className="absolute bottom-0 left-3.5 right-1.5 top-0 z-[2] grid grid-rows-[auto_1fr_auto_auto] gap-2.5 overflow-hidden rounded-r-[14px] border border-l-0 border-slate-400/35 px-3.5 pb-3.5 pl-4 pt-4 shadow-[0_12px_28px_rgba(15,23,42,0.12),inset_0_2px_0_rgba(255,255,255,0.70),-2px_0_6px_rgba(15,23,42,0.08)] transition group-hover:shadow-[0_18px_34px_rgba(15,23,42,0.16),inset_0_2px_0_rgba(255,255,255,0.70),-2px_0_6px_rgba(15,23,42,0.10)]"
          style={{
            background:
              'linear-gradient(90deg,rgba(15,23,42,.06) 0 1px,transparent 1px 100%),linear-gradient(180deg,transparent 0,transparent 28px,rgba(148,163,184,.22) 28px,rgba(148,163,184,.22) 29px),repeating-linear-gradient(180deg,transparent 0 27px,rgba(148,163,184,.18) 27px 28px),linear-gradient(145deg,#f7fafc 0%,#eef4f8 48%,#e8eef4 100%)',
          }}
        >
          <span className="w-fit rounded border border-blue-600/20 bg-white/70 px-2 py-[3px] text-[10px] font-bold uppercase tracking-[0.06em] text-slate-700">
            {tile.typeLabel}
          </span>
          <strong className="line-clamp-4 text-sm font-bold leading-[1.4] tracking-[0.01em] text-slate-900">
            {tile.title}
          </strong>
          <span className="grid gap-0.5 text-[11px] leading-[1.35] text-slate-500">
            <span className="truncate">{tile.subtitle}</span>
            <span className="truncate">{tile.dateLabel}</span>
          </span>
          <span className="inline-flex w-fit min-w-[4.25rem] items-center justify-center rounded-lg bg-blue-700 px-[11px] py-1.5 text-xs font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
            打开
          </span>
        </span>
      </div>
    );
  }

  const Icon = tile.isProblemBank ? BookOpenCheck : FileText;
  return (
    <div className="relative flex size-full flex-col overflow-hidden bg-gradient-to-b from-slate-50 via-white to-sky-50/80 p-3 text-left dark:from-slate-900 dark:via-slate-950 dark:to-slate-900">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-400/80 via-sky-300/50 to-transparent" />
      <div className="relative z-10 flex items-start justify-between gap-2">
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
          {tile.placeholderLabel}
        </span>
        <span className="grid size-7 place-items-center rounded-full bg-sky-50 text-sky-600 ring-1 ring-sky-100 dark:bg-sky-400/10 dark:text-sky-200 dark:ring-sky-300/20">
          <Icon className="size-3.5" strokeWidth={1.85} />
        </span>
      </div>
      <div className="relative z-10 mt-auto space-y-2">
        <div className="mx-auto grid size-12 place-items-center rounded-[14px] bg-white text-slate-500 shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
          <Icon className="size-5" strokeWidth={1.75} />
        </div>
        <p className="text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
          {tile.typeLabel}
        </p>
      </div>
    </div>
  );
}
