import { useState, useEffect, useMemo } from 'react';
import {
  type TeacherStudioContentItem as CourseContentItem,
  type TeacherStudioSourcePreview,
  getOnlineTeacherSourcePreview,
} from '@/lib/teacher/online-course-studio';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, Loader2, AlertCircle } from 'lucide-react';
import Image from 'next/image';
import { MessageResponse } from '@/components/ai-elements/message';

export function useStudioSourcePreview(teacherId: string) {
  const [previewSource, setPreviewSource] = useState<CourseContentItem | null>(null);
  const [sourcePreview, setSourcePreview] = useState<TeacherStudioSourcePreview | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState('');
  const [sourcePreviewLoading, setSourcePreviewLoading] = useState(false);
  const [sourcePreviewError, setSourcePreviewError] = useState('');

  const closeSourcePreview = () => {
    setPreviewSource(null);
    setSourcePreview(null);
    setSourcePreviewError('');
    setSourcePreviewLoading(false);
  };

  const handlePreviewSource = async (source: CourseContentItem) => {
    if (!teacherId) return;
    setPreviewSource(source);
    setSourcePreview(null);
    setSourcePreviewError('');
    setSourcePreviewLoading(true);
    try {
      const preview = await getOnlineTeacherSourcePreview(source);
      setSourcePreview(preview);
    } catch (previewError) {
      setSourcePreviewError(
        previewError instanceof Error ? previewError.message : '源文件预览读取失败',
      );
    } finally {
      setSourcePreviewLoading(false);
    }
  };

  const downloadSourcePreview = () => {
    if (!sourcePreview) return;
    const url = URL.createObjectURL(sourcePreview.downloadBlob || sourcePreview.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = sourcePreview.fileName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  useEffect(() => {
    if (sourcePreview?.kind !== 'pdf' && sourcePreview?.kind !== 'image') {
      setSourcePreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(sourcePreview.blob);
    setSourcePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [sourcePreview]);
  return {
    previewSource,
    closeSourcePreview,
    handlePreviewSource,
    dialog: {
      previewSource,
      closeSourcePreview,
      sourcePreview,
      downloadSourcePreview,
      sourcePreviewLoading,
      sourcePreviewError,
      sourcePreviewUrl,
    },
  };
}

export function StudioSourcePreviewDialog({
  previewSource,
  closeSourcePreview,
  sourcePreview,
  downloadSourcePreview,
  sourcePreviewLoading,
  sourcePreviewError,
  sourcePreviewUrl,
}: ReturnType<typeof useStudioSourcePreview>['dialog']) {
  return (
    <Dialog open={Boolean(previewSource)} onOpenChange={(open) => !open && closeSourcePreview()}>
      <DialogContent className="h-[min(860px,92dvh)] max-h-[92dvh] max-w-[min(1180px,calc(100vw-1.5rem))] gap-0 rounded-3xl p-0">
        <DialogHeader className="shrink-0 border-b border-slate-200/80 px-5 py-4 pr-14 dark:border-white/10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <DialogTitle className="truncate pr-2 text-base">
                {previewSource?.title || '源文件预览'}
              </DialogTitle>
              <DialogDescription className="mt-1">
                在线预览
                {sourcePreview
                  ? ` · ${sourcePreview.mimeType || '未知类型'} · ${formatFileSize(sourcePreview.size)}`
                  : ''}
              </DialogDescription>
            </div>
            {sourcePreview ? (
              <Button
                size="sm"
                variant="outline"
                className="mr-0 w-fit shrink-0 sm:mr-8"
                onClick={downloadSourcePreview}
              >
                <Download className="mr-1.5 size-3.5" />
                下载原文件
              </Button>
            ) : null}
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-hidden bg-slate-100/70 dark:bg-slate-900/70">
          {sourcePreviewLoading ? (
            <div className="grid h-full min-h-64 place-items-center text-sm text-slate-500">
              <span className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" />
                正在读取源文件…
              </span>
            </div>
          ) : sourcePreviewError ? (
            <div className="grid h-full min-h-64 place-items-center p-6">
              <div className="max-w-md rounded-2xl border border-amber-200 bg-white p-5 text-center dark:border-amber-400/20 dark:bg-white/5">
                <AlertCircle className="mx-auto size-7 text-amber-500" />
                <p className="mt-3 text-sm font-semibold">暂时无法在线预览</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">{sourcePreviewError}</p>
              </div>
            </div>
          ) : sourcePreview?.kind === 'pdf' && sourcePreviewUrl ? (
            <iframe
              title={`${sourcePreview.fileName} 在线预览`}
              src={sourcePreviewUrl}
              className="h-full min-h-64 w-full border-0 bg-white"
            />
          ) : sourcePreview?.kind === 'image' && sourcePreviewUrl ? (
            <div className="relative h-full min-h-64 w-full">
              <Image
                src={sourcePreviewUrl}
                alt={sourcePreview.fileName}
                fill
                unoptimized
                className="object-contain p-5"
              />
            </div>
          ) : sourcePreview?.kind === 'markdown' ? (
            <div className="h-full overflow-y-auto p-4 sm:p-7">
              <article className="mx-auto max-w-4xl rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-950 sm:p-8">
                <MessageResponse className="text-sm leading-7">
                  {sourcePreview.text || '该文件没有可预览的文本。'}
                </MessageResponse>
              </article>
            </div>
          ) : sourcePreview ? (
            <div className="h-full overflow-y-auto p-4 sm:p-7">
              <article className="mx-auto max-w-4xl rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-950 sm:p-8">
                {sourcePreview.kind === 'office' ? (
                  <p className="mb-4 text-xs font-semibold text-slate-400">
                    文档文本预览
                    {sourcePreview.pageCount ? ` · ${sourcePreview.pageCount} 页` : ''}
                  </p>
                ) : null}
                <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-700 dark:text-slate-200">
                  {sourcePreview.text || '该文件没有可预览的文本。'}
                </pre>
              </article>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function useNotebookFallback(
  courseId: string,
  teacherId: string,
  selectedLibraryResource: CourseContentItem | null,
  selectedNotebookSource: CourseContentItem | null,
) {
  // A refresh can replace the source for the same notebook. Only display its own response.
  const request = useMemo(
    () =>
      teacherId &&
      selectedLibraryResource?.type === 'notebook' &&
      !selectedLibraryResource.notebookSections?.length &&
      selectedNotebookSource
        ? { courseId, notebook: selectedLibraryResource, source: selectedNotebookSource }
        : null,
    [courseId, teacherId, selectedLibraryResource, selectedNotebookSource],
  );
  const [result, setResult] = useState<{
    request: NonNullable<typeof request>;
    text: string;
    error: string;
  } | null>(null);
  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    void getOnlineTeacherSourcePreview(request.source)
      .then((preview) => {
        if (cancelled) return;
        const text = preview.text?.trim() || '';
        setResult({ request, text, error: text ? '' : '关联源文件暂时没有可读取的文本。' });
      })
      .catch((previewError) => {
        if (cancelled) return;
        setResult({
          request,
          text: '',
          error: previewError instanceof Error ? previewError.message : '关联源文件读取失败',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [request]);

  const current = result?.request === request ? result : null;
  return {
    notebookFallbackText: current?.text ?? '',
    notebookFallbackError: current?.error ?? '',
    notebookFallbackLoading: Boolean(request && !current),
  };
}
