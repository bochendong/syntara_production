import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  COURSE_AVATAR_PRESETS,
  readStoredCourseAvatarId,
  writeStoredCourseAvatarId,
} from '../../assets';
import type { LocalCourseWorkspace } from '../../domain/models';
import { getLocalRepository } from '../../data/repository';
import { errorMessage } from '../../lib/error-message';
import type { CourseTool } from './CourseToolsPanel';
import type { CourseConversation } from './useCourseConversation';

export function useCourseSettingsDraft({
  course,
  activeTool,
  busy,
  setBusy,
  setNotice,
  setError,
  onWorkspaceChanged,
}: Pick<CourseConversation, 'busy' | 'setBusy'> & {
  course: LocalCourseWorkspace['course'];
  activeTool: CourseTool;
  setNotice: (text: string) => void;
  setError: (text: string | null) => void;
  onWorkspaceChanged: () => Promise<void>;
}) {
  const [courseNameDraft, setCourseNameDraft] = useState(course.name);
  const [courseCodeDraft, setCourseCodeDraft] = useState(course.courseCode || '');
  const [courseDescriptionDraft, setCourseDescriptionDraft] = useState(course.description);
  const [courseAvatarIdDraft, setCourseAvatarIdDraft] = useState<string | null>(() =>
    readStoredCourseAvatarId(course.id),
  );
  const [avatarDialog, setAvatarDialog] = useState<'draft' | 'workspace' | null>(null);
  const [avatarPickerId, setAvatarPickerId] = useState<string | null>(() =>
    readStoredCourseAvatarId(course.id),
  );
  const [avatarPickerPage, setAvatarPickerPage] = useState(0);

  useEffect(() => {
    if (activeTool !== 'settings') return;
    setCourseNameDraft(course.name);
    setCourseCodeDraft(course.courseCode || '');
    setCourseDescriptionDraft(course.description);
    setCourseAvatarIdDraft(readStoredCourseAvatarId(course.id));
  }, [activeTool, course.courseCode, course.description, course.id, course.name]);

  const avatarPageSize = 21;
  const avatarPageCount = Math.max(1, Math.ceil(COURSE_AVATAR_PRESETS.length / avatarPageSize));
  const avatarPresetsOnPage = useMemo(() => {
    const start = avatarPickerPage * avatarPageSize;
    return COURSE_AVATAR_PRESETS.slice(start, start + avatarPageSize);
  }, [avatarPickerPage]);

  const openAvatarPicker = useCallback(
    (mode: 'draft' | 'workspace' = 'draft') => {
      setAvatarPickerId(
        mode === 'workspace' ? readStoredCourseAvatarId(course.id) : courseAvatarIdDraft,
      );
      setAvatarPickerPage(0);
      setAvatarDialog(mode);
    },
    [courseAvatarIdDraft, course.id],
  );

  const confirmAvatarPicker = useCallback(() => {
    if (avatarDialog === 'workspace') writeStoredCourseAvatarId(course.id, avatarPickerId);
    setCourseAvatarIdDraft(avatarPickerId);
    setAvatarDialog(null);
  }, [avatarPickerId, avatarDialog, course.id]);

  const saveCourseSettings = useCallback(async () => {
    if (!courseNameDraft.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const repository = await getLocalRepository();
      await repository.updateCourse({
        id: course.id,
        name: courseNameDraft,
        description: courseDescriptionDraft,
        courseCode: courseCodeDraft || null,
      });
      writeStoredCourseAvatarId(course.id, courseAvatarIdDraft);
      await onWorkspaceChanged();
      setNotice('课程信息已更新，并保存在当前设备。');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    courseAvatarIdDraft,
    setBusy,
    setError,
    setNotice,
    courseCodeDraft,
    courseDescriptionDraft,
    courseNameDraft,
    onWorkspaceChanged,
    course.id,
  ]);

  return {
    openAvatarPicker,
    closeAvatarPicker: () => setAvatarDialog(null),
    picker: avatarDialog
      ? {
          mode: avatarDialog,
          courseId: course.id,
          courseCode: courseCodeDraft || course.courseCode,
          avatarPickerId,
          setAvatarPickerId,
          avatarPickerPage,
          setAvatarPickerPage,
          avatarPageCount,
          avatarPresetsOnPage,
          confirmAvatarPicker,
        }
      : null,
    fields: {
      courseNameDraft,
      courseCodeDraft,
      courseDescriptionDraft,
      courseAvatarIdDraft,
      onCourseNameDraftChange: setCourseNameDraft,
      onCourseCodeDraftChange: setCourseCodeDraft,
      onCourseDescriptionDraftChange: setCourseDescriptionDraft,
      onOpenAvatarPicker: openAvatarPicker,
      onSaveCourseSettings: () => void saveCourseSettings(),
      courseSettingsBusy: busy,
    },
  };
}
