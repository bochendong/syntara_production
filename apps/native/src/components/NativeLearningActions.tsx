import {
  Brain,
  Check,
  ChevronRight,
  NotebookPen,
  CalendarPlus2,
  CheckCircle2,
  CircleHelp,
  FileQuestion,
  FolderInput,
  Globe2,
  Image,
  Presentation,
  Search,
  Sparkles,
  TriangleAlert,
  Undo2,
} from 'lucide-react';

import type { NativeLearningAction, NativeLearningActionKind } from '../domain/teaching';
import { learningActionMarbles } from '../lib/learning-action-marbles';
import { GlassSpinner } from './GlassLoadMore';
import { FileVisual } from './FileVisual';
import { organizationPreview } from '../ai/workspace-organize';
import { fileChangePreview } from '../ai/workspace-edit';

const ACTION_PRESENTATION: Record<
  NativeLearningActionKind,
  {
    verb: string;
    /** 手机上按钮只放两个字。 */
    short: string;
    Icon: typeof Sparkles;
  }
> = {
  'calendar.propose_add': { verb: '确认添加', short: '添加', Icon: CalendarPlus2 },
  'calendar.propose_update': { verb: '确认修改', short: '修改', Icon: CalendarPlus2 },
  'calendar.propose_delete': { verb: '确认删除', short: '删除', Icon: CalendarPlus2 },
  'calendar.search': { verb: '查看日历', short: '查看', Icon: Search },
  'calendar.start_recent': { verb: '查看最近安排', short: '查看', Icon: CalendarPlus2 },
  'memory.search': { verb: '查看记忆依据', short: '查看', Icon: Brain },
  'web.search': { verb: '查看检索依据', short: '查看', Icon: Globe2 },
  'review_mode.request_choice': { verb: '选择复习方式', short: '选择', Icon: CircleHelp },
  'learner_progress.request_confirmation': {
    verb: '确认学习状态',
    short: '确认',
    Icon: CheckCircle2,
  },
  'practice.propose_generation': { verb: '开始针对练习', short: '开始', Icon: FileQuestion },
  'classroom.propose_temporary_explanation': {
    verb: '生成课堂讲解',
    short: '生成',
    Icon: Presentation,
  },
  'image.propose_generation': { verb: '生成讲解图片', short: '生成', Icon: Image },
  'note.propose_write': { verb: '确认写入笔记', short: '确认写入', Icon: NotebookPen },
  'workspace.propose_move': { verb: '确认移动', short: '移动', Icon: FolderInput },
  'workspace.propose_edit': { verb: '确认修改', short: '确认修改', Icon: NotebookPen },
  'memory.propose_write': { verb: '确认写入记忆', short: '记住', Icon: Brain },
};

function actionState(action: NativeLearningAction, busy: boolean, compact: boolean) {
  if (busy)
    return {
      label: compact ? '' : '处理中…',
      Icon: GlassSpinner as unknown as typeof Sparkles,
      className: 'is-running',
    };
  if (action.status === 'completed') {
    if (action.kind === 'practice.propose_generation')
      return { label: '打开', Icon: FileQuestion, className: '' };
    return { label: compact ? '完成' : '已完成', Icon: CheckCircle2, className: 'is-completed' };
  }
  if (action.kind === 'practice.propose_generation')
    return { label: '打开', Icon: FileQuestion, className: '' };
  if (action.status === 'failed') {
    return { label: '重试', Icon: TriangleAlert, className: 'is-failed' };
  }
  return {
    label: compact ? ACTION_PRESENTATION[action.kind].short : ACTION_PRESENTATION[action.kind].verb,
    Icon: ACTION_PRESENTATION[action.kind].Icon,
    className: '',
  };
}

export function NativeLearningActions({
  actions,
  busyActionId = null,
  compact = false,
  onExecute,
  onViewMemory,
  onUndo,
}: {
  actions: NativeLearningAction[];
  busyActionId?: string | null;
  /** 手机：去掉说明文字，只留一行标题和一个短按钮。 */
  compact?: boolean;
  onExecute: (action: NativeLearningAction) => void;
  onViewMemory?: (memoryId: string) => void;
  onUndo?: (action: NativeLearningAction) => void;
}) {
  const visibleActions = actions.filter((action) => action.status !== 'cancelled');
  if (!visibleActions.length) return null;

  return (
    <section
      className={`native-learning-actions${compact ? ' is-compact' : ''}`}
      aria-label="Agent 建议的下一步"
    >
      {compact ? null : (
        <header>
          <span>
            <Sparkles size={12} />
            建议的下一步
          </span>
          <small>写入本机前会明确确认</small>
        </header>
      )}
      <div>
        {visibleActions.map((action) => {
          const busy = busyActionId === action.id;
          const canUndo =
            onUndo &&
            action.status === 'completed' &&
            action.result?.output?.undoable === true &&
            !action.result.output.undone;
          const edit =
            action.kind === 'workspace.propose_edit' ? fileChangePreview(action.payload) : null;
          const state =
            canUndo && !busy
              ? { label: '撤销', Icon: Undo2, className: 'is-undo' }
              : actionState(action, busy, compact);
          const disabled =
            busy ||
            (action.kind === 'workspace.propose_edit' && !edit) ||
            (!canUndo &&
              action.status === 'completed' &&
              action.kind !== 'practice.propose_generation');
          const PresentationIcon = ACTION_PRESENTATION[action.kind].Icon;
          if (action.kind === 'memory.propose_write') {
            const saved = action.status === 'completed';
            const memoryId = action.result?.output?.memoryId;
            const view =
              saved && typeof memoryId === 'string' && onViewMemory
                ? () => onViewMemory(memoryId)
                : undefined;
            return (
              <article
                key={action.id}
                data-learning-action-id={action.id}
                className="memory-action"
              >
                <FileVisual kind="memory" name={action.label} />
                <span>
                  <strong title={action.label}>{action.label}</strong>
                </span>
                <button
                  type="button"
                  disabled={busy || (saved && !view)}
                  className={saved ? 'is-completed' : state.className}
                  title={view ? '在工作空间查看记忆' : undefined}
                  onClick={saved ? view : () => onExecute(action)}
                >
                  {busy ? (
                    '保存中…'
                  ) : saved ? (
                    <>
                      <Check size={14} aria-hidden />
                      已记住{view && <ChevronRight size={13} aria-hidden />}
                    </>
                  ) : (
                    state.label
                  )}
                </button>
              </article>
            );
          }
          return (
            <article key={action.id} data-learning-action-id={action.id}>
              <span className={`native-learning-action-icon${compact ? ' has-learning-mark' : ''}`}>
                {compact ? (
                  <img
                    src={learningActionMarbles[action.kind]}
                    alt=""
                    className="learning-confirmation-mark"
                  />
                ) : (
                  <PresentationIcon size={15} />
                )}
              </span>
              <span>
                <strong>{action.label}</strong>
                {edit ? (
                  <details className="workspace-note-preview" open={action.status !== 'completed'}>
                    <summary>{edit.path}</summary>
                    <div className="workspace-diff">
                      <del>
                        <b>修改前</b>
                        {'name' in edit.change ? edit.name : edit.change.original}
                      </del>
                      <ins>
                        <b>修改后</b>
                        {'name' in edit.change ? edit.change.name : edit.change.replacement}
                      </ins>
                    </div>
                  </details>
                ) : action.kind === 'workspace.propose_move' ? (
                  <details className="workspace-note-preview" open={action.status !== 'completed'}>
                    <summary>移动清单（自动创建缺少的文件夹）</summary>
                    {organizationPreview(action.payload)}
                  </details>
                ) : action.kind === 'note.propose_write' &&
                  typeof action.payload?.text === 'string' ? (
                  <details className="workspace-note-preview">
                    <summary>预览写入内容</summary>
                    {action.payload.text}
                  </details>
                ) : compact ? null : (
                  <small>{action.summary ?? '你确认后，Agent 才会执行这项操作。'}</small>
                )}
              </span>
              <button
                type="button"
                className={state.className}
                disabled={disabled}
                onClick={() => (canUndo ? onUndo?.(action) : onExecute(action))}
              >
                {compact && !busy ? null : (
                  <state.Icon size={12} className={busy ? 'spin-icon' : undefined} />
                )}
                {action.result?.output?.undone ? '已撤销' : state.label}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
