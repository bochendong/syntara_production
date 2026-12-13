'use client';

import { useState, useRef, useCallback, useEffect, useMemo, type CSSProperties } from 'react';
import {
  PanelLeftOpen,
  PieChart,
  Cpu,
  MousePointer2,
  BookOpen,
  AlertCircle,
  RefreshCw,
  Trash2,
  SendHorizonal,
  Loader2,
  Pause,
  Play,
  Mic,
  MicOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  TalkingAvatarOverlay,
  type TalkingAvatarOverlayState,
  type TalkingAvatarPointerInteractionState,
} from '@/components/canvas/talking-avatar-overlay';
import type { LectureNoteEntry, LectureNoteItem, LectureNoteVisualCue } from '@/lib/types/chat';
import { useStageStore } from '@/lib/store';
import { useCanvasStore } from '@/lib/store/canvas';
import { useI18n } from '@/lib/hooks/use-i18n';
import type { SceneType } from '@/lib/types/stage';
import { PENDING_SCENE_ID } from '@/lib/store/stage';
import type { SceneSidebarAskBubble } from '@/lib/utils/scene-sidebar-ask-thread';
import { buildLectureNotesFromScenes } from '@/lib/utils/build-lecture-notes-from-scenes';
import { LectureNotesView } from '@/components/chat/lecture-notes-view';
import { PublicReplyProgress } from '@/components/chat/public-reply-progress';
import { useAudioRecorder } from '@/lib/hooks/use-audio-recorder';
import { useSettingsStore } from '@/lib/store/settings';
import { toast } from '@/lib/notifications/client-toast';
import { renderPlainTitleWithOptionalLatex } from '@/lib/render-html-with-latex';
import { FloatingLinesStageBackground } from '@/components/gamification/floating-lines-stage-background';
import { LightRaysStageBackground } from '@/components/gamification/light-rays-stage-background';
import { PixelSnowStageBackground } from '@/components/gamification/pixel-snow-stage-background';
import { SoftAuroraStageBackground } from '@/components/gamification/soft-aurora-stage-background';
import { LightPillarStageBackground } from '@/components/gamification/light-pillar-stage-background';
import { PrismStageBackground } from '@/components/gamification/prism-stage-background';
import { PlasmaWaveStageBackground } from '@/components/gamification/plasma-wave-stage-background';
import { ColorBendsStageBackground } from '@/components/gamification/color-bends-stage-background';
import { ParticlesStageBackground } from '@/components/gamification/particles-stage-background';
import { EvilEyeStageBackground } from '@/components/gamification/evil-eye-stage-background';

interface SceneSidebarProps {
  readonly collapsed: boolean;
  readonly onCollapseChange: (collapsed: boolean) => void;
  readonly variant?: 'panel' | 'rail';
  readonly onSceneSelect?: (sceneId: string) => void;
  readonly onRetryOutline?: (outlineId: string) => Promise<void>;
  readonly onAskActivate?: () => Promise<void> | void;
  readonly onAskSubmit?: (
    message: string,
    options?: { inputMode?: 'text' | 'voice' },
  ) => Promise<void> | void;
  /** 开启虚拟讲师且处于播放语境时传入，用于「虚拟讲师」标签页 */
  readonly live2dPresenter?: TalkingAvatarOverlayState;
  /** 与画布工具条一致；开始播放时自动切到虚拟讲师页，从播放切到暂停/空闲时回到导航；其余时候可手动切换 */
  readonly playbackEngineState?: 'idle' | 'playing' | 'paused';
  /** 与右侧 Chat 区当前 QA/讨论线程同步，布局对齐 AI 编辑侧栏对话区 */
  readonly askThread?: SceneSidebarAskBubble[];
  readonly askLiveSpeech?: string | null;
  readonly askThinking?: boolean;
  readonly askStreaming?: boolean;
  readonly askSpeakerName?: string | null;
  readonly askSpeakerAvatar?: string | null;
  readonly askSpeakerColor?: string | null;
  readonly askPaused?: boolean;
  readonly onAskPause?: () => void;
  readonly onAskResume?: () => void;
}

type SidebarMainTab = 'nav' | 'notes' | 'ask' | 'live2d';
type StageSkinVisual = {
  stageClass: string;
  glowClass: string;
};

const COMPANION_STAGE_SKIN_STORAGE_KEY = 'companion-stage-skin-status';
const DEFAULT_LIVE2D_STAGE_SKIN: StageSkinVisual = {
  stageClass:
    'bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.12),transparent_36%),linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02))]',
  glowClass: 'bg-[radial-gradient(circle,rgba(191,219,254,0.3),transparent_68%)]',
};
const LIVE2D_STAGE_SKIN_LOOKUP: Record<string, StageSkinVisual> = {
  'haru-clear': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(125,211,252,0.22),transparent_38%),linear-gradient(180deg,rgba(14,24,56,0.92),rgba(12,22,46,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(125,211,252,0.32),transparent_68%)]',
  },
  'haru-sunrise': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(251,191,36,0.24),transparent_36%),linear-gradient(180deg,rgba(39,34,73,0.94),rgba(14,22,48,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(251,191,36,0.3),transparent_68%)]',
  },
  'hiyori-moon': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(216,180,254,0.22),transparent_38%),linear-gradient(180deg,rgba(34,24,62,0.94),rgba(12,20,44,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(216,180,254,0.3),transparent_68%)]',
  },
  'hiyori-sakura': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(244,114,182,0.22),transparent_38%),linear-gradient(180deg,rgba(49,24,55,0.94),rgba(15,23,42,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(244,114,182,0.28),transparent_68%)]',
  },
  'mark-command': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(148,163,184,0.2),transparent_38%),linear-gradient(180deg,rgba(15,23,42,0.96),rgba(2,6,23,0.98))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(148,163,184,0.26),transparent_68%)]',
  },
  'mark-sprint': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.18),transparent_38%),linear-gradient(180deg,rgba(12,31,52,0.96),rgba(2,8,23,0.98))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(56,189,248,0.26),transparent_68%)]',
  },
  'mao-pop': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(251,113,133,0.22),transparent_38%),linear-gradient(180deg,rgba(60,24,62,0.94),rgba(24,18,48,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(251,113,133,0.28),transparent_68%)]',
  },
  'mao-spark': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(250,204,21,0.24),transparent_36%),linear-gradient(180deg,rgba(65,31,74,0.94),rgba(16,24,48,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(250,204,21,0.28),transparent_68%)]',
  },
  'rice-warm': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(253,186,116,0.22),transparent_38%),linear-gradient(180deg,rgba(55,34,48,0.94),rgba(18,22,42,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(253,186,116,0.28),transparent_68%)]',
  },
  'rice-dusk': {
    stageClass:
      'bg-[radial-gradient(circle_at_top,rgba(251,146,60,0.22),transparent_38%),linear-gradient(180deg,rgba(59,30,50,0.94),rgba(18,20,42,0.96))]',
    glowClass: 'bg-[radial-gradient(circle,rgba(251,146,60,0.28),transparent_68%)]',
  },
};

const DEFAULT_WIDTH = 300;
const MIN_WIDTH = 200;
const MAX_WIDTH = 440;

function lectureNoteItemKey(note: LectureNoteEntry, item: LectureNoteItem): string {
  return `${note.sceneId}:${item.id}`;
}

function applyLectureVisualCue(cue: LectureNoteVisualCue): void {
  const canvasStore = useCanvasStore.getState();

  if (cue.type === 'semantic_step') {
    canvasStore.setSemanticStep(cue.blockId, cue.stepIndex);
    canvasStore.setSpotlight(cue.blockId, { dimness: 0.62 });
    return;
  }

  canvasStore.setSpotlight(cue.elementId, { dimness: 0.62 });
  if (cue.type === 'laser') {
    canvasStore.setLaser(cue.elementId, { color: '#2563eb' });
  }
}

function applyLectureVisualCues(cues: readonly LectureNoteVisualCue[]): boolean {
  if (cues.length === 0) return false;
  cues.forEach(applyLectureVisualCue);
  return true;
}

export function SceneSidebar({
  collapsed,
  onCollapseChange,
  variant = 'panel',
  onSceneSelect,
  onRetryOutline,
  onAskActivate,
  onAskSubmit,
  live2dPresenter,
  playbackEngineState = 'idle',
  askThread = [],
  askLiveSpeech = null,
  askThinking = false,
  askStreaming = false,
  askSpeakerName = null,
  askSpeakerAvatar = null,
  askSpeakerColor = null,
  askPaused = false,
  onAskPause,
  onAskResume,
}: SceneSidebarProps) {
  const { t } = useI18n();
  const { scenes, currentSceneId, setCurrentSceneId, generatingOutlines, generationStatus } =
    useStageStore();

  const lectureNotes = useMemo(() => buildLectureNotesFromScenes(scenes), [scenes]);
  const deleteScene = useStageStore((s) => s.deleteScene);
  const failedOutlines = useStageStore.use.failedOutlines();

  const [retryingOutlineId, setRetryingOutlineId] = useState<string | null>(null);
  const [askValue, setAskValue] = useState('');
  const [askVoiceNotice, setAskVoiceNotice] = useState<string | null>(null);
  const askTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const askThreadScrollRef = useRef<HTMLDivElement | null>(null);
  const asrEnabled = useSettingsStore((state) => state.asrEnabled);
  const live2dPresenterModelId = useSettingsStore((state) => state.live2dPresenterModelId);
  const [stageSkinRecord, setStageSkinRecord] = useState<Record<string, string>>({});
  const [selectedLectureCueKey, setSelectedLectureCueKey] = useState<string | null>(null);
  const manualLectureCueSelectedRef = useRef(false);

  const clearLectureCueSelection = useCallback(() => {
    const canvasStore = useCanvasStore.getState();
    canvasStore.clearSpotlight();
    canvasStore.clearHighlight();
    canvasStore.clearLaser();
    canvasStore.clearSemanticStep();
    manualLectureCueSelectedRef.current = false;
    setSelectedLectureCueKey(null);
  }, []);

  const handleLectureNoteItemSelect = useCallback(
    (note: LectureNoteEntry, item: LectureNoteItem) => {
      const scene = scenes.find((candidate) => candidate.id === note.sceneId);
      if (!scene) return;

      const canvasStore = useCanvasStore.getState();
      canvasStore.clearSpotlight();
      canvasStore.clearHighlight();
      canvasStore.clearLaser();
      canvasStore.clearSemanticStep();

      if (item.kind === 'speech') {
        const applied = applyLectureVisualCues(item.visualCues);
        if (!applied) {
          manualLectureCueSelectedRef.current = false;
          setSelectedLectureCueKey(null);
          return;
        }
      } else if (item.visualCue) {
        applyLectureVisualCues([item.visualCue]);
      } else {
        manualLectureCueSelectedRef.current = false;
        setSelectedLectureCueKey(null);
        return;
      }

      manualLectureCueSelectedRef.current = true;
      setSelectedLectureCueKey(lectureNoteItemKey(note, item));
    },
    [scenes],
  );

  useEffect(() => {
    if (manualLectureCueSelectedRef.current) {
      clearLectureCueSelection();
      return;
    }
    setSelectedLectureCueKey(null);
  }, [clearLectureCueSelection, currentSceneId]);

  const handleRetryOutline = async (outlineId: string) => {
    if (!onRetryOutline) return;
    setRetryingOutlineId(outlineId);
    try {
      await onRetryOutline(outlineId);
    } finally {
      setRetryingOutlineId(null);
    }
  };

  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_WIDTH);
  const [sidebarTab, setSidebarTab] = useState<SidebarMainTab>('nav');
  const [live2dPointerInteraction, setLive2dPointerInteraction] =
    useState<TalkingAvatarPointerInteractionState>({
      active: false,
      normalizedX: 0,
      normalizedY: 0,
      engagementKey: 0,
    });
  const prevPlaybackEngineRef = useRef<'idle' | 'playing' | 'paused' | null>(null);
  const isDraggingRef = useRef(false);
  const live2dTriggerAtRef = useRef(0);
  const lastInteractionPointRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!live2dPresenter) {
      setSidebarTab((current) => (current === 'live2d' ? 'nav' : current));
      prevPlaybackEngineRef.current = playbackEngineState;
      return;
    }

    const prev = prevPlaybackEngineRef.current;
    const cur = playbackEngineState;

    if (prev === null) {
      setSidebarTab(cur === 'playing' ? 'live2d' : 'nav');
      prevPlaybackEngineRef.current = cur;
      return;
    }

    if (cur === 'playing' && prev !== 'playing') {
      setSidebarTab('live2d');
    } else if ((cur === 'paused' || cur === 'idle') && prev === 'playing') {
      setSidebarTab('nav');
    }

    prevPlaybackEngineRef.current = cur;
  }, [live2dPresenter, playbackEngineState]);

  const tabsValue: SidebarMainTab = live2dPresenter || sidebarTab !== 'live2d' ? sidebarTab : 'nav';

  useEffect(() => {
    if (!live2dPresenter || collapsed || tabsValue !== 'live2d') {
      setLive2dPointerInteraction((prev) =>
        prev.active || prev.normalizedX !== 0 || prev.normalizedY !== 0
          ? { ...prev, active: false, normalizedX: 0, normalizedY: 0 }
          : prev,
      );
    }
  }, [collapsed, live2dPresenter, tabsValue]);

  useEffect(() => {
    if (collapsed || tabsValue !== 'ask') return;
    askTextareaRef.current?.focus();
  }, [collapsed, tabsValue]);

  useEffect(() => {
    if (tabsValue !== 'ask') return;
    const el = askThreadScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [askThread, tabsValue]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const readStageSkins = () => {
      try {
        const raw = window.localStorage.getItem(COMPANION_STAGE_SKIN_STORAGE_KEY);
        setStageSkinRecord(raw ? (JSON.parse(raw) as Record<string, string>) : {});
      } catch {
        setStageSkinRecord({});
      }
    };

    readStageSkins();
    const onStorage = (event: StorageEvent) => {
      if (event.key === COMPANION_STAGE_SKIN_STORAGE_KEY) {
        readStageSkins();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (tabsValue !== 'live2d' || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(COMPANION_STAGE_SKIN_STORAGE_KEY);
      setStageSkinRecord(raw ? (JSON.parse(raw) as Record<string, string>) : {});
    } catch {
      setStageSkinRecord({});
    }
  }, [tabsValue]);

  const {
    isRecording,
    isProcessing,
    recordingTime,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useAudioRecorder({
    onTranscription: (text) => {
      const transcript = text.trim();
      if (!transcript) {
        setAskVoiceNotice('没有听到有效内容，请靠近麦克风再试一次。');
        toast.info('未检测到有效语音输入');
        return;
      }
      setAskVoiceNotice(`听到了：${transcript}`);
      setAskValue('');
      setSidebarTab('ask');
      void onAskActivate?.();
      void onAskSubmit?.(transcript, { inputMode: 'voice' });
    },
    onError: (error) => {
      setAskVoiceNotice(error);
      toast.error(error);
    },
  });

  useEffect(() => {
    return () => {
      cancelRecording();
    };
  }, [cancelRecording]);

  useEffect(() => {
    if (tabsValue !== 'ask' && isRecording) {
      cancelRecording();
    }
  }, [cancelRecording, isRecording, tabsValue]);

  const handleDragStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      isDraggingRef.current = true;
      const startX = e.clientX;
      const startWidth = sidebarWidth;

      const handleMouseMove = (me: MouseEvent) => {
        const delta = me.clientX - startX;
        const newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + delta));
        setSidebarWidth(newWidth);
      };

      const handleMouseUp = () => {
        isDraggingRef.current = false;
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [sidebarWidth],
  );

  const getSceneTypeIcon = (type: SceneType) => {
    const icons = {
      slide: BookOpen,
      quiz: PieChart,
      interactive: MousePointer2,
      pbl: Cpu,
      markdown: BookOpen,
    };
    return icons[type] || BookOpen;
  };

  /** 收起时保留一条可点击区域，避免播放模式下底部工具栏隐藏后无法再打幻灯片列表 */
  const STRIP_W = 44;
  const displayWidth = collapsed ? STRIP_W : sidebarWidth;
  const showLive2dStage = Boolean(live2dPresenter && tabsValue === 'live2d');

  const updateLive2dInteraction = useCallback(
    (target: HTMLDivElement, clientX: number, clientY: number, engage: boolean) => {
      const rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const normalizedX = clampInteraction(((clientX - rect.left) / rect.width) * 2 - 1);
      const normalizedY = clampInteraction(((clientY - rect.top) / rect.height) * 2 - 1);
      const now = performance.now();
      const dx = normalizedX - lastInteractionPointRef.current.x;
      const dy = normalizedY - lastInteractionPointRef.current.y;
      const movedEnough = Math.hypot(dx, dy) > 0.6;
      const canTriggerAgain = now - live2dTriggerAtRef.current > 3600;
      const shouldEngage = engage || (movedEnough && canTriggerAgain);

      if (shouldEngage) {
        live2dTriggerAtRef.current = now;
        lastInteractionPointRef.current = { x: normalizedX, y: normalizedY };
      }

      setLive2dPointerInteraction((prev) => ({
        active: true,
        normalizedX,
        normalizedY,
        engagementKey: shouldEngage ? (prev.engagementKey ?? 0) + 1 : prev.engagementKey,
      }));
    },
    [],
  );

  const handleLive2dMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      updateLive2dInteraction(e.currentTarget, e.clientX, e.clientY, true);
    },
    [updateLive2dInteraction],
  );

  const handleLive2dMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      updateLive2dInteraction(e.currentTarget, e.clientX, e.clientY, false);
    },
    [updateLive2dInteraction],
  );

  const handleLive2dMouseLeave = useCallback(() => {
    setLive2dPointerInteraction((prev) => ({
      ...prev,
      active: false,
      normalizedX: 0,
      normalizedY: 0,
    }));
  }, []);

  const handleAskFocus = useCallback(() => {
    void onAskActivate?.();
  }, [onAskActivate]);

  const handleAskSend = useCallback(() => {
    const message = askValue.trim();
    if (!message) return;
    setAskValue('');
    void onAskSubmit?.(message, { inputMode: 'text' });
  }, [askValue, onAskSubmit]);

  const handleAskVoiceToggle = useCallback(() => {
    if (!asrEnabled || isProcessing) {
      if (!asrEnabled) setAskVoiceNotice('语音输入未开启，请先在设置中开启 ASR。');
      return;
    }
    setSidebarTab('ask');
    void onAskActivate?.();
    if (isRecording) {
      setAskVoiceNotice('正在识别刚才的语音...');
      stopRecording();
      return;
    }
    setAskVoiceNotice('正在收录声音，请直接说出你的问题。');
    void startRecording();
  }, [asrEnabled, isProcessing, isRecording, onAskActivate, startRecording, stopRecording]);

  const showAskStatus =
    askThinking || Boolean(askLiveSpeech) || (askStreaming && askThread.length > 0);
  const showAskVoiceStatus = isRecording || isProcessing || Boolean(askVoiceNotice);
  const isAskSpeaking = !askThinking && Boolean(askLiveSpeech?.trim());
  const selectedLive2dSkinId = useMemo(
    () => stageSkinRecord[live2dPresenterModelId] ?? null,
    [live2dPresenterModelId, stageSkinRecord],
  );
  const live2dStageSkin = useMemo(
    () =>
      (selectedLive2dSkinId && LIVE2D_STAGE_SKIN_LOOKUP[selectedLive2dSkinId]) ||
      DEFAULT_LIVE2D_STAGE_SKIN,
    [selectedLive2dSkinId],
  );

  if (variant === 'rail') {
    const navigateToScene = (sceneId: string) => {
      if (onSceneSelect) {
        onSceneSelect(sceneId);
      } else {
        setCurrentSceneId(sceneId);
      }
    };

    return (
      <aside
        aria-label="幻灯片页码导航"
        className={cn(
          'relative z-20 flex h-full min-h-0 w-[52px] shrink-0 flex-col items-center overflow-hidden rounded-2xl px-1.5 py-2.5',
          'border border-sky-200/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.96)_0%,rgba(239,248,255,0.92)_48%,rgba(255,255,255,0.9)_100%)] shadow-[0_12px_34px_rgba(14,165,233,0.10)]',
          'dark:border-sky-400/15 dark:bg-[linear-gradient(180deg,rgba(15,23,42,0.92)_0%,rgba(12,74,110,0.32)_52%,rgba(15,23,42,0.82)_100%)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.26)]',
        )}
      >
        <div className="pointer-events-none absolute inset-x-1 top-1 h-16 rounded-2xl bg-[radial-gradient(circle_at_50%_0%,rgba(56,189,248,0.18),transparent_68%)]" />
        <div className="relative flex size-8 shrink-0 items-center justify-center rounded-xl bg-white/88 text-sky-600 shadow-sm ring-1 ring-sky-200/80 backdrop-blur dark:bg-white/[0.08] dark:text-sky-200 dark:ring-sky-400/15">
          <BookOpen className="size-4" strokeWidth={2} />
        </div>
        <div className="relative my-2.5 h-px w-7 shrink-0 bg-gradient-to-r from-transparent via-sky-200 to-transparent dark:via-sky-400/20" />

        <div className="relative flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden pb-1 scrollbar-hide">
          {scenes.map((scene, index) => {
            const isActive = currentSceneId === scene.id;
            const typeLabel = t(`stage.sceneType.${scene.type}`);
            return (
              <button
                key={scene.id}
                type="button"
                aria-label={`${index + 1}. ${scene.title}`}
                aria-current={isActive ? 'page' : undefined}
                title={`${index + 1}. ${scene.title}`}
                onClick={() => navigateToScene(scene.id)}
                className={cn(
                  'group relative flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold tabular-nums transition-all duration-200 ease-out active:scale-95',
                  isActive
                    ? 'scale-105 bg-[linear-gradient(135deg,#007AFF_0%,#22c55e_100%)] text-white shadow-[0_10px_24px_rgba(0,122,255,0.32)] ring-2 ring-white dark:bg-[linear-gradient(135deg,#0A84FF_0%,#34d399_100%)] dark:text-white dark:ring-white/10'
                    : 'bg-white/86 text-slate-500 shadow-sm ring-1 ring-slate-900/[0.08] hover:-translate-y-0.5 hover:bg-sky-50 hover:text-sky-700 hover:ring-sky-200 dark:bg-white/[0.07] dark:text-slate-300 dark:ring-white/[0.08] dark:hover:bg-sky-500/15 dark:hover:text-sky-100',
                )}
              >
                <span>{index + 1}</span>
                <span className="sr-only">
                  {typeLabel === `stage.sceneType.${scene.type}` ? scene.type : typeLabel}
                </span>
                {isActive ? (
                  <span className="absolute -right-1.5 top-1/2 h-5 w-1 -translate-y-1/2 animate-pulse rounded-full bg-sky-400 dark:bg-sky-300" />
                ) : null}
              </button>
            );
          })}

          {generatingOutlines.length > 0
            ? (() => {
                const outline = generatingOutlines[0];
                const isFailed = failedOutlines.some((f) => f.id === outline.id);
                const isRetrying = retryingOutlineId === outline.id;
                const isActive = currentSceneId === PENDING_SCENE_ID;

                return (
                  <button
                    key={`generating-${outline.id}`}
                    type="button"
                    aria-label={
                      isFailed
                        ? `${t('stage.generationFailed')}: ${outline.title}`
                        : `${scenes.length + 1}. ${outline.title}`
                    }
                    aria-current={isActive && !isFailed ? 'page' : undefined}
                    title={outline.title}
                    disabled={isFailed && !onRetryOutline}
                    onClick={() => {
                      if (isFailed) {
                        if (!onRetryOutline) return;
                        void handleRetryOutline(outline.id);
                        return;
                      }
                      navigateToScene(PENDING_SCENE_ID);
                    }}
                    className={cn(
                      'relative flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold tabular-nums shadow-sm ring-1 transition-all duration-200 ease-out active:scale-95',
                      isFailed
                        ? 'bg-red-50 text-red-500 ring-red-200 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-500/25'
                        : isActive
                          ? 'scale-105 bg-[linear-gradient(135deg,#007AFF_0%,#22c55e_100%)] text-white ring-white dark:bg-[linear-gradient(135deg,#0A84FF_0%,#34d399_100%)] dark:ring-white/10'
                          : 'bg-white/86 text-slate-400 ring-slate-900/[0.08] hover:-translate-y-0.5 hover:bg-sky-50 hover:text-sky-700 dark:bg-white/[0.06] dark:text-slate-300 dark:ring-white/[0.08] dark:hover:bg-sky-500/15',
                    )}
                  >
                    {isFailed ? (
                      <RefreshCw
                        className={cn('size-4', isRetrying && 'animate-spin')}
                        strokeWidth={2}
                      />
                    ) : (
                      <>
                        <span>{scenes.length + 1}</span>
                        <Loader2 className="absolute -right-1 -top-1 size-3.5 animate-spin rounded-full bg-white text-sky-500 dark:bg-slate-950 dark:text-sky-300" />
                      </>
                    )}
                  </button>
                );
              })()
            : null}
        </div>
      </aside>
    );
  }

  return (
    <div
      style={{
        width: displayWidth,
        transition: isDraggingRef.current ? 'none' : 'width 0.3s ease',
      }}
      className={cn(
        'relative z-20 flex h-full min-h-0 shrink-0 flex-col overflow-hidden rounded-[20px] bg-white',
        'shadow-[0_8px_40px_rgba(0,0,0,0.08),0_2px_8px_rgba(0,0,0,0.04)] ring-1 ring-slate-900/[0.08]',
        'dark:bg-[#1c1c1e] dark:shadow-[0_12px_48px_rgba(0,0,0,0.45)] dark:ring-white/[0.1]',
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-white dark:bg-[#1c1c1e]" />
        <div
          className={cn(
            'absolute left-1/2 top-1/2 h-[68%] w-[120%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500',
            showLive2dStage
              ? 'bg-[radial-gradient(circle,rgba(179,229,252,0.16)_0%,rgba(255,255,255,0)_70%)] opacity-100 dark:bg-[radial-gradient(circle,rgba(71,85,105,0.16)_0%,rgba(28,28,30,0)_70%)]'
              : 'bg-[radial-gradient(circle,rgba(148,163,184,0.08)_0%,rgba(255,255,255,0)_72%)] opacity-80 dark:bg-[radial-gradient(circle,rgba(71,85,105,0.12)_0%,rgba(28,28,30,0)_72%)]',
          )}
        />
        <div className="absolute inset-x-0 bottom-0 h-[40%] bg-[linear-gradient(180deg,rgba(255,255,255,0)_0%,rgba(248,250,252,0.42)_100%)] dark:bg-[linear-gradient(180deg,rgba(28,28,30,0)_0%,rgba(15,23,42,0.18)_100%)]" />
      </div>

      {collapsed ? (
        <div className="relative z-10 flex h-full min-h-0 w-full flex-col items-center bg-transparent py-3">
          <button
            type="button"
            onClick={() => onCollapseChange(false)}
            className="flex size-9 shrink-0 items-center justify-center rounded-xl text-[#007AFF] transition-colors hover:bg-[rgba(0,122,255,0.1)] dark:text-[#0A84FF] dark:hover:bg-[rgba(10,132,255,0.15)]"
            aria-label={t('stage.openSceneList')}
            title={t('stage.openSceneList')}
          >
            <PanelLeftOpen className="size-5" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}

      {/* Drag handle */}
      {!collapsed && (
        <div
          onMouseDown={handleDragStart}
          className="group absolute bottom-0 right-0 top-0 z-50 w-1.5 cursor-col-resize transition-colors hover:bg-[#007AFF]/20 active:bg-[#007AFF]/30 dark:hover:bg-[#0A84FF]/25 dark:active:bg-[#0A84FF]/35"
        >
          <div className="absolute right-0.5 top-1/2 h-8 w-0.5 -translate-y-1/2 rounded-full bg-slate-300 transition-colors group-hover:bg-[#007AFF] dark:bg-slate-600 dark:group-hover:bg-[#0A84FF]" />
        </div>
      )}

      <div
        className={cn(
          'relative z-10 flex h-full w-full min-h-0 flex-col overflow-hidden',
          collapsed && 'hidden',
        )}
      >
        <Tabs
          value={tabsValue}
          onValueChange={(v) => {
            if (v === 'nav' || v === 'notes' || v === 'ask' || v === 'live2d') setSidebarTab(v);
          }}
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-0"
        >
          <div className="relative mb-1 mt-3 flex min-h-10 shrink-0 items-center px-3">
            <TabsList
              variant="default"
              className={cn(
                // 覆盖 TabsList 默认 inline-flex w-fit，否则多列标签在窄侧栏里可被挤到不可见
                '!grid h-9 min-h-9 w-full min-w-0 max-w-none flex-1 gap-0 p-[3px]',
                live2dPresenter ? 'grid-cols-4' : 'grid-cols-3',
              )}
              aria-label={
                live2dPresenter
                  ? `${t('stage.sidebarTabNav')} / ${t('stage.sidebarTabNotes')} / ${t('stage.sidebarTabAsk')} / ${t('stage.sidebarTabLive2d')}`
                  : `${t('stage.sidebarTabNav')} / ${t('stage.sidebarTabNotes')} / ${t('stage.sidebarTabAsk')}`
              }
            >
              <TabsTrigger value="nav" className="px-0.5 text-[10px] leading-tight">
                {t('stage.sidebarTabNav')}
              </TabsTrigger>
              <TabsTrigger value="notes" className="px-0.5 text-[10px] leading-tight">
                {t('stage.sidebarTabNotes')}
              </TabsTrigger>
              <TabsTrigger value="ask" className="px-0.5 text-[10px] leading-tight">
                {t('stage.sidebarTabAsk')}
              </TabsTrigger>
              {live2dPresenter ? (
                <TabsTrigger value="live2d" className="px-0.5 text-[10px] leading-tight">
                  {t('stage.sidebarTabLive2d')}
                </TabsTrigger>
              ) : null}
            </TabsList>
          </div>

          <TabsContent
            value="nav"
            className="mt-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none data-[state=inactive]:hidden"
          >
            {/* Scenes List */}
            <div className="flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2 pt-1 scrollbar-hide">
              {scenes.map((scene, index) => {
                const isActive = currentSceneId === scene.id;
                const Icon = getSceneTypeIcon(scene.type);
                const typeLabel = t(`stage.sceneType.${scene.type}`);
                const canDeletePage = scenes.length > 1;

                return (
                  <div
                    key={scene.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${index + 1}. ${scene.title}`}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => {
                      if (onSceneSelect) {
                        onSceneSelect(scene.id);
                      } else {
                        setCurrentSceneId(scene.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (onSceneSelect) onSceneSelect(scene.id);
                        else setCurrentSceneId(scene.id);
                      }
                    }}
                    className={cn(
                      'group relative flex cursor-pointer flex-col rounded-[12px] p-1 transition-all duration-[250ms] ease-[cubic-bezier(0.25,0.46,0.45,0.94)]',
                      isActive
                        ? 'bg-sky-50/62 shadow-[inset_2px_0_0_rgba(56,189,248,0.68)] ring-1 ring-sky-300/50 dark:bg-sky-400/10 dark:ring-sky-300/24'
                        : 'hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06]',
                    )}
                  >
                    <div
                      className={cn(
                        'flex min-h-[76px] flex-col gap-1.5 rounded-[10px] border px-3 py-2.5 transition-colors',
                        isActive
                          ? 'border-sky-200/80 bg-white shadow-sm dark:border-sky-400/20 dark:bg-slate-950/50'
                          : 'border-slate-200/70 bg-white/65 group-hover:border-slate-300/80 group-hover:bg-white dark:border-white/[0.08] dark:bg-white/[0.03] dark:group-hover:bg-white/[0.06]',
                      )}
                    >
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={cn(
                              'flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none tabular-nums shadow-sm',
                              isActive
                                ? 'bg-sky-500 text-white ring-2 ring-sky-100 dark:bg-sky-400 dark:text-slate-950 dark:ring-sky-400/20'
                                : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200/80 dark:bg-white/[0.08] dark:text-slate-300 dark:ring-white/10',
                            )}
                            aria-hidden
                          >
                            {index + 1}
                          </span>
                          <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
                            <Icon className="size-3.5 shrink-0" strokeWidth={2} />
                            <span className="truncate">
                              {typeLabel === `stage.sceneType.${scene.type}`
                                ? scene.type
                                : typeLabel}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          title={
                            canDeletePage ? t('stage.deletePage') : t('stage.deletePageMinOne')
                          }
                          aria-label={t('stage.deletePage')}
                          disabled={!canDeletePage}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!canDeletePage) return;
                            const msg = t('stage.deletePageConfirm').replace(
                              '{title}',
                              scene.title.trim() || `${index + 1}`,
                            );
                            if (typeof window !== 'undefined' && !window.confirm(msg)) return;
                            deleteScene(scene.id);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className={cn(
                            'flex size-6 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-0 transition-all hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus-visible:opacity-100 dark:text-slate-500 dark:hover:bg-red-950/50 dark:hover:text-red-400',
                            isActive && 'opacity-70',
                            !canDeletePage &&
                              'cursor-not-allowed opacity-30 hover:bg-transparent hover:text-slate-400 dark:hover:bg-transparent dark:hover:text-slate-500',
                          )}
                        >
                          <Trash2 className="size-3.5" strokeWidth={2} />
                        </button>
                      </div>
                      <p
                        className={cn(
                          'line-clamp-2 w-full text-[13px] font-semibold leading-snug [&_.katex]:text-[0.92em] [&_.katex]:font-semibold',
                          isActive
                            ? 'text-slate-950 dark:text-white'
                            : 'text-slate-700 dark:text-slate-200',
                        )}
                        suppressHydrationWarning
                        dangerouslySetInnerHTML={{
                          __html: renderPlainTitleWithOptionalLatex(
                            scene.title.trim() || `${index + 1}`,
                          ),
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              {/* Single placeholder for the next generating page (clickable) */}
              {generatingOutlines.length > 0 &&
                (() => {
                  const outline = generatingOutlines[0];
                  const isFailed = failedOutlines.some((f) => f.id === outline.id);
                  const isRetrying = retryingOutlineId === outline.id;
                  const isPaused = generationStatus === 'paused';
                  const isActive = currentSceneId === PENDING_SCENE_ID;

                  return (
                    <div
                      key={`generating-${outline.id}`}
                      role="button"
                      tabIndex={isFailed ? -1 : 0}
                      aria-label={
                        isFailed
                          ? `${t('stage.generationFailed')}: ${outline.title}`
                          : `${scenes.length + 1}. ${outline.title}`
                      }
                      aria-current={isActive && !isFailed ? 'true' : undefined}
                      onClick={() => {
                        if (isFailed) return;
                        if (onSceneSelect) {
                          onSceneSelect(PENDING_SCENE_ID);
                        } else {
                          setCurrentSceneId(PENDING_SCENE_ID);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (isFailed) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (onSceneSelect) onSceneSelect(PENDING_SCENE_ID);
                          else setCurrentSceneId(PENDING_SCENE_ID);
                        }
                      }}
                      className={cn(
                        'group relative flex flex-col rounded-[12px] p-1 transition-all duration-[250ms] ease-[cubic-bezier(0.25,0.46,0.45,0.94)]',
                        isFailed
                          ? 'cursor-default opacity-100'
                          : 'cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/[0.06]',
                        !isFailed && !isActive && 'opacity-60',
                        isActive &&
                          !isFailed &&
                          'bg-[rgba(0,122,255,0.1)] opacity-100 ring-1 ring-[rgba(0,122,255,0.22)] dark:bg-[rgba(10,132,255,0.14)] dark:ring-[rgba(10,132,255,0.35)]',
                      )}
                    >
                      <div
                        className={cn(
                          'flex min-h-[72px] flex-col gap-1.5 rounded-[10px] border px-3 py-2.5',
                          isFailed
                            ? 'border-red-200/80 bg-red-50/60 dark:border-red-900/40 dark:bg-red-950/20'
                            : 'border-slate-200/70 bg-white/55 dark:border-white/[0.08] dark:bg-white/[0.03]',
                        )}
                      >
                        <div className="flex min-w-0 items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                'flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold leading-none tabular-nums shadow-sm',
                                isFailed
                                  ? 'bg-red-100 text-red-500 ring-1 ring-red-200/80 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-900/50'
                                  : isActive
                                    ? 'bg-sky-500 text-white ring-2 ring-sky-100 dark:bg-sky-400 dark:text-slate-950 dark:ring-sky-400/20'
                                    : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200/80 dark:bg-white/[0.08] dark:text-slate-300 dark:ring-white/10',
                              )}
                              aria-hidden
                            >
                              {isFailed ? (
                                <AlertCircle className="size-3.5" strokeWidth={2} />
                              ) : (
                                scenes.length + 1
                              )}
                            </span>
                            <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
                              <BookOpen className="size-3.5 shrink-0" strokeWidth={2} />
                              <span className="truncate">{t('stage.sceneType.slide')}</span>
                            </div>
                          </div>

                          {isFailed && onRetryOutline ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRetryOutline(outline.id);
                              }}
                              disabled={isRetrying}
                              className="flex size-6 shrink-0 items-center justify-center rounded-md text-red-500 transition-colors hover:bg-red-100 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-900/40"
                              title={t('generation.retryScene')}
                            >
                              <RefreshCw className={cn('size-3.5', isRetrying && 'animate-spin')} />
                            </button>
                          ) : !isFailed && !isPaused ? (
                            <Loader2 className="size-4 shrink-0 animate-spin text-slate-400 dark:text-slate-500" />
                          ) : null}
                        </div>

                        <p className="line-clamp-2 w-full text-[13px] font-semibold leading-snug text-slate-700 dark:text-slate-200">
                          {outline.title}
                        </p>
                        <p
                          className={cn(
                            'text-xs font-medium',
                            isFailed
                              ? 'text-red-500 dark:text-red-400'
                              : 'text-slate-400 dark:text-slate-500',
                          )}
                        >
                          {isFailed
                            ? isRetrying
                              ? t('generation.retryingScene')
                              : t('stage.generationFailed')
                            : isPaused
                              ? t('stage.paused')
                              : t('stage.generating')}
                        </p>
                      </div>
                    </div>
                  );
                })()}
            </div>

            <div className="mt-auto shrink-0" />
          </TabsContent>

          <TabsContent
            value="notes"
            className="mt-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none data-[state=inactive]:hidden"
          >
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-0 pt-1">
              <LectureNotesView
                notes={lectureNotes}
                currentSceneId={currentSceneId}
                currentOnly
                selectedItemKey={selectedLectureCueKey}
                onItemSelect={handleLectureNoteItemSelect}
                onClearSelection={clearLectureCueSelection}
              />
            </div>
          </TabsContent>

          <TabsContent
            value="ask"
            className="mt-0 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none data-[state=inactive]:hidden"
          >
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-0 pt-1">
              {showAskStatus ? (
                <div className="shrink-0 px-3 pb-2">
                  <div className="rounded-xl border border-sky-200/70 bg-sky-50/70 px-3 py-2 shadow-sm dark:border-sky-500/20 dark:bg-sky-500/10">
                    <div className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        <Avatar
                          className="h-9 w-9 border-2 shadow-[0_8px_20px_rgba(14,165,233,0.15)]"
                          style={{ borderColor: askSpeakerColor || '#38bdf8' }}
                        >
                          {askSpeakerAvatar &&
                          (askSpeakerAvatar.startsWith('http') ||
                            askSpeakerAvatar.startsWith('/') ||
                            askSpeakerAvatar.startsWith('data:')) ? (
                            <AvatarImage src={askSpeakerAvatar} alt={askSpeakerName || 'AI'} />
                          ) : null}
                          <AvatarFallback
                            style={{
                              backgroundColor: `${askSpeakerColor || '#38bdf8'}20`,
                              color: askSpeakerColor || '#0369a1',
                            }}
                          >
                            {askSpeakerAvatar || (askSpeakerName || 'AI').slice(0, 1)}
                          </AvatarFallback>
                        </Avatar>
                        {isAskSpeaking ? (
                          <>
                            <span className="absolute inset-0 rounded-full border border-sky-400/50 animate-ping" />
                            <span className="absolute -right-1 -top-1 flex h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-950" />
                          </>
                        ) : null}
                      </div>
                      <div className="min-w-0 flex flex-1 items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-sky-700 dark:text-sky-300">
                            <span className="truncate">
                              {askSpeakerName || t('chat.sidebarAskAgentLabel')}
                            </span>
                            <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] tracking-[0.08em] text-sky-700 dark:text-sky-200">
                              {askThinking ? '思考中' : askPaused ? '已暂停' : '正在回答'}
                            </span>
                          </div>
                          {isAskSpeaking ? (
                            <div className="mt-1 flex items-end gap-1.5">
                              <span className="h-2 w-1 rounded-full bg-sky-400/80 animate-[askWave_1.1s_ease-in-out_infinite]" />
                              <span className="h-3 w-1 rounded-full bg-sky-500/85 animate-[askWave_1.1s_ease-in-out_infinite_0.15s]" />
                              <span className="h-4 w-1 rounded-full bg-cyan-500/90 animate-[askWave_1.1s_ease-in-out_infinite_0.3s]" />
                              <span className="h-3 w-1 rounded-full bg-sky-500/85 animate-[askWave_1.1s_ease-in-out_infinite_0.45s]" />
                              <span className="h-2 w-1 rounded-full bg-sky-400/80 animate-[askWave_1.1s_ease-in-out_infinite_0.6s]" />
                            </div>
                          ) : null}
                        </div>
                        {!askThinking && (onAskPause || onAskResume) ? (
                          askPaused ? (
                            <button
                              type="button"
                              onClick={onAskResume}
                              className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-sky-700 transition hover:bg-sky-50 dark:border-sky-500/25 dark:bg-slate-900/60 dark:text-sky-200 dark:hover:bg-slate-900"
                            >
                              <Play className="h-3.5 w-3.5" />
                              继续
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={onAskPause}
                              className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white/85 px-2.5 py-1 text-[11px] font-medium text-sky-700 transition hover:bg-sky-50 dark:border-sky-500/25 dark:bg-slate-900/60 dark:text-sky-200 dark:hover:bg-slate-900"
                            >
                              <Pause className="h-3.5 w-3.5" />
                              暂停
                            </button>
                          )
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
              <div
                ref={askThreadScrollRef}
                className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-2 pt-1 scrollbar-hide"
              >
                <div
                  className={cn(
                    'rounded-2xl p-3',
                    askThread.length > 0
                      ? 'space-y-3'
                      : 'flex h-full min-h-[200px] flex-col items-center justify-center px-4 py-8 text-center',
                  )}
                >
                  {askThread.length === 0 ? (
                    <p className="max-w-[260px] text-sm leading-6 text-slate-500 dark:text-slate-400">
                      {t('chat.askThreadEmpty')}
                    </p>
                  ) : (
                    askThread.map((message) => {
                      const isAssistant = message.role === 'assistant';
                      const hasContent = message.content.trim().length > 0;
                      const showProgress =
                        isAssistant &&
                        (Boolean(message.statusText) || Boolean(message.progressSteps?.length));
                      return (
                        <div
                          key={message.id}
                          className={cn('flex', isAssistant ? 'justify-start' : 'justify-end')}
                        >
                          <div
                            className={cn(
                              'max-w-[85%] rounded-[20px] px-4 py-3 text-sm leading-6 shadow-sm',
                              isAssistant
                                ? 'border border-sky-200 bg-white text-slate-700 dark:border-sky-500/20 dark:bg-slate-900/80 dark:text-slate-100'
                                : 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950',
                            )}
                          >
                            {isAssistant ? (
                              <div className="mb-1 flex items-center gap-2 text-[11px] font-medium opacity-70">
                                <Avatar className="h-6 w-6 shrink-0 border border-sky-200/70 dark:border-sky-500/30">
                                  {askSpeakerAvatar &&
                                  (askSpeakerAvatar.startsWith('http') ||
                                    askSpeakerAvatar.startsWith('/') ||
                                    askSpeakerAvatar.startsWith('data:')) ? (
                                    <AvatarImage
                                      src={askSpeakerAvatar}
                                      alt={askSpeakerName || t('chat.sidebarAskAgentLabel')}
                                    />
                                  ) : null}
                                  <AvatarFallback
                                    className="text-[11px]"
                                    style={{
                                      backgroundColor: `${askSpeakerColor || '#38bdf8'}20`,
                                      color: askSpeakerColor || '#0369a1',
                                    }}
                                  >
                                    {askSpeakerAvatar || (askSpeakerName || 'AI').slice(0, 1)}
                                  </AvatarFallback>
                                </Avatar>
                                <span>{askSpeakerName || t('chat.sidebarAskAgentLabel')}</span>
                                {message.pending ? (
                                  <Loader2 className="size-3 shrink-0 animate-spin" />
                                ) : null}
                              </div>
                            ) : null}
                            {hasContent ? (
                              <p className="whitespace-pre-wrap break-words">{message.content}</p>
                            ) : message.pending && !showProgress ? (
                              <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-300">
                                <Loader2 className="size-3.5 animate-spin" />
                                正在组织回答
                              </span>
                            ) : null}
                            {showProgress ? (
                              <PublicReplyProgress
                                statusText={
                                  message.statusText || (!hasContent ? '正在组织回答' : undefined)
                                }
                                steps={message.progressSteps}
                                compact
                                className={hasContent ? undefined : 'mt-0'}
                              />
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="shrink-0 px-3 py-3">
                <div className="rounded-[20px] border border-slate-900/[0.08] bg-white/88 p-2 shadow-[0_10px_28px_rgba(15,23,42,0.07)] dark:border-white/[0.08] dark:bg-black/20 dark:shadow-[0_10px_30px_rgba(0,0,0,0.22)]">
                  <div className="flex items-end gap-2">
                    <Textarea
                      ref={askTextareaRef}
                      value={askValue}
                      onFocus={handleAskFocus}
                      onChange={(e) => setAskValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          (e.metaKey || e.ctrlKey) &&
                          e.key === 'Enter' &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          handleAskSend();
                          return;
                        }
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleAskSend();
                        }
                      }}
                      placeholder={t('chat.askPlaceholder')}
                      rows={4}
                      className="min-h-[108px] flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm shadow-none focus-visible:border-transparent focus-visible:ring-0"
                      style={{ fieldSizing: 'content' } as CSSProperties}
                    />
                    <button
                      type="button"
                      onClick={handleAskVoiceToggle}
                      disabled={!asrEnabled || isProcessing}
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-all duration-200',
                        isRecording
                          ? 'bg-rose-500 text-white shadow-[0_10px_24px_rgba(244,63,94,0.32)] hover:bg-rose-600'
                          : asrEnabled
                            ? 'bg-sky-100 text-sky-700 hover:bg-sky-200 dark:bg-sky-500/20 dark:text-sky-200 dark:hover:bg-sky-500/30'
                            : 'bg-slate-200/80 text-slate-400 dark:bg-white/[0.08] dark:text-white/30',
                      )}
                      aria-label={isRecording ? '停止录音' : '语音输入'}
                      title={
                        !asrEnabled
                          ? '请在设置中开启语音输入'
                          : isRecording
                            ? '停止录音'
                            : '语音输入'
                      }
                    >
                      {isProcessing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : isRecording ? (
                        <MicOff className="h-4 w-4" />
                      ) : (
                        <Mic className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleAskSend}
                      disabled={!askValue.trim()}
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl transition-all duration-200',
                        askValue.trim()
                          ? 'bg-[#007AFF] text-white shadow-[0_10px_24px_rgba(0,122,255,0.28)] hover:bg-[#0a84ff]'
                          : 'bg-slate-200/80 text-slate-400 dark:bg-white/[0.08] dark:text-white/30',
                      )}
                      aria-label={t('chat.send')}
                    >
                      <SendHorizonal className="h-4 w-4" />
                    </button>
                  </div>
                  {showAskVoiceStatus ? (
                    <div
                      className={cn(
                        'mt-2 rounded-2xl border px-3 py-2 text-xs leading-5 shadow-sm transition-all',
                        isRecording
                          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-200'
                          : isProcessing
                            ? 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200'
                            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300',
                      )}
                      aria-live="polite"
                    >
                      <div className="flex items-center gap-2">
                        {isRecording ? (
                          <span className="relative flex h-2.5 w-2.5 shrink-0">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-70" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
                          </span>
                        ) : isProcessing ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                        ) : (
                          <Mic className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="font-medium">
                          {isRecording
                            ? `正在听 ${Math.floor(recordingTime / 60)}:${(recordingTime % 60)
                                .toString()
                                .padStart(2, '0')}`
                            : isProcessing
                              ? '正在识别'
                              : '语音输入'}
                        </span>
                      </div>
                      <p className="mt-1 break-words">
                        {isRecording
                          ? '麦克风已打开。说完后再次点击麦克风，老师会在左侧回答。'
                          : isProcessing
                            ? '正在把语音转成文字，请稍等一下。'
                            : askVoiceNotice}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </TabsContent>

          {live2dPresenter ? (
            <TabsContent
              value="live2d"
              className="mt-0 flex min-h-[min(40vh,320px)] min-w-0 flex-1 flex-col overflow-hidden outline-none"
              onMouseEnter={handleLive2dMouseEnter}
              onMouseMove={handleLive2dMouseMove}
              onMouseLeave={handleLive2dMouseLeave}
            >
              <div className="relative min-h-0 flex-1 overflow-hidden rounded-[20px]">
                <div className={cn('absolute inset-0 z-0', live2dStageSkin.stageClass)} />
                <div className="absolute inset-0 z-0">
                  {renderLive2dStageEffect(selectedLive2dSkinId)}
                </div>
                <div
                  className={cn(
                    'pointer-events-none absolute inset-x-6 bottom-5 z-0 h-24 rounded-full blur-2xl',
                    live2dStageSkin.glowClass,
                  )}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-6 z-0 flex justify-center">
                  <div className="h-20 w-[72%] rounded-full border border-white/10 bg-[radial-gradient(circle,rgba(255,255,255,0.16),transparent_66%)] blur-xl" />
                </div>
                <div className="relative z-[1] h-full">
                  <TalkingAvatarOverlay
                    layout="sidebar"
                    pointerInteraction={live2dPointerInteraction}
                    {...live2dPresenter}
                  />
                </div>
              </div>
              <div className="mt-auto shrink-0" />
            </TabsContent>
          ) : null}
        </Tabs>
      </div>
    </div>
  );
}

function clampInteraction(value: number) {
  return Math.max(-1, Math.min(1, value));
}

function renderLive2dStageEffect(skinId: string | null) {
  if (skinId === 'haru-clear') {
    return (
      <PrismStageBackground
        className="pointer-events-none absolute inset-0 opacity-70"
        timeScale={0.5}
        height={3.5}
        baseWidth={5.5}
        scale={3.6}
        hueShift={0}
        colorFrequency={1}
        noise={0}
        glow={1}
        bloom={1}
      />
    );
  }
  if (skinId === 'hiyori-moon') {
    return (
      <LightPillarStageBackground
        className="pointer-events-none absolute inset-0 opacity-60"
        topColor="#7C4DFF"
        bottomColor="#F7A8FF"
        intensity={1}
        rotationSpeed={0.3}
        glowAmount={0.002}
        pillarWidth={3}
        pillarHeight={0.4}
        noiseIntensity={0.5}
        pillarRotation={25}
        interactive={false}
        mixBlendMode="screen"
        quality="high"
      />
    );
  }
  if (skinId === 'hiyori-sakura') {
    return (
      <PixelSnowStageBackground
        className="pointer-events-none absolute inset-0 opacity-65"
        color="#ffffff"
        flakeSize={0.01}
        minFlakeSize={1.25}
        pixelResolution={200}
        speed={1.25}
        density={0.3}
        direction={125}
        brightness={1}
        depthFade={8}
        farPlane={20}
        gamma={0.4545}
        variant="square"
      />
    );
  }
  if (skinId === 'haru-sunrise') {
    return (
      <FloatingLinesStageBackground
        className="pointer-events-none absolute inset-0 opacity-55"
        interactive
        animationSpeed={1}
        gradientStart="#e945f5"
        gradientMid="#6f6f6f"
        gradientEnd="#6a6a6a"
        mixBlendMode="screen"
      />
    );
  }
  if (skinId === 'mark-command') {
    return (
      <LightRaysStageBackground
        className="pointer-events-none absolute inset-0 opacity-60"
        raysOrigin="top-center"
        raysColor="#ffffff"
        raysSpeed={1}
        lightSpread={0.5}
        rayLength={3}
        followMouse
        mouseInfluence={0.1}
        noiseAmount={0}
        distortion={0}
        pulsating={false}
        fadeDistance={1}
        saturation={1}
      />
    );
  }
  if (skinId === 'mark-sprint') {
    return (
      <SoftAuroraStageBackground
        className="pointer-events-none absolute inset-0 opacity-55"
        speed={0.6}
        scale={1.5}
        brightness={1}
        color1="#f7f7f7"
        color2="#e100ff"
        noiseFrequency={2.5}
        noiseAmplitude={1}
        bandHeight={0.5}
        bandSpread={1}
        octaveDecay={0.1}
        layerOffset={0}
        colorSpeed={1}
        enableMouseInteraction
        mouseInfluence={0.25}
      />
    );
  }
  if (skinId === 'mao-pop') {
    return (
      <ParticlesStageBackground
        className="pointer-events-none absolute inset-0 opacity-65"
        particleColors={['#ffffff']}
        particleCount={200}
        particleSpread={10}
        speed={0.1}
        particleBaseSize={100}
        moveParticlesOnHover
        alphaParticles={false}
        disableRotation={false}
        pixelRatio={1}
      />
    );
  }
  if (skinId === 'mao-spark') {
    return (
      <EvilEyeStageBackground
        className="pointer-events-none absolute inset-0 opacity-75"
        eyeColor="#FF6F37"
        intensity={1.5}
        pupilSize={0.6}
        irisWidth={0.25}
        glowIntensity={0.35}
        scale={0.8}
        noiseScale={1}
        pupilFollow={1}
        flameSpeed={1}
        backgroundColor="#120F17"
      />
    );
  }
  if (skinId === 'rice-warm') {
    return (
      <ColorBendsStageBackground
        className="pointer-events-none absolute inset-0 opacity-70"
        colors={['#ff5c7a', '#8a5cff', '#7dd3fc']}
        rotation={90}
        speed={0.2}
        scale={1}
        frequency={1}
        warpStrength={1}
        mouseInfluence={1}
        noise={0.15}
        parallax={0.5}
        iterations={1}
        intensity={1.5}
        bandWidth={6}
        transparent
        autoRotate={0}
      />
    );
  }
  if (skinId === 'rice-dusk') {
    return (
      <PlasmaWaveStageBackground
        className="pointer-events-none absolute inset-0 opacity-70"
        colors={['#A855F7', '#38bdf8']}
        speed1={0.05}
        speed2={0.05}
        focalLength={0.8}
        bend1={1}
        bend2={0.5}
        dir2={1}
        rotationDeg={0}
      />
    );
  }
  return null;
}
