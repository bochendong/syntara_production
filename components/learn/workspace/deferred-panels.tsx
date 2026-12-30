import { Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import type { ComponentProps } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { SYNTARA_ACTION_DIALOG_CONTENT_CLASS } from '@/components/ui/syntara-dialog-style';
import { cn } from '@/lib/utils';

function LearnDeferredPanelLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid h-full min-h-40 place-items-center text-sm text-muted-foreground"
    >
      <span className="inline-flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {label}
      </span>
    </div>
  );
}

function LearnDeferredDialogLoading({ label }: { label: string }) {
  return (
    <Dialog open>
      <DialogContent
        className={cn(SYNTARA_ACTION_DIALOG_CONTENT_CLASS, 'max-w-sm gap-0 p-0')}
        showCloseButton={false}
      >
        <LearnDeferredPanelLoading label={label} />
      </DialogContent>
    </Dialog>
  );
}

export const CourseProblemBankView = dynamic(
  () =>
    import('@/components/problem-bank/course-problem-bank-view').then(
      (module) => module.CourseProblemBankView,
    ),
  {
    loading: () => <LearnDeferredPanelLoading label="正在打开题库…" />,
  },
);
export const CourseMaterialsPanel = dynamic(
  () =>
    import('@/components/courses/course-materials-panel').then(
      (module) => module.CourseMaterialsPanel,
    ),
  {
    loading: () => <LearnDeferredPanelLoading label="正在打开课程文件…" />,
  },
);
export const CourseLearningProgressPanel = dynamic(
  () =>
    import('@/components/learn/course-learning-progress-panel').then(
      (module) => module.CourseLearningProgressPanel,
    ),
  {
    loading: () => <LearnDeferredPanelLoading label="正在加载学习进度…" />,
  },
);
export const StudentNotebookDialog = dynamic(
  () =>
    import('@/components/student/student-notebook-dialog').then(
      (module) => module.StudentNotebookDialog,
    ),
  { ssr: false },
);

const DeferredCreateCourseDialog = dynamic(
  () =>
    import('@/components/courses/create-course-dialog').then((module) => module.CreateCourseDialog),
  {
    loading: () => <LearnDeferredDialogLoading label="正在打开新建课程…" />,
  },
);

export function CreateCourseDialog(props: ComponentProps<typeof DeferredCreateCourseDialog>) {
  if (!props.open) return null;
  return <DeferredCreateCourseDialog {...props} />;
}

const DeferredCourseSettingsDialog = dynamic(
  () =>
    import('@/components/courses/course-settings-dialog').then(
      (module) => module.CourseSettingsDialog,
    ),
  {
    loading: () => <LearnDeferredDialogLoading label="正在打开课程设置…" />,
  },
);

export function CourseSettingsDialog(props: ComponentProps<typeof DeferredCourseSettingsDialog>) {
  if (!props.open) return null;
  return <DeferredCourseSettingsDialog {...props} />;
}

const DeferredLearnAllSessionsDialog = dynamic(
  () =>
    import('@/components/learn/learn-all-sessions-dialog').then(
      (module) => module.LearnAllSessionsDialog,
    ),
  {
    loading: () => <LearnDeferredDialogLoading label="正在打开全部对话…" />,
  },
);

export function LearnAllSessionsDialog(
  props: ComponentProps<typeof DeferredLearnAllSessionsDialog>,
) {
  if (!props.open) return null;
  return <DeferredLearnAllSessionsDialog {...props} />;
}
