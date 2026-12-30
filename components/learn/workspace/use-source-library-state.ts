import { useCallback, useRef, useState } from 'react';
import type { SourceLibraryDetailView, SourceLibraryTextState } from './source-uploads';

export function useSourceLibraryState() {
  const sourceUploadPanelOpenRef = useRef(false);
  const [sourceUploadPanelOpen, setSourceUploadPanelOpen] = useState(false);
  const [selectedSourceLibraryTileId, setSelectedSourceLibraryTileId] = useState<string | null>(
    null,
  );

  const [sourceLibraryDetailView, setSourceLibraryDetailView] =
    useState<SourceLibraryDetailView>('image');
  const [sourceLibraryImageExpanded, setSourceLibraryImageExpanded] = useState(false);
  const [sourceLibraryTextCache, setSourceLibraryTextCache] = useState<
    Record<string, SourceLibraryTextState>
  >({});

  const setSourceUploadDialogOpen = useCallback((open: boolean) => {
    sourceUploadPanelOpenRef.current = open;
    setSourceUploadPanelOpen(open);
    if (!open) {
      setSelectedSourceLibraryTileId(null);
      setSourceLibraryDetailView('image');
      setSourceLibraryImageExpanded(false);
    }
  }, []);

  const openSourceUploadPanel = useCallback(() => {
    setSourceUploadDialogOpen(true);
  }, [setSourceUploadDialogOpen]);
  return {
    setSourceUploadDialogOpen,
    setSourceLibraryTextCache,
    sourceUploadPanelOpen,
    sourceUploadPanelOpenRef,
    openSourceUploadPanel,
    selectedSourceLibraryTileId,
    sourceLibraryTextCache,
    setSelectedSourceLibraryTileId,
    sourceLibraryDetailView,
    setSourceLibraryDetailView,
    setSourceLibraryImageExpanded,
    sourceLibraryImageExpanded,
  };
}

export type SourceLibraryState = ReturnType<typeof useSourceLibraryState>;
