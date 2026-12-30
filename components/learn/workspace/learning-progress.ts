import type {
  LearnerCourseSnapshot,
  LearnerProgressCheckpointKind,
} from '@/lib/learning/course-learner-state';
import { orderCourseNotebooks } from '@/lib/learning/course-notebook-order';
import type { StageListItem } from '@/lib/utils/stage-storage';
export const PROGRESS_SELECTION_NOT_STARTED = '__not_started__';
export const PROGRESS_SELECTION_COMPLETED_ALL = '__completed_all__';

export function progressSelectionFromSnapshot(snapshot: LearnerCourseSnapshot | null): string {
  if (!snapshot?.progressKnown) return '';
  if (snapshot.progressCheckpointKind === 'not_started') return PROGRESS_SELECTION_NOT_STARTED;
  if (snapshot.progressCheckpointKind === 'completed_all') return PROGRESS_SELECTION_COMPLETED_ALL;
  return snapshot.progressNotebookId || snapshot.currentNotebook?.id || '';
}

export function orderedCourseNotebooks<
  T extends Pick<StageListItem, 'id' | 'name' | 'createdAt' | 'learningOrder'>,
>(notebooks: T[]): T[] {
  return orderCourseNotebooks(notebooks);
}

export function progressLabelForSelection(selection: string, notebooks: StageListItem[]): string {
  if (selection === PROGRESS_SELECTION_NOT_STARTED) return '还没开始';
  if (selection === PROGRESS_SELECTION_COMPLETED_ALL) return '已学完整门课';
  const notebook = notebooks.find((item) => item.id === selection);
  return notebook ? `正在学习《${notebook.name}》` : '选择学习进度';
}

export function progressCheckpointForSelection(
  selection: string,
): { kind: LearnerProgressCheckpointKind; notebookId?: string } | null {
  if (!selection) return null;
  if (selection === PROGRESS_SELECTION_NOT_STARTED) return { kind: 'not_started' };
  if (selection === PROGRESS_SELECTION_COMPLETED_ALL) return { kind: 'completed_all' };
  return { kind: 'notebook', notebookId: selection };
}
