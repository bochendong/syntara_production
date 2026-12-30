import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Loader2,
  Pause,
  Play,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MiniLectureWaitProgress } from '@/components/generation/mini-lecture-wait-progress';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
  SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS,
} from '@/components/ui/syntara-dialog-style';
import {
  buildMiniLecturePrompt,
  MINI_LECTURE_CANVAS_HEIGHT,
  MINI_LECTURE_CANVAS_WIDTH,
  type MiniLectureDeck,
  type MiniLecturePrompt,
  type MiniLectureRegion,
} from '@/features/learn-core/client-mini-lecture';
import type { MiniLectureJob } from '@/features/learn-core/client-mini-lecture-jobs';
import { cn } from '@/lib/utils';
import { miniLectureDeckAssetsAreHydrated } from '@/lib/utils/mini-lecture-storage';
import {
  LEARN_CONFIRMATION_PRIMARY_CLASS,
  LearnConfirmationCard,
} from '../learn-confirmation-card';
import type { LearnMessage } from './chat-types';
import { isProblemSelectionPlan } from './practice-plans';

export function miniLecturePromptForMessage(args: {
  messages: LearnMessage[];
  messageIndex: number;
  course: { name: string } | null;
}): MiniLecturePrompt | undefined {
  const message = args.messages[args.messageIndex];
  if (!message || message.role !== 'assistant' || message.transient) return undefined;
  if (message.lectureDeck) {
    return message?.lecturePrompt;
  }
  if (message.lecturePrompt) return message.lecturePrompt;
  if (!args.course || !message.text.trim()) return undefined;

  const questions = args.messages
    .slice(0, args.messageIndex)
    .reverse()
    .filter((candidate) => candidate.role === 'user' && candidate.text.trim());
  const question = questions[0];
  if (!question) return undefined;
  if (message.progressProposal || (message.plan && isProblemSelectionPlan(message.plan)))
    return undefined;

  const inferred = buildMiniLecturePrompt({
    question: question.text,
    answer: message.text,
    course: args.course,
    previousQuestion: questions.slice(1).find((candidate) => candidate.text.trim().length > 6)
      ?.text,
  });
  return inferred
    ? {
        ...inferred,
        id: `mini-lecture-prompt-${message.id}`,
        createdAt: message.createdAt,
      }
    : undefined;
}

function miniLectureRegionStyle(region: MiniLectureRegion) {
  const [x0, y0, x1, y1] = region.bbox;
  return {
    left: `${(x0 / MINI_LECTURE_CANVAS_WIDTH) * 100}%`,
    top: `${(y0 / MINI_LECTURE_CANVAS_HEIGHT) * 100}%`,
    width: `${((x1 - x0) / MINI_LECTURE_CANVAS_WIDTH) * 100}%`,
    height: `${((y1 - y0) / MINI_LECTURE_CANVAS_HEIGHT) * 100}%`,
  };
}

export function MiniLectureInviteCard({
  prompt,
  deck,
  generating,
  job,
  disabled = false,
  onGenerate,
  onOpen,
}: {
  prompt?: MiniLecturePrompt;
  deck?: MiniLectureDeck;
  generating: boolean;
  job?: MiniLectureJob;
  disabled?: boolean;
  onGenerate: () => void;
  onOpen: (deck: MiniLectureDeck) => void;
}) {
  if (!prompt && !deck) return null;
  const ready = Boolean(deck && miniLectureDeckAssetsAreHydrated(deck));
  return (
    <LearnConfirmationCard
      className="mt-3"
      busy={generating}
      title={
        generating
          ? '正在生成课堂讲解'
          : ready
            ? deck?.title || '课堂讲解已生成'
            : '要把这个知识点变成课堂讲解吗？'
      }
      description={
        ready
          ? '图片、语音与动态聚焦均已准备好，可随时回看。'
          : '将刚才的讲解整理成 1–2 页图文课堂，配合语音与重点聚焦。预计 3–8 分钟，复杂内容可能更久。'
      }
      icon={
        generating ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <BookOpenCheck className="size-4" />
        )
      }
      badge={generating ? '生成中' : ready ? '已就绪' : '1–2 页'}
      actions={
        <Button
          type="button"
          size="sm"
          className={LEARN_CONFIRMATION_PRIMARY_CLASS}
          onClick={ready && deck ? () => onOpen(deck) : onGenerate}
          disabled={disabled || generating}
        >
          {generating ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Play className="size-3.5" />
          )}
          {generating ? '生成中…' : ready ? '查看讲解' : '生成课堂讲解'}
        </Button>
      }
    >
      {generating ? <MiniLectureWaitProgress key={`${job?.id}-${job?.status}`} job={job} /> : null}
    </LearnConfirmationCard>
  );
}

export function MiniLectureClassroomDialog({
  deck,
  open,
  onOpenChange,
}: {
  deck: MiniLectureDeck | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pageIndex, setPageIndex] = useState(0);
  const [actionIndex, setActionIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);
  const [speechText, setSpeechText] = useState('');
  const timeoutRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playbackRef = useRef(0);

  const page = deck?.pages[Math.max(0, Math.min(pageIndex, (deck?.pages.length || 1) - 1))] || null;
  const activeRegion = page?.regions.find((region) => region.id === activeRegionId) || null;
  const canPrev = pageIndex > 0;
  const canNext = Boolean(deck && pageIndex < deck.pages.length - 1);

  const stopPlayback = useCallback(() => {
    playbackRef.current += 1;
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlaying(false);
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (!open) {
        stopPlayback();
        return;
      }
      setPageIndex(0);
      setActionIndex(0);
      setActiveRegionId(null);
      setSpeechText('');
    }, 0);
    return () => window.clearTimeout(handle);
  }, [deck?.id, open, stopPlayback]);

  useEffect(() => {
    if (!playing || !page || !deck) return;
    const action = page.actions[actionIndex];
    const requestId = playbackRef.current;
    if (!action) {
      timeoutRef.current = window.setTimeout(() => {
        if (playbackRef.current !== requestId) return;
        if (pageIndex < deck.pages.length - 1) {
          setPageIndex((current) => current + 1);
          setActionIndex(0);
          setActiveRegionId(null);
          return;
        }
        setPlaying(false);
      }, 0);
      return;
    }

    if (action.type === 'spotlight') {
      timeoutRef.current = window.setTimeout(() => {
        if (playbackRef.current !== requestId) return;
        setActiveRegionId(action.elementId);
        timeoutRef.current = window.setTimeout(() => {
          if (playbackRef.current !== requestId) return;
          setActionIndex((current) => current + 1);
        }, 520);
      }, 0);
      return () => {
        if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      };
    }

    timeoutRef.current = window.setTimeout(() => {
      if (playbackRef.current !== requestId) return;
      if (action.elementId) setActiveRegionId(action.elementId);
      setSpeechText(action.text);
      if (!action.audioDataUrl) {
        timeoutRef.current = window.setTimeout(
          () => setActionIndex((current) => current + 1),
          Math.max(1400, Math.min(5200, action.text.length * 90)),
        );
        return;
      }
      const audio = new Audio(action.audioDataUrl);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      audio.onended = () => {
        if (playbackRef.current !== requestId) return;
        audioRef.current = null;
        setActionIndex((current) => current + 1);
      };
      audio.onerror = () => {
        if (playbackRef.current !== requestId) return;
        audioRef.current = null;
        setActionIndex((current) => current + 1);
      };
      void audio.play().catch(() => {
        if (playbackRef.current !== requestId) return;
        audioRef.current = null;
        setActionIndex((current) => current + 1);
      });
    }, 0);
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [actionIndex, deck, page, pageIndex, playbackRate, playing]);

  useEffect(() => () => stopPlayback(), [stopPlayback]);

  const jumpToPage = useCallback(
    (nextIndex: number) => {
      stopPlayback();
      setPageIndex(nextIndex);
      setActionIndex(0);
      setActiveRegionId(null);
      setSpeechText('');
    },
    [stopPlayback],
  );

  if (!deck || !page) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) stopPlayback();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName={SYNTARA_WORKSPACE_DIALOG_OVERLAY_CLASS}
        className={cn(
          SYNTARA_WORKSPACE_DIALOG_CONTENT_CLASS,
          'h-[min(820px,94dvh)] max-w-[1080px] border-slate-200 text-slate-900 min-[781px]:h-[min(720px,88dvh)]',
        )}
      >
        <DialogHeader className="flex min-h-[70px] shrink-0 flex-row items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-3 text-left min-[781px]:min-h-[78px] min-[781px]:gap-[18px] min-[781px]:px-[18px] min-[781px]:py-[15px]">
          <div className="min-w-0">
            <DialogTitle className="max-w-[56vw] truncate text-sm font-semibold text-slate-900 min-[781px]:max-w-none min-[781px]:text-base">
              {deck.title}
            </DialogTitle>
            <p className="mt-1 text-[9px] text-slate-500">
              第 {pageIndex + 1}/{deck.pages.length} 页 · {page.regions.length} 个讲解片段
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <label className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-0 pl-[5px] pr-[5px] text-[9px] font-semibold text-slate-500 min-[521px]:pl-2.5">
              <span className="hidden min-[521px]:inline">倍速</span>
              <select
                aria-label="讲解播放速度"
                value={playbackRate}
                onChange={(event) => {
                  const nextRate = Number(event.target.value);
                  setPlaybackRate(nextRate);
                  if (audioRef.current) audioRef.current.playbackRate = nextRate;
                }}
                className="h-6 rounded-full border-0 bg-white py-0 pl-[7px] pr-5 text-[9px] font-semibold text-slate-900 outline-none"
              >
                {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}×
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              size="sm"
              className="size-8 gap-[7px] rounded-full border border-slate-900 bg-slate-900 p-0 font-semibold text-white hover:bg-slate-700 min-[521px]:w-auto min-[521px]:px-[13px]"
              onClick={() => {
                if (playing) {
                  stopPlayback();
                  return;
                }
                playbackRef.current += 1;
                setActionIndex(0);
                setPlaying(true);
              }}
            >
              {playing ? (
                <Pause className="size-3.5" fill="currentColor" />
              ) : (
                <Play className="size-3.5" fill="currentColor" />
              )}
              <span className="hidden text-[10px] min-[521px]:inline">
                {playing ? '暂停讲解' : '播放讲解'}
              </span>
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8 rounded-full border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100"
              aria-label="关闭课堂讲解"
              onClick={() => {
                stopPlayback();
                onOpenChange(false);
              }}
            >
              <X className="size-[17px]" />
            </Button>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(240px,1fr)_minmax(160px,36%)] min-[521px]:grid-rows-[minmax(280px,1fr)_minmax(180px,34%)] min-[781px]:grid-cols-[minmax(0,1fr)_250px] min-[781px]:grid-rows-none">
          <div className="flex min-h-0 min-w-0 flex-col justify-center bg-slate-50 p-3 min-[781px]:p-5">
            <div className="relative mx-auto aspect-video w-full max-h-[calc(88dvh-170px)] overflow-hidden rounded-[19px] border border-slate-200 bg-white shadow-[0_18px_40px_rgba(15,23,42,0.10)]">
              <img
                src={page.imageDataUrl}
                alt={page.title}
                className="absolute inset-0 size-full object-contain"
              />
              {activeRegion ? (
                <div
                  className="pointer-events-none absolute rounded-[17px] border-2 transition-all duration-700 ease-out"
                  style={{
                    ...miniLectureRegionStyle(activeRegion),
                    borderColor: activeRegion.markerColorHex,
                    boxShadow: `0 0 0 9999px rgba(15,23,42,0.68), 0 0 24px ${activeRegion.markerColorHex}`,
                  }}
                />
              ) : null}
            </div>
            <div className="mt-3.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-auto w-max gap-1 rounded-full border-slate-200 bg-white px-[9px] py-[5px] text-[9px] text-slate-700 disabled:opacity-35"
                onClick={() => jumpToPage(pageIndex - 1)}
                disabled={!canPrev}
              >
                <ChevronLeft className="size-[15px]" />
                上一页
              </Button>
              <span className="flex gap-[5px]">
                {deck.pages.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    className={cn(
                      'h-1 w-[18px] rounded-full bg-slate-300',
                      index === pageIndex && 'bg-slate-900',
                    )}
                    aria-label={`第 ${index + 1} 页`}
                    onClick={() => jumpToPage(index)}
                  />
                ))}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-auto w-max justify-self-end gap-1 rounded-full border-slate-200 bg-white px-[9px] py-[5px] text-[9px] text-slate-700 disabled:opacity-35"
                onClick={() => jumpToPage(pageIndex + 1)}
                disabled={!canNext}
              >
                下一页
                <ChevronRight className="size-[15px]" />
              </Button>
            </div>
            <p className="mt-[9px] text-center text-[8px] leading-[1.4] text-slate-400">
              语音由 OpenAI 人工智能生成，不是真人录音。
            </p>
          </div>

          <aside className="flex min-h-0 flex-col border-t border-slate-200 bg-white min-[781px]:border-l min-[781px]:border-t-0">
            <div className="flex items-center justify-between gap-2.5 border-b border-slate-200 px-3 py-2.5 text-[10px] font-semibold text-slate-900 min-[781px]:p-4">
              <span className="inline-flex items-center gap-[7px]">
                <Volume2 className="size-[15px]" />
                讲解节奏
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-[5px] text-[8px] text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                onClick={() => {
                  stopPlayback();
                  setActiveRegionId(null);
                  setSpeechText('');
                }}
              >
                <Eraser className="size-[13px]" />
                清除聚焦
              </button>
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto p-3 min-[781px]:flex min-[781px]:flex-col">
              {page.regions.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  className={cn(
                    'relative grid grid-cols-[5px_minmax(0,1fr)] gap-x-[9px] gap-y-[5px] rounded-[13px] border border-slate-200 bg-slate-50 p-2.5 text-left text-slate-900',
                    activeRegionId === region.id
                      ? 'border-slate-400 bg-blue-50'
                      : 'hover:bg-slate-100',
                  )}
                  onClick={() => {
                    stopPlayback();
                    setActiveRegionId(region.id);
                    setSpeechText(region.script);
                  }}
                >
                  <span
                    className="row-span-2 h-full w-[5px] rounded-full"
                    style={{ background: region.markerColorHex || '#94a3b8' }}
                  />
                  <strong className="text-[10px]">{region.label}</strong>
                  <small className="line-clamp-2 text-[9px] leading-[1.55] text-slate-500">
                    {region.script}
                  </small>
                </button>
              ))}
            </div>

            <div className="hidden border-t border-slate-200 bg-slate-50 px-[15px] pb-4 pt-[13px] min-[781px]:block">
              <span className="text-[8px] font-bold tracking-[0.1em] text-blue-600">
                {playing ? '正在播放 OpenAI 语音' : speechText ? '当前讲解' : '准备就绪'}
              </span>
              <p className="mt-1.5 text-[9px] leading-[1.6] text-slate-700">
                {speechText || '点击“播放讲解”，遮罩会跟随讲解内容移动。'}
              </p>
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
