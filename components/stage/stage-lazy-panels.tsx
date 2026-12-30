'use client';

import dynamic from 'next/dynamic';

function StagePanelLoading() {
  return (
    <div className="flex h-full min-h-0 items-center justify-center bg-white/70 text-xs font-medium text-slate-500 dark:bg-slate-950/60 dark:text-slate-300">
      正在准备面板…
    </div>
  );
}

export const SlideElementInspector = dynamic(
  () =>
    import('@/components/stage/slide-element-inspector').then((mod) => mod.SlideElementInspector),
  { ssr: false, loading: StagePanelLoading },
);
