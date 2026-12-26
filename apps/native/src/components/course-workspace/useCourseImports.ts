import { useActiveCourseId } from './useActiveCourseId';
import { materialText, officeKind } from '../../data/course-material-text';
import { saveSyncedCourseEvents } from '../../data/calendar-sync';
import { useState, type ChangeEvent } from 'react';
import type { CourseMaterialKind } from '../CourseMaterialsPage';
import { parseSyllabusDocument, type SupportedAiModel } from '../../data/ai-client';
import { uploadNativeMaterial } from '../../data/platform-api-client';
import { isPlatformCourse } from '../../data/chat-sync';
import { syncCourseData } from '../../data/course-sync';
import { getLocalRepository } from '../../data/repository';
import type { LocalCourseEvent } from '../../domain/learning-experiences';
import type { LocalCourseWorkspace } from '../../domain/models';
import { errorMessage } from '../../lib/error-message';
import {
  extractSyllabusSchedule,
  newSyllabusEvents,
  parsedSyllabusMarkdown,
  parsedSyllabusSchedule,
} from '../../lib/course-schedule';

const MAX_TEXT_BYTES = 512 * 1024;
const MAX_LOCAL_FILES = 4;
const MAX_SYLLABUS_DOCUMENT_BYTES = 20 * 1024 * 1024;
const MAX_SYLLABUS_IMAGE_BYTES = 12 * 1024 * 1024;
function isSupportedTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  return /\.(md|markdown|csv|json|txt|ts|tsx|js|jsx|py|html|css)$/i.test(file.name);
}

function isSupportedSyllabusImage(file: File): boolean {
  return (
    ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) ||
    /\.(png|jpe?g|webp|gif)$/i.test(file.name)
  );
}

function isSupportedSyllabusDocument(file: File): boolean {
  if (isSupportedTextFile(file)) return true;
  if (isSupportedSyllabusImage(file)) return true;
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('无法读取上传文件。'));
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : '';
      const separator = value.indexOf(',');
      if (separator < 0) {
        reject(new Error('上传文件没有生成有效的 Base64 数据。'));
        return;
      }
      resolve(value.slice(separator + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function useCourseImports({
  course,
  aiModel,
  syllabusAvailable,
  unavailableMessage,
  setError,
  setNotice,
  onScheduleImported,
  onWorkspaceChanged,
}: {
  course: LocalCourseWorkspace['course'];
  aiModel: SupportedAiModel;
  syllabusAvailable: boolean;
  unavailableMessage: string;
  setError: (message: string | null) => void;
  setNotice: (message: string | null) => void;
  onScheduleImported: (events: LocalCourseEvent[]) => void;
  onWorkspaceChanged: () => Promise<void>;
}) {
  const [syllabusBusy, setSyllabusBusy] = useState(false);
  const courseId = course.id;
  const activeCourseIdRef = useActiveCourseId(courseId);

  async function importSyllabus(file: File) {
    setError(null);
    setNotice(null);
    if (!isSupportedSyllabusDocument(file)) {
      throw new Error(
        `“${file.name}”格式不支持；syllabus 当前支持 TXT、Markdown、CSV、PDF、PNG、JPG、WEBP 和 GIF。`,
      );
    }
    const maxBytes = isSupportedSyllabusImage(file)
      ? MAX_SYLLABUS_IMAGE_BYTES
      : MAX_SYLLABUS_DOCUMENT_BYTES;
    if (file.size > maxBytes) {
      throw new Error(`“${file.name}”超过 ${maxBytes / 1024 / 1024} MB，请压缩或拆分后再添加。`);
    }
    const repository = await getLocalRepository();
    let text: string;
    let events: LocalCourseEvent[];
    let warning = '';
    if (isSupportedTextFile(file)) {
      text = await file.text();
      events = extractSyllabusSchedule(text, courseId);
    } else {
      const parsed = await parseSyllabusDocument({
        courseName: course.name,
        courseDescription: course.description,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: await fileToBase64(file),
        model: aiModel,
      });
      text = parsedSyllabusMarkdown(file.name, parsed);
      events = parsedSyllabusSchedule(parsed, courseId);
      if (parsed.warnings.length) warning = ' ' + parsed.warnings[0];
    }
    await repository.importTextMaterial({ courseId, name: file.name, text, source: 'syllabus' });
    const unique = newSyllabusEvents(await repository.listCourseEvents(courseId), events);
    if (unique.length) await saveSyncedCourseEvents(repository, unique);
    if (activeCourseIdRef.current !== courseId) return;
    onScheduleImported(unique);
    setNotice(
      (unique.length
        ? `syllabus 已保存到本机资料库，并识别出 ${unique.length} 项日期。`
        : 'syllabus 已保存到本机资料库，但没有识别到可确认的日期。') + warning,
    );
    await onWorkspaceChanged();
  }

  function handleSyllabusSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || syllabusBusy) return;
    if (!isSupportedTextFile(file) && !syllabusAvailable) {
      setError(unavailableMessage || 'PDF / 图片 syllabus 需要平台 AI；也可改用 TXT 或 Markdown。');
      return;
    }
    setSyllabusBusy(true);
    void importSyllabus(file)
      .catch((cause) => {
        if (activeCourseIdRef.current === courseId) setError(errorMessage(cause));
      })
      .finally(() => setSyllabusBusy(false));
  }

  // The tools panel imports directly into local storage. Only the materials page publishes to the account.
  function handleLocalFiles(kind: CourseMaterialKind, event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []).slice(0, MAX_LOCAL_FILES);
    event.target.value = '';
    if (!files.length) return;
    setError(null);
    setNotice(null);
    void (async () => {
      const repository = await getLocalRepository();
      let count = 0;
      for (const file of files) {
        const message = materialValidationError(kind, file, 'tools');
        if (message) {
          if (activeCourseIdRef.current === courseId) setError(`“${file.name}”${message}`);
          continue;
        }
        const input = {
          courseId,
          name: file.name,
          text: kind === 'notes' ? await materialText(file) : await file.text(),
        };
        if (kind === 'notes') await repository.importTextMaterial({ ...input, source: 'notes' });
        else await repository.importTextProblem(input);
        count++;
      }
      if (!count || activeCourseIdRef.current !== courseId) return;
      setNotice(
        kind === 'notes'
          ? `已上传 ${count} 份本机笔记，可在笔记本库中查看。`
          : `已上传 ${count} 道本机题目，可在题库中查看。`,
      );
      await onWorkspaceChanged();
    })().catch((cause) => {
      if (activeCourseIdRef.current === courseId) setError(errorMessage(cause));
    });
  }

  /**
   * 资料页一次导入一个文件，失败时抛出原因，由资料页显示在队列里。
   * 账号课程先写进账号再同步回本机，网页和其他设备都能看到；本机课程只存本机。
   */
  const importMaterialFile = async (kind: CourseMaterialKind, file: File) => {
    const message = materialValidationError(kind, file, 'materials');
    if (message) throw new Error(message);
    const repository = await getLocalRepository();
    const input = {
      courseId,
      name: file.name,
      text: await materialText(file),
    };
    if (await isPlatformCourse(repository, input.courseId)) {
      await uploadNativeMaterial({ ...input, kind, clientId: crypto.randomUUID() });
      await syncCourseData(repository, input.courseId);
      return;
    }
    if (kind === 'notes') await repository.importTextMaterial({ ...input, source: 'notes' });
    else await repository.importTextProblem(input);
  };

  return {
    importMaterialFile,
    handleSyllabusSelection,
    syllabusBusy,
    handleProblemUploadSelection: (event: ChangeEvent<HTMLInputElement>) =>
      handleLocalFiles('problems', event),
    handleNoteUploadSelection: (event: ChangeEvent<HTMLInputElement>) =>
      handleLocalFiles('notes', event),
  };
}

function materialValidationError(
  kind: CourseMaterialKind,
  file: File,
  source: 'materials' | 'tools',
) {
  const office = officeKind(file);
  if (!(kind === 'notes' && office) && !isSupportedTextFile(file)) {
    if (source === 'materials') return '暂不支持这种格式';
    return kind === 'notes'
      ? '暂不支持；笔记上传当前支持 Word、PPT、TXT、Markdown、CSV、JSON 和代码文本。'
      : '暂不支持；题目上传当前支持 TXT、Markdown、CSV、JSON 和代码文本。';
  }
  if ((!office || (source === 'tools' && kind === 'problems')) && file.size > MAX_TEXT_BYTES)
    return '超过 ' + MAX_TEXT_BYTES / 1024 + ' KB' + (source === 'materials' ? '' : '。');
  return null;
}
