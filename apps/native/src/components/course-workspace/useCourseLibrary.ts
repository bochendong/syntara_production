import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalCourseSearchResult, LocalNotebook } from '../../domain/models';
import { getLocalRepository } from '../../data/repository';
import { loadNotebookForReading } from '../../data/course-sync';
import { errorMessage } from '../../lib/error-message';
import type { LocalResourceDocument } from '../LocalResourceViewer';
import type { Preview } from '../CoursePreview';

export function useCourseLibrary({
  courseId,
  notebooks,
  openNote,
  closePanel,
  setError,
}: {
  courseId: string;
  notebooks: LocalNotebook[];
  openNote: Preview['openNote'];
  closePanel: () => void;
  setError: (text: string | null) => void;
}) {
  const [resourceBusy, setResourceBusy] = useState(false);
  const [resource, setResource] = useState<LocalResourceDocument | null>(null);
  const notebookLoadRequestRef = useRef(0);
  const [librarySearchQuery, setLibrarySearchQuery] = useState('');
  const [librarySearchResults, setLibrarySearchResults] = useState<LocalCourseSearchResult[]>([]);
  const [librarySearchBusy, setLibrarySearchBusy] = useState(false);
  useEffect(() => {
    const query = librarySearchQuery.trim();
    if (!query) {
      setLibrarySearchResults([]);
      setLibrarySearchBusy(false);
      return;
    }
    let cancelled = false;
    setLibrarySearchBusy(true);
    const timer = window.setTimeout(() => {
      void getLocalRepository()
        .then((repository) => repository.searchCourse(courseId, query))
        .then((results) => {
          if (!cancelled) setLibrarySearchResults(results);
        })
        .catch((cause) => {
          if (!cancelled) setError(errorMessage(cause));
        })
        .finally(() => {
          if (!cancelled) setLibrarySearchBusy(false);
        });
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [librarySearchQuery, courseId, setError]);

  const openNotebook = useCallback(
    async (notebook: LocalNotebook) => {
      const requestId = ++notebookLoadRequestRef.current;
      setResourceBusy(true);
      setError(null);
      try {
        const repository = await getLocalRepository();
        const document = await loadNotebookForReading(repository, notebook.id);
        if (!document) throw new Error('本地找不到这个笔记本。');
        if (requestId !== notebookLoadRequestRef.current) return;
        setResource({ kind: 'notebook', document });
        closePanel();
      } catch (cause) {
        if (requestId === notebookLoadRequestRef.current) setError(errorMessage(cause));
      } finally {
        if (requestId === notebookLoadRequestRef.current) setResourceBusy(false);
      }
    },
    [closePanel, setError],
  );

  const openNotebookById = useCallback(
    (notebookId: string, chunkId?: string) => {
      const notebook = notebooks.find(({ id }) => id === notebookId);
      if (notebook) openNote(notebook, chunkId ? { chunkId } : undefined);
    },
    [openNote, notebooks],
  );
  return {
    resourceBusy,
    resource,
    closeResource: () => setResource(null),
    openNotebook,
    openNotebookById,
    librarySearchQuery,
    setLibrarySearchQuery,
    librarySearchResults,
    librarySearchBusy,
  };
}
