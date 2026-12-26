import type { HandoutChoice } from '../HandoutChoiceDialog';
import { loadWorkspaceFile, type WorkspaceRecord } from '../../data/workspace-files';

export type ConversionMode = HandoutChoice | 'light' | 'template';

export function convertible(item: WorkspaceRecord) {
  return !item.templated && (item.kind === 'doc' || item.kind === 'pdf' || item.kind === 'slides');
}

// Only prepare a copy. The caller owns cancellation, UI state and committing the draft.
export async function prepareHandout(
  wordScope: string,
  courseName: string,
  item: WorkspaceRecord,
  mode: ConversionMode,
  job: AbortController | null,
  setProgress: (message: string) => void,
) {
  let file = await loadWorkspaceFile(wordScope, item.id, item.savedAt);
  const ai: import('../../data/handout-ai').OrganizeOptions | undefined = job
    ? {
        signal: job.signal,
        progress: setProgress,
        preserved: 0,
        slides: typeof mode === 'object' && mode.slides,
        request: (await import('../../data/workspace-cloud')).handoutPlanner(wordScope, job.signal),
      }
    : undefined;
  if (item.kind === 'slides') {
    if (!ai) throw Error('请使用 AI 整理讲义。');
    ai.slides = true;
    const { prepareSlides } = await import('../../data/workspace-cloud');
    file = await prepareSlides(wordScope, file, ai);
  }
  const copy =
    item.kind === 'pdf' || item.kind === 'slides'
      ? await (
          await import('../../data/handout-pdf')
        ).convertPdfHandout(file, courseName, setProgress, ai?.slides ? ai : undefined)
      : typeof mode === 'object' && mode.mode === 'rebuild'
        ? file
        : await (
            await import('../../data/handout-template')
          ).templateHandout(
            file,
            courseName,
            mode === 'light' || typeof mode === 'object' ? 'light' : 'template',
          );
  job?.signal.throwIfAborted();
  if (job) {
    await loadWorkspaceFile(wordScope, item.id, item.savedAt);
    job.signal.throwIfAborted();
    setProgress('正在核对讲义正文与公式…');
  }
  if (ai && typeof mode === 'object') {
    const { prepareLesson, serializeBook } = await import('../../data/teaching-paper');
    const request = (await import('../../data/workspace-cloud')).paperPlanner(wordScope, ai.signal);
    const lesson =
      mode.mode === 'rebuild'
        ? await (
            await import('../../data/rebuild-lesson')
          ).rebuildLesson(copy, courseName, ai, request, mode.language, mode.pictures)
        : await prepareLesson(copy, ai.origins, {
            pages: ai.pages,
            figures: ai.figures,
            signal: ai.signal,
            progress: setProgress,
            request,
            faithful: true,
            illustrate: false,
          });
    await loadWorkspaceFile(wordScope, item.id, item.savedAt);
    ai.signal.throwIfAborted();
    setProgress('正在保存 Word 讲义…');

    return {
      file: lesson.file,
      preserved: ai.preserved,
      activities: serializeBook(lesson.book),
      report:
        (mode.mode === 'rebuild'
          ? '内容已重写，请核对新增例题、图中数值和教师解答是否一致。'
          : '') + (lesson.book.report?.checks.join(' ') || ''),
    };
  }
  return { file: copy };
}
