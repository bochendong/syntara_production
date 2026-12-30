'use client';

import { BookOpen } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

interface PurchaseConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseName: string;
  countSummary: string;
  busy: boolean;
  onConfirm: () => Promise<boolean>;
}

export function PurchaseConfirmDialog({
  open,
  onOpenChange,
  courseName,
  countSummary,
  busy,
  onConfirm,
}: PurchaseConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-[32rem] overflow-y-auto rounded-[24px]">
        <AlertDialogHeader>
          <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-700">
            <BookOpen className="size-5" />
          </div>
          <AlertDialogTitle>确认加入课程</AlertDialogTitle>
          <AlertDialogDescription>
            你将把「{courseName}」加入自己的课程列表。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <p className="text-sm text-muted-foreground">{countSummary}</p>
        <p className="text-sm text-muted-foreground">
          加入后可在课程列表中找到，学习进度会保存在你的账号里。
        </p>
        <AlertDialogFooter>
          <AlertDialogCancel type="button">取消</AlertDialogCancel>
          <Button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await onConfirm()) onOpenChange(false);
            }}
          >
            {busy ? '处理中…' : '获取课程'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
