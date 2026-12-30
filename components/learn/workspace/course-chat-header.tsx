import type { Dispatch, SetStateAction } from 'react';
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  Gauge,
  MessageCircle,
  MessageSquarePlus,
  MoreHorizontal,
  Sparkles,
  Target,
} from 'lucide-react';
import { CourseSpaceHeader } from '@/components/course-space/course-space-header';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  CHAT_RESPONSE_STRENGTH_CONFIG,
  type ChatResponseStrength,
} from '@/lib/ai/chat-response-strength';
import { resolveCourseSpaceHeaderFields } from '@/lib/course-space/format-course-space-header';
import type { LearnerCourseSnapshot } from '@/lib/learning/course-learner-state';
import { findLocalDemoTeacherHomeCourse } from '@/lib/teacher/local-demo-fixtures';
import type { CourseChatTeachingMode } from '@/lib/types/chat';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import type { ConversationState } from './use-conversation-state';
import type { useCourseProgress } from './use-course-progress';
import type { MemoryActivity } from './use-memory-activity';
import type { SessionNavigation } from './use-session-navigation';
import type { Syllabus } from './use-syllabus';
import type { CourseRailTool } from './workspace-rail';

function formatCompactTokenCount(value: number): string {
  const safeValue = Math.max(0, Math.round(value));
  if (safeValue < 1_000) return String(safeValue);
  const decimals = safeValue < 10_000 ? 1 : 0;
  return `${(safeValue / 1_000).toFixed(decimals).replace(/\.0$/, '')}k`;
}

type CourseChatHeaderProps = {
  activeCourse: CourseRecord;
  isTeacherCourseChat: boolean;
  uiPreviewMode: boolean;
  displayedContextUsedTokens: number;
  displayedContextLimitTokens: number;
  conversation: Pick<ConversationState, 'sending' | 'setAllSessionsDialogOpen'>;
  chatTeachingMode: CourseChatTeachingMode;
  selectChatTeachingMode: (mode: CourseChatTeachingMode) => void;
  chatResponseStrength: ChatResponseStrength;
  selectChatResponseStrength: (strength: ChatResponseStrength) => void;
  hasActiveCourse: boolean;
  navigation: Pick<SessionNavigation, 'createNewLearnSession'>;
  courseRailTools: CourseRailTool[];
  missingLearningSetup: boolean;
  snapshot: LearnerCourseSnapshot | null;
  progress: Pick<ReturnType<typeof useCourseProgress>, 'addProgressRequestMessage'>;
  syllabus: Pick<Syllabus, 'isResearchCourse'>;
  setMemoryActivityDialogOpen: Dispatch<SetStateAction<boolean>>;
  memory: Pick<
    MemoryActivity,
    | 'platformMemoryState'
    | 'platformMemoryButtonLabel'
    | 'platformMemoryBadgeCount'
    | 'platformMemoryTooltip'
  >;
};

export function CourseChatHeader({
  activeCourse,
  isTeacherCourseChat,
  uiPreviewMode,
  displayedContextUsedTokens,
  displayedContextLimitTokens,
  conversation,
  chatTeachingMode,
  selectChatTeachingMode,
  chatResponseStrength,
  selectChatResponseStrength,
  hasActiveCourse,
  navigation,
  courseRailTools,
  missingLearningSetup,
  snapshot,
  progress,
  syllabus,
  setMemoryActivityDialogOpen,
  memory,
}: CourseChatHeaderProps) {
  const { sending, setAllSessionsDialogOpen } = conversation;
  const { createNewLearnSession } = navigation;
  const { addProgressRequestMessage } = progress;
  const { isResearchCourse } = syllabus;
  const {
    platformMemoryState,
    platformMemoryButtonLabel,
    platformMemoryBadgeCount,
    platformMemoryTooltip,
  } = memory;

  return (
    <CourseSpaceHeader
      courseId={activeCourse.id}
      {...resolveCourseSpaceHeaderFields({
        id: activeCourse.id,
        courseCode: activeCourse.courseCode,
        name: activeCourse.name,
        academicYear: activeCourse.academicYear,
        academicTerm: activeCourse.academicTerm,
      })}
      courseAvatarUrl={activeCourse.avatarUrl}
      role={isTeacherCourseChat ? 'teacher' : 'student'}
      active="chat"
      problemCount={
        activeCourse.problemCount ?? findLocalDemoTeacherHomeCourse(activeCourse.id)?.problemCount
      }
      previewMode={uiPreviewMode}
      className="relative z-20"
      actions={
        <>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                role="status"
                tabIndex={0}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-200/80 bg-white px-2.5 text-[11px] font-medium text-slate-600 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                aria-label={`当前有效对话上下文约 ${displayedContextUsedTokens} / ${displayedContextLimitTokens} tokens`}
                data-testid="learn-context-window-usage"
              >
                <Brain className="size-3.5 text-slate-400" strokeWidth={1.9} />
                <span className="hidden sm:inline">上下文</span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-300">
                  {formatCompactTokenCount(displayedContextUsedTokens)} /{' '}
                  {formatCompactTokenCount(displayedContextLimitTokens)}
                </span>
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="end" className="max-w-72 leading-5">
              当前会话送入 Agent
              的有效历史（估算）。达到预算后会自动整理较早对话，完整聊天记录不会被删除。
            </TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={sending}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-200/80 bg-white px-2.5 text-[11px] font-semibold text-slate-700 shadow-sm outline-none transition hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                aria-label={`教学方式：${chatTeachingMode === 'guided' ? '引导模式' : '回复模式'}`}
                data-testid="learn-teaching-mode-trigger"
              >
                {chatTeachingMode === 'guided' ? (
                  <Sparkles className="size-3.5 text-violet-500" strokeWidth={1.9} />
                ) : (
                  <MessageCircle className="size-3.5 text-emerald-600" strokeWidth={1.9} />
                )}
                {chatTeachingMode === 'guided' ? '引导模式' : '回复模式'}
                <ChevronDown className="size-3 text-slate-400" strokeWidth={2} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-72 rounded-[14px] p-1.5">
              <DropdownMenuLabel>选择教学方式</DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => selectChatTeachingMode('reply')}
                className="items-start gap-2 py-2"
                data-testid="learn-teaching-mode-reply"
              >
                <MessageCircle className="mt-0.5 size-4 text-emerald-600" strokeWidth={1.8} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">回复模式</span>
                  <span className="block text-[11px] leading-4 text-muted-foreground">
                    直接给出完整解释、步骤和结论。
                  </span>
                </span>
                {chatTeachingMode === 'reply' ? (
                  <CheckCircle2 className="mt-0.5 size-4 text-emerald-600" />
                ) : null}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => selectChatTeachingMode('guided')}
                className="items-start gap-2 py-2"
                data-testid="learn-teaching-mode-guided"
              >
                <Sparkles className="mt-0.5 size-4 text-violet-500" strokeWidth={1.8} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">引导模式</span>
                  <span className="block text-[11px] leading-4 text-muted-foreground">
                    一次给一个提示，用追问带你完成解题。
                  </span>
                </span>
                {chatTeachingMode === 'guided' ? (
                  <CheckCircle2 className="mt-0.5 size-4 text-violet-500" />
                ) : null}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={sending}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[8px] border border-slate-200/80 bg-white px-2.5 text-[11px] font-semibold text-slate-700 shadow-sm outline-none transition hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                aria-label={`回复强度：${CHAT_RESPONSE_STRENGTH_CONFIG[chatResponseStrength].label}`}
                data-testid="learn-response-strength-trigger"
              >
                <Gauge className="size-3.5 text-sky-600" strokeWidth={1.9} />
                回复强度 · {CHAT_RESPONSE_STRENGTH_CONFIG[chatResponseStrength].label}
                <ChevronDown className="size-3 text-slate-400" strokeWidth={2} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-80 rounded-[14px] p-1.5">
              <DropdownMenuLabel>选择回复强度</DropdownMenuLabel>
              {(['low', 'medium', 'high'] as const).map((strength) => {
                const option = CHAT_RESPONSE_STRENGTH_CONFIG[strength];
                return (
                  <DropdownMenuItem
                    key={strength}
                    onSelect={() => selectChatResponseStrength(strength)}
                    className="items-start gap-2 py-2"
                    data-testid={`learn-response-strength-${strength}`}
                  >
                    <Gauge className="mt-0.5 size-4 text-sky-600" strokeWidth={1.8} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">
                        {option.label}强度
                        <span className="ml-2 font-normal text-muted-foreground">
                          按实际模型用量计费
                        </span>
                      </span>
                      <span className="block text-[11px] leading-4 text-muted-foreground">
                        {option.description}
                      </span>
                    </span>
                    {chatResponseStrength === strength ? (
                      <CheckCircle2 className="mt-0.5 size-4 text-sky-600" />
                    ) : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-8 rounded-lg border-slate-200 bg-white shadow-sm lg:hidden dark:border-white/10 dark:bg-white/5"
                aria-label="打开课程导航"
              >
                <MoreHorizontal className="size-4" strokeWidth={1.9} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-60 rounded-[14px] p-1.5">
              <DropdownMenuLabel>课程导航</DropdownMenuLabel>
              <DropdownMenuItem
                disabled={sending}
                onSelect={hasActiveCourse ? createNewLearnSession : undefined}
              >
                <MessageSquarePlus className="size-4" strokeWidth={1.8} />
                新对话
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setAllSessionsDialogOpen(true)}>
                <MessageCircle className="size-4" strokeWidth={1.8} />
                会话历史
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {courseRailTools.map((tool) => {
                const Icon = tool.Icon;
                return (
                  <DropdownMenuItem key={tool.label} onSelect={tool.onSelect}>
                    <Icon className="size-4" strokeWidth={1.8} />
                    {tool.label}
                    <DropdownMenuShortcut className="max-w-28 truncate tracking-normal">
                      {tool.description}
                    </DropdownMenuShortcut>
                  </DropdownMenuItem>
                );
              })}
              {!missingLearningSetup && !snapshot?.progressKnown ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => addProgressRequestMessage({ snapshot })}>
                    <Target className="size-4" strokeWidth={1.8} />
                    {isResearchCourse ? '更新研究进度' : '更新学习进度'}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      beforeTitleActions={
        !isTeacherCourseChat ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => setMemoryActivityDialogOpen(true)}
                className="learn-memory-orb-button size-8 rounded-full border-transparent p-0 text-white shadow-sm hover:text-white focus-visible:ring-sky-200"
                data-memory-state={platformMemoryState}
                aria-label={platformMemoryButtonLabel}
              >
                <span className="learn-memory-orb-core" aria-hidden="true">
                  <span className="learn-memory-orb-ribbon learn-memory-orb-ribbon-a" />
                  <span className="learn-memory-orb-ribbon learn-memory-orb-ribbon-b" />
                  <span className="learn-memory-orb-ribbon learn-memory-orb-ribbon-c" />
                  <span className="learn-memory-orb-star" />
                </span>
                {platformMemoryBadgeCount > 0 ? (
                  <span
                    className={cn(
                      'absolute -right-1.5 -top-1.5 z-20 grid min-w-5 place-items-center rounded-full border border-white px-1 text-[10px] font-bold leading-5 shadow-sm dark:border-slate-950',
                      platformMemoryState === 'writing'
                        ? 'bg-amber-400 text-amber-950'
                        : platformMemoryState === 'failed'
                          ? 'bg-rose-500 text-white'
                          : platformMemoryState === 'unavailable'
                            ? 'bg-slate-500 text-white'
                            : 'bg-sky-500 text-white',
                    )}
                    aria-hidden="true"
                  >
                    {platformMemoryState === 'unavailable'
                      ? '!'
                      : platformMemoryBadgeCount > 9
                        ? '9+'
                        : platformMemoryBadgeCount}
                  </span>
                ) : null}
              </Button>
            </TooltipTrigger>
            <span className="sr-only" role="status" aria-live="polite">
              {platformMemoryButtonLabel}
            </span>
            <TooltipContent side="bottom" align="end" className="font-medium">
              {platformMemoryTooltip}
            </TooltipContent>
          </Tooltip>
        ) : null
      }
    />
  );
}
