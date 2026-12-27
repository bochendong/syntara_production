import type { ProblemContentLanguage } from '../../../lib/problem-language';
import type { NotebookProblemPublicContent } from '../../../../../../lib/problem-bank/schema';
import { useState } from 'react';
import { Columns2, FileDown, FileText } from 'lucide-react';
import { marksText, type PaperEdition } from './edition';
import type { ComponentPropsWithRef } from 'react';

export function PracticePanes({
  edition,
  language,
  questionNumber,
  children,
  ...props
}: ComponentPropsWithRef<'div'> & {
  edition: PaperEdition | null;
  language: ProblemContentLanguage;
  questionNumber: number;
}) {
  return (
    <div {...props}>
      <div
        className="ut-sheet"
        style={edition ? { counterReset: 'ut-question ' + questionNumber } : undefined}
      >
        {edition && (
          <div className="ut-paper-heading">
            <div>
              <strong>{edition.course}</strong>
              {edition.source && edition.source !== edition.course && <span>{edition.source}</span>}
            </div>
            {edition.marks ? (
              <strong>{marksText(edition.marks, language === 'zh-CN')}</strong>
            ) : null}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
export function PaperDownload({
  edition,
  content,
  language,
}: {
  edition: PaperEdition;
  content: Record<string, unknown>;
  language: ProblemContentLanguage;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function download() {
    setBusy(true);
    setError(false);
    try {
      const { examFile } = await import('./exam-file');
      const bytes = await examFile(
        content as NotebookProblemPublicContent,
        edition,
        language === 'zh-CN',
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      );
      a.download =
        [edition.course, edition.source, language === 'zh-CN' ? '试题' : 'Practice']
          .filter(Boolean)
          .join(' · ') + '.docx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        title="下载当前语言的 Word 试题"
        aria-label="下载 Word 试题"
        disabled={busy}
        onClick={() => void download()}
      >
        <FileDown size={16} />
        <span>{busy ? '…' : 'Word'}</span>
      </button>
      {error ? <small role="alert">导出失败，请重试</small> : null}
    </>
  );
}
export function PaperTools({
  paper,
  onToggle,
  children,
}: {
  paper: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const label = paper ? '分栏' : '试卷';
  return (
    <div className="ut-tools">
      <button
        type="button"
        onClick={onToggle}
        title={'切换到' + label + '视图'}
        aria-label={'切换到' + label + '视图'}
      >
        {paper ? <Columns2 size={16} /> : <FileText size={16} />}
        <span>{label}</span>
      </button>
      {children}
    </div>
  );
}
