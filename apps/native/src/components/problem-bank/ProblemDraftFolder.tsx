import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, FileText, FileUp, Pencil, RefreshCw, Send, Trash2 } from 'lucide-react';
import folder from '../../assets/course-files/folder.png?url';
import {
  getProblemWord,
  getManagedProblemGroups,
  importProblemPdf,
  listProblemDrafts,
  publishProblemDrafts,
  updateManagedCourseProblem,
  undoManagedCourseContent,
  type ProblemDraftItem,
} from '../../data/platform-api-client';
import { problemTypeLabel } from '../../data/local-problem-grading';
import { fileDigest } from '../../lib/file-digest';
import { DraftAnswerSize } from './DraftAnswerSize';
import {
  draftReviewPatch,
  sizedDraft,
  type DraftSizes,
  type ReviewEdit,
} from './draft-answer-size';
import { DraftPaperDownload } from './DraftPaperDownload';
import { ExamSourceReview } from './ExamSourceReview';
import { ProblemEditor, type ProblemGroupTargets } from '../CourseContentEditor';
import { ProblemPreview } from '../CourseContentPreview';
import { CourseModal } from '../CourseModal';
import { ProblemPracticePage } from '../PracticePage';
import { ProblemWordLoader } from './word-file';
import { WordSurface } from '../WordOpening';
import { draftGroupKey, draftWordPaper, groupDraftPapers } from './draft-word-paper';
import '../course-content-manager.css';
import './problem-drafts.css';

type Props = { courseId: string; onChanged?: () => Promise<void> | void };

function sourceLocation(row: ProblemDraftItem) {
  const pages =
    row.pageStart && row.pageEnd && row.pageEnd > row.pageStart
      ? row.pageStart + '–' + row.pageEnd
      : row.pageStart;
  return [
    row.sourceLabel && '原题 ' + row.sourceLabel,
    pages && 'PDF 第 ' + pages + ' 页',
    row.sourceMarks != null && '原卷 ' + row.sourceMarks + ' 分',
  ]
    .filter(Boolean)
    .join(' · ');
}
export function ProblemDraftButton({ disabled, ...props }: Props & { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="pd-folder" disabled={disabled} onClick={() => setOpen(true)}>
        <img src={folder} alt="" />
        草稿<small>上传 PDF · 审核题目</small>
        <ChevronRight size={16} />
      </button>
      {open && (
        <CourseModal title="题库草稿" onClose={() => setOpen(false)}>
          <ProblemDraftFolder key={props.courseId} {...props} />
        </CourseModal>
      )}
    </>
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试。');
export function ProblemDraftFolder({ courseId, onChanged }: Props) {
  const [items, setItems] = useState<ProblemDraftItem[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState('正在读取草稿…');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState<ProblemDraftItem | null>(null);
  const [sizes, setSizes] = useState<DraftSizes>(() => new Map());
  const [pendingFigure, setPendingFigure] = useState(false);
  const [paper, setPaper] = useState<ReturnType<typeof draftWordPaper> | null>(null);
  // Draft previews use disposable practice IDs, never use those as storage keys.
  const loadDraftWord = useCallback<typeof getProblemWord>(
    async (_, __, source) => {
      const row = items.find((item) => item.publicContent.wordSource === source);
      if (!row) throw Error('请刷新题库草稿。');
      return getProblemWord(courseId, row.id, source);
    },
    [courseId, items],
  );
  // Keep only the last local source while this folder is open. A file name
  // alone cannot distinguish exam versions or a paper from its answer key.
  const [source, setSource] = useState<{ file: File; digest: string } | null>(null);
  const [editing, setEditing] = useState(false);
  const [loadingEditor, setLoadingEditor] = useState(false);
  const [dirty, setDirty] = useState(false);
  const sized = review && sizedDraft(review, sizes);
  const reviewBusy = loadingEditor || sizes.size > 0 || pendingFigure;
  const [targets, setTargets] = useState<ProblemGroupTargets>({ chapters: [], notebooks: [] });
  const input = useRef<HTMLInputElement>(null);
  const selected = items.filter((row) => checked.includes(row.id));
  const refresh = useCallback(async () => {
    const result = await listProblemDrafts(courseId);
    setItems(result.items);
    setChecked([]);
  }, [courseId]);
  useEffect(() => {
    let active = true;
    listProblemDrafts(courseId)
      .then((result) => {
        if (active) setItems(result.items);
      })
      .catch((e) => {
        if (active) setError(message(e));
      })
      .finally(() => {
        if (active) setBusy('');
      });
    return () => {
      active = false;
    };
  }, [courseId]);
  async function run(progress: string, operation?: () => Promise<string>) {
    if (busy) return;
    setBusy(progress);
    setError('');
    setNotice('');
    try {
      if (operation) setNotice(await operation());
      await refresh();
      if (operation) await onChanged?.();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }
  function upload(file?: File) {
    if (!file) return;
    void run('正在识别 ' + file.name + ' 中的题目和答案…', async () => {
      const { inserted, skipped, replayed } = await importProblemPdf(courseId, file);
      if (crypto.subtle) setSource({ file, digest: await fileDigest(await file.arrayBuffer()) });
      return replayed
        ? '这份 PDF 已导入，请查看草稿或已发布的题目。'
        : '已生成 ' +
            inserted +
            ' 道草稿' +
            (skipped ? '，跳过 ' + skipped + ' 道重复题' : '') +
            '。';
    });
  }
  function publish() {
    if (
      !selected.length ||
      !window.confirm('发布选中的 ' + selected.length + ' 道题？发布后学生即可作答。')
    )
      return;
    void run('正在校验并发布…', async () => {
      await publishProblemDrafts(courseId, selected);
      return '已发布 ' + selected.length + ' 道题。';
    });
  }
  async function saveReview(row: ProblemDraftItem, edit: ReviewEdit) {
    if (loadingEditor) return;
    setLoadingEditor(true);
    try {
      await updateManagedCourseProblem(courseId, row.id, draftReviewPatch(row, edit));
      setSizes(new Map());
      setPendingFigure(false);
      setReview(null);
      void run('正在更新…', async () => {
        if (edit.kind === 'confirmFigures') return '已确认题图，请复核题目后再发布。';
        const saved = edit.kind === 'size' ? '已保存作答区大小' : '已保存题图';
        return (
          saved +
          (row.reviewFigures ? '，请重新打开并确认本题所有题图。' : '，请复核题目后再发布。')
        );
      });
    } catch (cause) {
      window.alert(message(cause));
    } finally {
      setLoadingEditor(false);
    }
  }
  function close() {
    if ((dirty || sizes.size > 0 || pendingFigure) && !window.confirm('放弃未保存的修改？')) return;
    setDirty(false);
    setSizes(new Map());
    setPendingFigure(false);
    setEditing(false);
    setReview(null);
  }
  const groups = groupDraftPapers(items);
  return (
    <section className="pd-pane" aria-label="题目草稿">
      <div className="pd-actions">
        <input
          hidden
          type="file"
          accept=".pdf,application/pdf"
          ref={input}
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="pd-primary"
          disabled={!!busy}
          onClick={() => input.current?.click()}
        >
          <FileUp />
          上传 PDF
        </button>
        <button
          type="button"
          aria-label="刷新草稿"
          disabled={!!busy}
          onClick={() => void run('正在读取草稿…')}
        >
          <RefreshCw />
        </button>
        {items.length > 0 && (
          <button
            type="button"
            className="pd-publish"
            disabled={
              !!busy ||
              !selected.length ||
              selected.length > 100 ||
              selected.some((row) => row.warnings.length > 0)
            }
            onClick={publish}
          >
            <Send />
            发布所选{selected.length ? ' · ' + selected.length : ''}
          </button>
        )}
      </div>
      <p>AI 会拆分题目并生成参考答案。请核对后再发布，草稿对学生不可见。</p>
      <p>每份 PDF 最多 10 MB、60 页、100 题。</p>
      {selected.some((row) => row.warnings.length > 0) && (
        <p role="status">所选题目中有待核对的草稿，请先打开修正，或取消选择这些题目。</p>
      )}
      {(busy || notice) && <p role="status">{busy || notice}</p>}
      {(error || selected.length > 100) && <p role="alert">{error || '一次最多发布 100 道题。'}</p>}
      {!items.length && !busy && !error && (
        <div className="pd-empty">
          <img src={folder} alt="" />
          还没有草稿
        </div>
      )}
      {[...groups].map(([name, rows]) => {
        const all = rows.every((r) => checked.includes(r.id));
        return (
          <div key={name} className="pd-group">
            <div className="pd-group-head">
              <label>
                <input
                  type="checkbox"
                  disabled={!!busy}
                  checked={all}
                  onChange={() =>
                    setChecked((current) =>
                      all
                        ? current.filter((id) => !rows.some((row) => row.id === id))
                        : [...new Set([...current, ...rows.map((r) => r.id)])],
                    )
                  }
                />
                <strong>{rows[0].sourceFileName || '其他草稿'}</strong>
                <span>{rows.length} 题</span>
              </label>
              <DraftPaperDownload rows={rows} disabled={!!busy} report={setError} />
              <button
                type="button"
                className="pd-word-open"
                disabled={!!busy}
                onClick={() => setPaper(draftWordPaper(rows))}
              >
                <FileText size={16} />
                {rows.length > 1 ? 'Word 整卷试做' : 'Word 试做'}
              </button>
            </div>
            {rows.map((row) => (
              <div className="pd-row" key={row.id}>
                <input
                  type="checkbox"
                  disabled={!!busy}
                  aria-label={'选择' + row.title}
                  checked={checked.includes(row.id)}
                  onChange={() =>
                    setChecked((current) =>
                      current.includes(row.id)
                        ? current.filter((id) => id !== row.id)
                        : [...current, row.id],
                    )
                  }
                />
                <button type="button" disabled={!!busy} onClick={() => setReview(row)}>
                  <span>
                    {row.pdfIndex ? row.pdfIndex + '. ' : ''}
                    {row.title}
                  </span>
                  <small>
                    {problemTypeLabel(row.type)}
                    {sourceLocation(row) && ' · ' + sourceLocation(row)}
                    {row.warnings.length
                      ? ' · 需核对'
                      : row.status === 'published'
                        ? ' · 待发布'
                        : ''}
                  </small>
                </button>
                <ChevronRight size={16} />
              </div>
            ))}
          </div>
        );
      })}
      {review && sized && (
        <CourseModal
          title={review.title}
          subtitle={[review.sourceFileName, sourceLocation(review)].filter(Boolean).join(' · ')}
          busy={loadingEditor}
          onClose={close}
        >
          <div className="pd-review">
            {review.warnings.length > 0 && <p role="alert">{review.warnings.join('；')}</p>}
            {editing ? (
              <ProblemEditor
                problem={review}
                draftRevision={review.updatedAt}
                courseId={courseId}
                targets={targets}
                onDirty={setDirty}
                onSaved={() => {
                  setEditing(false);
                  setReview(null);
                  void run('正在更新…', async () => '已保存草稿。');
                }}
                onClose={() => {
                  if (!dirty || window.confirm('放弃未保存的修改？')) {
                    setEditing(false);
                    setDirty(false);
                  }
                }}
              />
            ) : (
              <>
                <button
                  type="button"
                  className="pd-word-open"
                  disabled={loadingEditor}
                  onClick={() => {
                    const rows = groups.get(draftGroupKey(review)) ?? [review];
                    setPaper(
                      draftWordPaper(
                        rows.map((r) => (r.id === review.id ? sized : r)),
                        sized,
                      ),
                    );
                  }}
                >
                  <FileText size={16} />
                  从本题开始 Word 试做
                </button>
                <DraftAnswerSize
                  key={review.id}
                  problem={review}
                  changes={sizes}
                  onChange={setSizes}
                  onSave={() =>
                    void saveReview(review, { kind: 'size', publicContent: sized.publicContent })
                  }
                  busy={loadingEditor}
                  pendingFigure={pendingFigure}
                />
                {review.pdfDigest && (
                  <ExamSourceReview
                    key={'source-' + review.id}
                    problem={review}
                    file={source?.digest === review.pdfDigest ? source.file : undefined}
                    onFile={(file) => setSource({ file, digest: review.pdfDigest! })}
                    busy={loadingEditor || sizes.size > 0}
                    onSelectionChange={setPendingFigure}
                    onSave={(publicContent) =>
                      saveReview(review, { kind: 'figure', publicContent })
                    }
                  />
                )}
                <ProblemPreview problem={review} />
                <div className="pd-actions">
                  {review.reviewFigures && (
                    <button
                      type="button"
                      className="pd-primary"
                      disabled={reviewBusy}
                      onClick={() => void saveReview(review, { kind: 'confirmFigures' })}
                    >
                      已核对题图，保存草稿
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={async () => {
                      setLoadingEditor(true);
                      try {
                        setTargets(await getManagedProblemGroups(courseId));
                        setEditing(true);
                      } catch (e) {
                        window.alert(message(e));
                      } finally {
                        setLoadingEditor(false);
                      }
                    }}
                  >
                    <Pencil />
                    编辑草稿
                  </button>
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => {
                      if (!window.confirm('删除这道未发布的题目？')) return;
                      setReview(null);
                      void run('正在删除…', async () => {
                        await undoManagedCourseContent(
                          courseId,
                          'problems',
                          review.id,
                          review.updatedAt,
                        );
                        return '草稿已删除。';
                      });
                    }}
                  >
                    <Trash2 />
                    删除
                  </button>
                </div>
              </>
            )}
          </div>
        </CourseModal>
      )}
      {paper && (
        <CourseModal
          title={'Word 试做 · ' + paper.launch.title}
          subtitle="仅老师可见。作答只在本次窗口保留，在线批改已关闭。"
          onClose={() => setPaper(null)}
        >
          <div className="pd-word-preview">
            <WordSurface name={paper.launch.title + '.docx'}>
              <ProblemWordLoader.Provider value={loadDraftWord}>
                <ProblemPracticePage
                  {...paper}
                  embedded
                  draftPreview
                  onBack={() => setPaper(null)}
                />
              </ProblemWordLoader.Provider>
            </WordSurface>
          </div>
        </CourseModal>
      )}
    </section>
  );
}
