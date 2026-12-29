'use client';

import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { backendJson } from '@/lib/utils/backend-api';

/**
 * 加入的机构课程分两层：发布者的公有层、自己的私有层。
 * 网页题库显示内容归属和更新提示。
 */

export type CourseContentTarget = { targetType: 'notebook' | 'problem'; targetId: string };

type HiddenItem = CourseContentTarget & { title: string; hiddenAt: number };

type LearnerLayers = {
  role: 'enrolled';
  hidden: HiddenItem[];
  newNotebookIds: string[];
  privateNotebookIds: string[];
  update: { text: string } | null;
};

type OwnerLayers = {
  role: 'owner';
  contentVersion: number;
  lastReleasedAt: number | null;
  canRelease: boolean;
};

type CourseLayers = LearnerLayers | OwnerLayers;

const layersPath = (courseId: string) => `/api/courses/${encodeURIComponent(courseId)}/layers`;

export function useCourseLayers(courseId: string, enabled: boolean) {
  const [layers, setLayers] = useState<CourseLayers | null>(null);
  const refresh = useCallback(async () => {
    if (!enabled || !courseId) return null;
    const next = await backendJson<CourseLayers>(layersPath(courseId)).catch(() => null);
    setLayers(next);
    return next;
  }, [courseId, enabled]);
  useEffect(() => {
    if (!enabled || !courseId) return;
    let cancelled = false;
    void backendJson<CourseLayers>(layersPath(courseId))
      .then((next) => {
        if (!cancelled) setLayers(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [courseId, enabled]);

  const act = useCallback(
    async (action: 'remove' | 'restore' | 'copy', target: CourseContentTarget) => {
      const result = await backendJson<{ result?: 'hidden' | 'deleted'; id?: string }>(
        layersPath(courseId),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...target }),
        },
      );
      await refresh();
      return result;
    },
    [courseId, refresh],
  );
  return { layers, refresh, act };
}

/** 一颗小玻璃珠（网页没有弹珠图，用渐变画）。 */
function GlassDot({ tone, className }: { tone: 'blue' | 'amber'; className?: string }) {
  const tones = {
    blue: 'from-sky-200 via-sky-400 to-blue-600',
    amber: 'from-amber-100 via-amber-400 to-orange-600',
  } as const;
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-block size-3 shrink-0 rounded-full bg-gradient-to-br shadow-[0_1px_2px_rgb(15_23_42/0.25)]',
        tones[tone],
        className,
      )}
    >
      <span className="absolute left-[22%] top-[16%] h-[30%] w-[38%] rounded-full bg-white/80" />
    </span>
  );
}

export function LayerBadges({
  isNew,
  contentUpdated,
  mine,
}: {
  isNew?: boolean;
  contentUpdated?: boolean;
  mine?: boolean;
}) {
  if (!isNew && !contentUpdated && !mine) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {isNew ? (
        <span className="inline-flex h-[18px] items-center gap-1 rounded-full bg-sky-100 pl-0.5 pr-1.5 text-[11px] font-bold text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
          <GlassDot tone="blue" />新
        </span>
      ) : null}
      {contentUpdated ? (
        <span className="inline-flex h-[18px] items-center rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
          题目已更新
        </span>
      ) : null}
      {mine ? (
        <span className="inline-flex h-[18px] items-center rounded-full bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          我的
        </span>
      ) : null}
    </span>
  );
}

/** 打开加入的课时：机构发了新版就亮一下摘要，看过即熄灭（下次打开不再出现）。 */
export function CourseUpdatePill({ courseId, text }: { courseId: string; text: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    void backendJson(layersPath(courseId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'seen' }),
    }).catch(() => undefined);
  }, [courseId]);
  if (!open) return null;
  return (
    <span
      role="status"
      className="inline-flex h-8 items-center gap-2 rounded-full border border-amber-200/80 bg-gradient-to-r from-amber-50 to-white pl-2 pr-1 text-xs text-slate-700 shadow-sm dark:border-amber-500/20 dark:from-amber-500/10 dark:to-transparent dark:text-slate-200"
    >
      <GlassDot tone="amber" className="size-4" />
      <b className="font-semibold text-amber-800 dark:text-amber-300">有更新</b>
      <span className="max-w-[18rem] truncate">{text}</span>
      <button
        type="button"
        aria-label="知道了"
        className="grid size-6 place-items-center rounded-full text-slate-400 hover:bg-slate-900/5"
        onClick={() => setOpen(false)}
      >
        <X className="size-3.5" />
      </button>
    </span>
  );
}

export type { CourseLayers, HiddenItem, LearnerLayers, OwnerLayers };
