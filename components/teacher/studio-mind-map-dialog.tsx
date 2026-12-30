import type { TeacherStudioContentItem as CourseContentItem } from '@/lib/teacher/online-course-studio';
import { useState, useEffect } from 'react';
import { backendFetch } from '@/lib/utils/backend-api';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function StudioMindMapDialog({
  courseId,
  selectedLibraryResource,
  mindMapOpen,
  setMindMapOpen,
}: {
  courseId: string;
  selectedLibraryResource: CourseContentItem | null;
  mindMapOpen: boolean;
  setMindMapOpen: (open: boolean) => void;
}) {
  const [mindMapImageReloadKey, setMindMapImageReloadKey] = useState(0);
  const selectedMindMapAssetUrl =
    selectedLibraryResource?.mindMap?.imageUrl ||
    (selectedLibraryResource?.type === 'notebook'
      ? `/api/teacher/courses/${encodeURIComponent(courseId)}/notebooks/${encodeURIComponent(selectedLibraryResource.id)}/mind-map`
      : '');
  return (
    <Dialog open={mindMapOpen} onOpenChange={setMindMapOpen}>
      <DialogContent className="flex max-h-[min(820px,90dvh)] max-w-[min(920px,calc(100vw-1.5rem))] flex-col gap-0 overflow-hidden rounded-3xl p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200/80 px-5 py-4 pr-14 dark:border-white/10">
          <DialogTitle className="text-base">思维导图</DialogTitle>
          <DialogDescription>
            {selectedLibraryResource?.title || '笔记本结构预览'}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/80 p-5 dark:bg-slate-950 sm:p-6">
          {mindMapOpen && selectedMindMapAssetUrl ? (
            <MindMapImage
              key={`${selectedMindMapAssetUrl}:${mindMapImageReloadKey}`}
              selectedMindMapAssetUrl={selectedMindMapAssetUrl}
              title={selectedLibraryResource?.title}
              onRetry={() => setMindMapImageReloadKey((key) => key + 1)}
            />
          ) : (
            <div className="grid min-h-64 place-items-center text-sm text-slate-500">
              这本笔记本还没有思维导图。请在对应讲义旁点击“生图”。
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MindMapImage({
  selectedMindMapAssetUrl,
  title,
  onRetry,
}: {
  selectedMindMapAssetUrl: string;
  title?: string;
  onRetry: () => void;
}) {
  const [mindMapImageUrl, setMindMapImageUrl] = useState('');
  const [mindMapImageLoading, setMindMapImageLoading] = useState(true);
  const [mindMapImageError, setMindMapImageError] = useState('');
  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';
    const controller = new AbortController();
    void backendFetch(selectedMindMapAssetUrl, {
      method: 'GET',
      signal: controller.signal,
      timeoutMs: 20_000,
    })
      .then(async (response) => {
        if (response.status === 404) throw new Error('思维导图文件不存在，请重新生成。');
        if (!response.ok) throw new Error(`思维导图读取失败（HTTP ${response.status}）`);
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setMindMapImageUrl(objectUrl);
      })
      .catch((mindMapError) => {
        if (!cancelled) {
          const message = mindMapError instanceof Error ? mindMapError.message : '';
          setMindMapImageError(
            /超时|timeout/i.test(message)
              ? '思维导图读取超时，请重新加载。'
              : message || '思维导图图片读取失败，请重新加载。',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setMindMapImageLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedMindMapAssetUrl]);
  return mindMapImageLoading ? (
    <div className="grid min-h-64 place-items-center text-sm text-slate-500">
      <span className="inline-flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" />
        正在读取思维导图…
      </span>
    </div>
  ) : mindMapImageUrl ? (
    <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-white/5">
      {/* Generated course artifact served through the authenticated teacher API. */}
      <img src={mindMapImageUrl} alt={`${title || '笔记本'}思维导图`} className="h-auto w-full" />
    </div>
  ) : (
    <div className="grid min-h-64 place-items-center text-center text-sm text-rose-600">
      <div>
        <AlertCircle className="mx-auto mb-2 size-5" />
        <p>{mindMapImageError}</p>
        <Button className="mt-4" size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw className="mr-1.5 size-3.5" />
          重新加载
        </Button>
      </div>
    </div>
  );
}
