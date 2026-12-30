import type { Dispatch, SetStateAction } from 'react';
import { CheckCircle2, Loader2, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  SYNTARA_ACTION_DIALOG_CONTENT_CLASS,
  SYNTARA_DIALOG_HEADER_CLASS,
} from '@/components/ui/syntara-dialog-style';
import { cn } from '@/lib/utils';
import type { CourseSourceUploadRecord } from '@/lib/utils/course-source-upload-api';
import type { CourseRecord } from '@/lib/utils/database';
import { resourceCountText, type ResourceLoadState } from './course-resources';
import { rightRailRowClassName } from './workspace-styles';

type CoursePublishDialogProps = {
  publishDialogOpen: boolean;
  setPublishDialogOpen: Dispatch<SetStateAction<boolean>>;
  activeCourse: CourseRecord | null;
  sourcesLoadState: ResourceLoadState;
  activeCourseSourceUploads: CourseSourceUploadRecord[];
  problemsLoadState: ResourceLoadState;
  publishableProblemCount: number;
  publishableMemoryCount: number | null;
  coursePublishBlockReason: string | null;
  publishingCourse: boolean;
  handlePublishActiveCourse: () => Promise<void>;
};

export function CoursePublishDialog({
  publishDialogOpen,
  setPublishDialogOpen,
  activeCourse,
  sourcesLoadState,
  activeCourseSourceUploads,
  problemsLoadState,
  publishableProblemCount,
  publishableMemoryCount,
  coursePublishBlockReason,
  publishingCourse,
  handlePublishActiveCourse,
}: CoursePublishDialogProps) {
  return (
    <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
      <DialogContent className={cn(SYNTARA_ACTION_DIALOG_CONTENT_CLASS, 'max-w-[520px] gap-0 p-0')}>
        <DialogHeader className={SYNTARA_DIALOG_HEADER_CLASS}>
          <DialogTitle className="text-base">
            {activeCourse?.listedInCourseStore ? '更新课程发布' : '发布到课程商城'}
          </DialogTitle>
          <DialogDescription className="leading-5">
            共享你的课程，让其他同学加入学习；有人加入付费课程时，你可以获得额度。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4">
          <div className="grid grid-cols-3 gap-2">
            <div className={cn(rightRailRowClassName, 'text-center')}>
              <p className="text-lg font-semibold text-foreground">
                {resourceCountText(sourcesLoadState, activeCourseSourceUploads.length)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">原始讲义</p>
            </div>
            <div className={cn(rightRailRowClassName, 'text-center')}>
              <p className="text-lg font-semibold text-foreground">
                {resourceCountText(problemsLoadState, publishableProblemCount)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">已发布题目</p>
            </div>
            <div className={cn(rightRailRowClassName, 'text-center')}>
              <p className="text-lg font-semibold text-foreground">
                {publishableMemoryCount ?? '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">公开记忆</p>
            </div>
          </div>

          <div className="space-y-2">
            {[
              '不会发布你的私人学习状态、私人记忆或聊天记录。',
              '不会上传 PDF、图片等源文件；源文件只留在你的原始讲义库里。',
              '会同步课程信息、原始讲义的整理文本、已发布题库，以及课程回复题目需要用到的公开记忆。',
            ].map((item) => (
              <div key={item} className="flex gap-2 text-sm leading-5 text-slate-600">
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-emerald-600"
                  strokeWidth={1.9}
                />
                <span>{item}</span>
              </div>
            ))}
          </div>

          {coursePublishBlockReason ? (
            <div className="rounded-[16px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800 dark:border-amber-300/20 dark:bg-amber-400/10 dark:text-amber-100">
              {coursePublishBlockReason}
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-full px-4 text-sm"
            onClick={() => setPublishDialogOpen(false)}
            disabled={publishingCourse}
          >
            取消
          </Button>
          <Button
            type="button"
            className="h-9 rounded-full px-4 text-sm"
            onClick={() => void handlePublishActiveCourse()}
            disabled={publishingCourse || Boolean(coursePublishBlockReason)}
          >
            {publishingCourse ? (
              <Loader2 className="size-4 animate-spin" strokeWidth={1.8} />
            ) : (
              <ShoppingBag className="size-4" strokeWidth={1.8} />
            )}
            {activeCourse?.listedInCourseStore ? '更新发布' : '确认发布'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
