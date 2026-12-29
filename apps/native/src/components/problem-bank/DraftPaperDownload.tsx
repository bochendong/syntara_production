import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { draftPaperQuestions } from './draft-word-paper';
import type { ProblemDraftItem } from '../../data/platform-api-client';
import { problemDisplayLanguage } from '../../lib/problem-language';
import { wordFilename } from '../../lib/course-files';

export function DraftPaperDownload({
  rows,
  disabled,
  report,
}: {
  rows: ProblemDraftItem[];
  disabled: boolean;
  report: (message: string) => void;
}) {
  const [working, setWorking] = useState(false);
  const needsReview = rows.some((row) => row.reviewFigures || row.warnings.length);
  async function download() {
    if (working || disabled || needsReview || !rows.length) return;
    setWorking(true);
    report('');
    try {
      const { examPaperFile } = await import('./ut/exam-file');
      const zh =
        problemDisplayLanguage(rows.find((row) => row.type !== 'code') ?? rows[0]) === 'zh-CN';
      const bytes = await examPaperFile(draftPaperQuestions(rows, zh), zh);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      );
      link.download = wordFilename(zh ? 'Syntara 试卷' : 'Syntara Practice');
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      }
    } catch {
      report('无法导出 Word 试卷，请检查题图和公式后重试。');
    } finally {
      setWorking(false);
    }
  }
  return (
    <button
      type="button"
      className="pd-word-open pd-word-download"
      title={needsReview ? '请先核对题图并处理所有提醒' : '下载本组全部题目，不含参考答案'}
      disabled={disabled || working || needsReview}
      onClick={() => void download()}
    >
      <FileDown size={16} />
      {working ? '导出中…' : '下载 Word'}
    </button>
  );
}
