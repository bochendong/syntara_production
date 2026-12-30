import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { useChatPane } from '../ChatDesk';
import { useCoursePreview } from '../CoursePreview';
import type { WorkspaceAgentAccess } from '../../ai/types';
import { isPlatformCourse } from '../../data/chat-sync';
import { getLocalRepository } from '../../data/repository';

function readAgentAccess(key: string): WorkspaceAgentAccess {
  try {
    return localStorage.getItem(key) === 'read' ? 'read' : 'confirm';
  } catch {
    return 'read';
  }
}

// Document permissions and delayed sync callbacks are isolated by account and course.
export function useCourseDocuments({
  accountId,
  courseId,
  wordScope,
  pane,
  showOnEntry,
}: {
  accountId?: string | null;
  courseId: string;
  wordScope: string;
  pane: ReturnType<typeof useChatPane>;
  showOnEntry: boolean;
}) {
  const [cloud, setCloud] = useState({
    scope: '',
    status: '',
    manage: false,
    teacherHandoutsVisible: false,
  });
  const currentCloud = cloud.scope === wordScope ? cloud : null;
  // Only the initial desktop course entry opens a companion. Closing its tab
  // or returning to a single chat must not recreate the old inline preview.
  const initialCompanion = useRef(showOnEntry && pane && !pane.managed ? pane : null);
  useLayoutEffect(() => {
    const initial = initialCompanion.current;
    initial?.openBeside(initial.key, courseId);
    initialCompanion.current = null;
  }, [courseId]);
  const preview = useCoursePreview(
    pane ? pane.startFiles : showOnEntry,
    currentCloud?.manage || currentCloud?.teacherHandoutsVisible,
    wordScope,
  );
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    let stop: (() => void) | undefined;
    const update = (changes: Partial<typeof cloud>) => {
      if (active)
        setCloud((prev) => ({
          ...(prev.scope === wordScope
            ? prev
            : { scope: wordScope, status: '', manage: false, teacherHandoutsVisible: false }),
          ...changes,
        }));
    };
    void getLocalRepository()
      .then(async (repository) => {
        if (!(await isPlatformCourse(repository, courseId))) return;
        const { enableWorkspaceSync } = await import('../../data/workspace-cloud');
        if (active)
          stop = enableWorkspaceSync(
            wordScope,
            (status) => update({ status }),
            (manage, teacherHandoutsVisible) => update({ manage, teacherHandoutsVisible }),
          );
      })
      .catch(() => update({ status: '文件同步未连接，改动已留在本机。' }));
    return () => {
      active = false;
      stop?.();
    };
  }, [wordScope, accountId, courseId]);
  const activeScope = useRef<string | null>(wordScope);
  useLayoutEffect(() => {
    activeScope.current = wordScope;
    return () => {
      activeScope.current = null;
    };
  }, [wordScope]);
  const accessKey = 'syntara.workspace-agent.v1:' + wordScope;
  const [accessByCourse, setAccessByCourse] = useState<Record<string, WorkspaceAgentAccess>>({});
  const agentAccess = accessByCourse[accessKey] ?? readAgentAccess(accessKey);
  const setAgentAccess = (value: WorkspaceAgentAccess) => {
    setAccessByCourse((prev) => ({ ...prev, [accessKey]: value }));
    try {
      localStorage.setItem(accessKey, value);
    } catch {
      /* Keep the session preference. */
    }
  };
  function onTeacherVisibilityChange(teacherHandoutsVisible: boolean) {
    setCloud((prev) => (prev.scope === wordScope ? { ...prev, teacherHandoutsVisible } : prev));
  }
  return {
    preview,
    currentCloud,
    activeScope,
    agentAccess,
    setAgentAccess,
    onTeacherVisibilityChange,
  };
}
