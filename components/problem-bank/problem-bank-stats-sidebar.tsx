import { AlertCircle, BookOpen, CheckCircle2, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { NotebookProblemClientRecord } from '@/lib/utils/notebook-problem-api';

export function classPassRatePresentation(
  problem: NotebookProblemClientRecord,
  locale: 'zh-CN' | 'en-US',
) {
  const stats = problem.classStats;
  if (!stats || stats.studentCount === 0) {
    return {
      value: '—',
      detail: locale === 'zh-CN' ? '暂无班级学生数据' : 'No class data yet',
    };
  }
  const percent = Math.round((stats.passedStudentCount / stats.studentCount) * 100);
  return {
    value: `${percent}%`,
    detail:
      locale === 'zh-CN'
        ? `全班 ${stats.passedStudentCount}/${stats.studentCount} 人已通过，${stats.attemptedStudentCount} 人作答过`
        : `${stats.passedStudentCount}/${stats.studentCount} students passed; ${stats.attemptedStudentCount} attempted`,
  };
}

type ProblemBankStats = {
  total: number;
  attempted: number;
  mastered: number;
  review: number;
  wrong: number;
  unattempted: number;
  masteryPercent: number;
  chapterProgress: Array<{
    chapter: string;
    attemptedCount: number;
    totalCount: number;
    percent: number;
  }>;
};

function chapterProgressBarClass(percent: number): string {
  if (percent >= 80) return 'bg-emerald-500';
  if (percent >= 50) return 'bg-sky-500';
  if (percent > 0) return 'bg-amber-500';
  return 'bg-slate-300 dark:bg-slate-600';
}

export function ProblemBankStatsSidebar({
  stats,
  loading,
  canEditProblems,
  locale,
}: {
  stats: ProblemBankStats;
  loading: boolean;
  canEditProblems: boolean;
  locale: 'zh-CN' | 'en-US';
}) {
  if (loading) {
    return (
      <aside
        className="absolute inset-y-0 right-0 hidden min-h-0 w-[304px] xl:flex"
        aria-label={locale === 'zh-CN' ? '题库学习统计' : 'Problem bank learning stats'}
      >
        <div
          className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-[0_16px_40px_rgba(15,23,42,0.05)] dark:border-slate-800 dark:bg-slate-950/60"
          aria-busy="true"
        >
          <div className="h-36 animate-pulse rounded-2xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-900" />
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-16 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none dark:bg-slate-900"
              />
            ))}
          </div>
          <div className="mt-5 h-4 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none dark:bg-slate-900" />
          <div className="mt-3 space-y-3">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-9 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none dark:bg-slate-900"
              />
            ))}
          </div>
        </div>
      </aside>
    );
  }

  if (stats.total === 0) {
    return (
      <aside
        className="absolute inset-y-0 right-0 hidden min-h-0 w-[304px] xl:flex"
        aria-label={locale === 'zh-CN' ? '题库学习统计' : 'Problem bank learning stats'}
      >
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 p-5 shadow-[0_16px_40px_rgba(15,23,42,0.05)] dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <span className="grid size-8 place-items-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300">
              <BookOpen className="size-4" />
            </span>
            {locale === 'zh-CN' ? '学习进度' : 'Learning progress'}
          </div>
          <div className="flex min-h-[24rem] flex-1 flex-col items-center justify-center text-center">
            <span className="relative grid size-20 place-items-center rounded-[24px] bg-[linear-gradient(145deg,#f0f9ff,#eef2ff)] text-sky-600 shadow-[0_18px_45px_rgba(14,165,233,0.14)] ring-1 ring-sky-100 dark:bg-[linear-gradient(145deg,rgba(14,165,233,0.14),rgba(99,102,241,0.12))] dark:text-sky-300 dark:ring-sky-500/20">
              <BookOpen className="size-8" strokeWidth={1.7} />
            </span>
            <p className="mt-6 text-base font-semibold text-slate-900 dark:text-slate-100">
              {locale === 'zh-CN' ? '暂无题目可统计' : 'No problems to summarize'}
            </p>
            <p className="mt-2 max-w-[14rem] text-xs leading-5 text-slate-500 dark:text-slate-400">
              {locale === 'zh-CN'
                ? canEditProblems
                  ? '导入第一批题目后，这里会自动生成完成率、练习状态和章节进度。'
                  : '老师发布题目后，这里会自动展示你的练习进度。'
                : canEditProblems
                  ? 'Import the first problems to generate completion, practice, and chapter insights.'
                  : 'Your learning progress will appear after the teacher publishes problems.'}
            </p>
          </div>
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-3 text-center text-[11px] text-slate-400 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-500">
            {locale === 'zh-CN' ? '有题目后才计算完成率' : 'Completion starts when problems exist'}
          </div>
        </div>
      </aside>
    );
  }

  const overviewItems = [
    {
      label: locale === 'zh-CN' ? '已做完' : 'Completed',
      count: stats.mastered,
      Icon: CheckCircle2,
      className:
        'border-emerald-100 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200',
    },
    {
      label: locale === 'zh-CN' ? '已尝试' : 'Attempted',
      count: stats.attempted,
      Icon: Play,
      className:
        'border-sky-100 bg-sky-50/70 text-sky-700 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-200',
    },
    {
      label: locale === 'zh-CN' ? '错题' : 'Incorrect',
      count: stats.wrong,
      Icon: AlertCircle,
      className:
        'border-rose-100 bg-rose-50/70 text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200',
    },
    {
      label: locale === 'zh-CN' ? '未完成' : 'Not completed',
      count: stats.unattempted,
      Icon: BookOpen,
      className:
        'border-slate-200 bg-slate-50/80 text-slate-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300',
    },
  ];

  return (
    <aside
      className="absolute inset-y-0 right-0 hidden min-h-0 w-[304px] xl:flex"
      aria-label={locale === 'zh-CN' ? '题库学习统计' : 'Problem bank learning stats'}
    >
      <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-[0_16px_40px_rgba(15,23,42,0.05)] dark:border-slate-800 dark:bg-slate-950/60">
        <div className="relative overflow-hidden bg-[linear-gradient(145deg,#082f49_0%,#0f4c81_52%,#4338ca_120%)] px-4 pb-4 pt-3.5 text-white dark:bg-[linear-gradient(145deg,#020617_0%,#0c4a6e_58%,#312e81_120%)]">
          <div className="pointer-events-none absolute -right-12 -top-14 size-36 rounded-full bg-cyan-300/20 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-10 size-32 rounded-full bg-indigo-300/20 blur-2xl" />
          <div className="relative flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-100/80">
                {locale === 'zh-CN' ? '学习进度' : 'Learning progress'}
              </p>
              <p className="mt-1 text-sm font-semibold">
                {locale === 'zh-CN' ? '题库总完成度' : 'Overall completion'}
              </p>
            </div>
            <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-medium text-sky-50 backdrop-blur-sm">
              {stats.mastered}/{stats.total}
            </span>
          </div>
          <div className="relative mt-3 flex items-center gap-3">
            <div
              className="grid size-[86px] shrink-0 place-items-center rounded-full p-[7px] shadow-[0_14px_34px_rgba(2,6,23,0.25)]"
              style={{
                background: `conic-gradient(#6ee7b7 0deg ${stats.masteryPercent * 3.6}deg, rgba(255,255,255,0.14) ${stats.masteryPercent * 3.6}deg 360deg)`,
              }}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={stats.masteryPercent}
              aria-label={locale === 'zh-CN' ? '题库完成率' : 'Problem bank completion'}
            >
              <div className="grid size-full place-items-center rounded-full bg-slate-950/90 text-center ring-1 ring-white/10">
                <div>
                  <span className="text-[25px] font-bold leading-none tracking-[-0.05em]">
                    {stats.masteryPercent}
                  </span>
                  <span className="ml-0.5 text-sm font-semibold text-emerald-200">%</span>
                  <p className="mt-0.5 text-[9px] font-medium text-slate-300">
                    {locale === 'zh-CN' ? '已正确完成' : 'solved'}
                  </p>
                </div>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold tracking-[-0.03em]">
                {stats.masteryPercent >= 80
                  ? locale === 'zh-CN'
                    ? '状态很好'
                    : 'Great progress'
                  : stats.masteryPercent >= 40
                    ? locale === 'zh-CN'
                      ? '稳步推进'
                      : 'Building momentum'
                    : locale === 'zh-CN'
                      ? '继续积累'
                      : 'Keep going'}
              </p>
              <p className="mt-1 text-[11px] leading-5 text-sky-100/75">
                {locale === 'zh-CN'
                  ? `还有 ${stats.total - stats.mastered} 道题等待掌握`
                  : `${stats.total - stats.mastered} problems left to master`}
              </p>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-4 gap-1.5 p-3">
          {overviewItems.map(({ label, count, Icon, className }) => (
            <div
              key={label}
              className={cn('min-w-0 rounded-xl border px-1 py-2 text-center', className)}
            >
              <dt className="flex items-center justify-center gap-1 whitespace-nowrap text-[10px] font-medium opacity-80">
                <Icon className="size-3 shrink-0" />
                <span>{label}</span>
              </dt>
              <dd className="mt-1.5 text-xl font-bold leading-none tracking-[-0.04em]">{count}</dd>
            </div>
          ))}
        </dl>

        <div className="mx-3 border-t border-slate-100 dark:border-slate-800" />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-3 pt-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <BookOpen className="size-3.5 text-sky-600 dark:text-sky-300" />
                {locale === 'zh-CN' ? '章节完成度' : 'Progress by chapter'}
              </p>
              <p className="mt-1 text-[10px] leading-4 text-slate-400 dark:text-slate-500">
                {locale === 'zh-CN'
                  ? '按章节展示题目的已尝试比例'
                  : 'Attempt rate for each chapter'}
              </p>
            </div>
            <span className="shrink-0 text-[10px] font-medium text-slate-400">
              {locale === 'zh-CN'
                ? `前 ${stats.chapterProgress.length} 个`
                : `Top ${stats.chapterProgress.length}`}
            </span>
          </div>

          <div className="mt-3 min-h-0 flex-1 overflow-hidden">
            {stats.chapterProgress.length > 0 ? (
              <div className="space-y-3">
                {stats.chapterProgress.map((item) => (
                  <div key={item.chapter}>
                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <span
                        className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200"
                        title={item.chapter}
                      >
                        {item.chapter}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {item.percent}%
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={item.percent}
                      aria-label={`${item.chapter} ${item.percent}%`}
                    >
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none',
                          chapterProgressBarClass(item.percent),
                        )}
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid min-h-32 place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs leading-5 text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                {locale === 'zh-CN'
                  ? '题目归入章节后，会在这里显示章节进度。'
                  : 'Chapter progress will appear after problems are filed.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
