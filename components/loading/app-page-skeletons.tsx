import type { ReactNode } from 'react';
import { BookOpen, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const courseGridClassName =
  'm-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,_18rem),1fr))] lg:grid-cols-[repeat(auto-fill,minmax(min(100%,_20rem),1fr))] lg:gap-5';

function LoadingBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-full bg-slate-200/80 dark:bg-white/10', className)}
    />
  );
}

function LoadingPanel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-[24px] border border-white/80 bg-white/[0.82] shadow-[0_20px_60px_rgba(15,23,42,0.07)] ring-1 ring-slate-900/[0.025] dark:border-white/10 dark:bg-white/[0.06]',
        className,
      )}
    >
      {children}
    </div>
  );
}

function LoadingStatus({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'mb-4 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-700 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-200',
        className,
      )}
    >
      <Loader2 className="size-3.5 animate-spin" />
      {children}
    </div>
  );
}

function CourseCardLoading() {
  return (
    <LoadingPanel className="flex min-h-[18rem] flex-col overflow-hidden rounded-[22px] p-0 sm:min-h-[20rem] sm:rounded-[26px]">
      <div className="h-24 bg-gradient-to-br from-blue-50 via-white to-violet-50 sm:h-28 dark:from-blue-500/10 dark:via-white/[0.035] dark:to-violet-500/10" />
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            <LoadingBlock className="h-4 w-24" />
            <LoadingBlock className="h-6 w-4/5 rounded-lg" />
            <LoadingBlock className="h-3 w-36" />
          </div>
          <LoadingBlock className="size-9 shrink-0 rounded-xl" />
        </div>
        <div className="space-y-2">
          <LoadingBlock className="h-3 w-full" />
          <LoadingBlock className="h-3 w-11/12" />
          <LoadingBlock className="h-3 w-2/3" />
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          <LoadingBlock className="h-6 w-16" />
          <LoadingBlock className="h-6 w-20" />
          <LoadingBlock className="h-6 w-14" />
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <LoadingBlock className="h-10 rounded-xl" />
          <LoadingBlock className="h-10 rounded-xl" />
        </div>
      </div>
    </LoadingPanel>
  );
}

export function MyCoursesCourseGridLoading() {
  return (
    <section aria-busy="true" aria-label="正在加载课程列表">
      <LoadingStatus>正在加载课程…</LoadingStatus>
      <ul className={courseGridClassName}>
        {Array.from({ length: 3 }).map((_, idx) => (
          <li key={idx} className="min-w-0" aria-hidden="true">
            <CourseCardLoading />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MyCoursesLoadingSkeleton() {
  return (
    <div className="relative min-h-full w-full overflow-hidden apple-mesh-bg">
      <main className="relative z-10 mx-auto w-full max-w-6xl px-3 pb-8 pt-4 sm:px-4 sm:pb-10 sm:pt-6 md:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        <LoadingPanel className="mb-5 rounded-2xl p-5 sm:mb-6 sm:rounded-[24px] sm:p-6 lg:mb-8 lg:rounded-[28px] lg:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-4">
              <LoadingBlock className="h-10 w-44 rounded-xl" />
              <div className="space-y-2">
                <LoadingBlock className="h-3.5 w-full max-w-2xl" />
                <LoadingBlock className="h-3.5 w-4/5 max-w-xl" />
              </div>
            </div>
            <LoadingBlock className="h-11 w-28 shrink-0 rounded-xl" />
          </div>
        </LoadingPanel>
        <MyCoursesCourseGridLoading />
      </main>
    </div>
  );
}

export function ClassroomLoadingSkeleton({ subtitle = '正在加载笔记本…' }: { subtitle?: string }) {
  return (
    <div
      className="grid h-full min-h-0 flex-1 place-items-center bg-slate-50 px-5 dark:bg-slate-950"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="w-full max-w-sm rounded-[24px] border border-slate-200/80 bg-white px-7 py-8 text-center shadow-[0_18px_55px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-white/[0.05]">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-200">
          <BookOpen className="size-6" strokeWidth={1.7} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-lg font-semibold text-slate-950 dark:text-white">
          正在打开笔记本
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">{subtitle}</p>
        <Loader2 className="mx-auto mt-5 size-5 animate-spin text-sky-600" aria-hidden="true" />
      </div>
    </div>
  );
}
