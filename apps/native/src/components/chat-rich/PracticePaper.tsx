import { WordSurface } from '../WordOpening';
import { lazy, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Keyboard, PenLine } from 'lucide-react';
import { MAX_CHAT_IMAGES, type PendingChatImage } from '../../data/chat-images';
import { wordFilename } from '../../lib/course-files';
import { usePracticeDraft, type PracticeDraft } from './use-practice-draft';
import { type HandwritingPage, type InkStroke } from '../../data/handwriting-draft';
import { renderHandwritingPage } from '../../data/handwriting-answer';
import { HandwritingPanel } from '../problem-bank/handwriting-answer-input';
import { ProblemRichText } from '../problem-bank/problem-rich-text';
import type { StudyOptions } from './StudyWorkspace';
import { snapshot } from './ChatAnswer';
import './practice-paper.css';

const PracticeWord = lazy(() => import('./PracticeWord'));

type Props = {
  active: boolean;
  draftKey: string;
  course: string;
  title: string;
  question: string;
  points?: number;
  index: number;
  total: number;
  navigate: (index: number) => void;
  submit: StudyOptions['submitPaper'];
  record: (summary: string, ink?: HandwritingPage) => void;
};

export default function PracticePaper({
  active,
  draftKey,
  course,
  title,
  question,
  points,
  index,
  total,
  navigate,
  submit,
  record,
}: Props) {
  const { draft, status, update, changed, flush } = usePracticeDraft(draftKey);
  const [redo, setRedo] = useState<InkStroke[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState<{
    text: string;
    images: PendingChatImage[];
    ink: boolean;
  }>();
  const [full, setFull] = useState(false);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLElement>(null);
  if (!draft) return <p role="status">{status}</p>;
  const { page, text, writing, word } = draft;
  const hasInk = page.strokes.some((s) => s.tool !== 'eraser');
  const locked = drawing || busy;
  async function afterSave(action: (saved: PracticeDraft) => void | Promise<void>) {
    if (locked) return;
    if (sheet.current?.querySelector('.we-mode')) {
      setError('请先按回车完成公式，或按 Esc 取消。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = await flush();
      if (saved && sheet.current) await action(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法读取作答，请重试。');
    } finally {
      setBusy(false);
    }
  }
  function switchMode(next: boolean) {
    void afterSave(() => {
      setReview(undefined);
      setFull(false);
      if (writing !== next) update({ writing: next });
    });
  }
  function send() {
    if (locked) return;
    if (!review) {
      void afterSave(async (saved) => {
        const canvas = document.createElement('canvas');
        const image = hasInk && renderHandwritingPage(canvas, page) ? snapshot(canvas) : null;
        const answer = saved.word
          ? await (
              await import('./word-answer')
            ).readWordAnswer(saved.word, MAX_CHAT_IMAGES - Number(!!image))
          : { text: saved.text, images: [] as PendingChatImage[] };
        if (image) answer.images.push(image);
        if (!answer.images.length && !answer.text.trim()) {
          setError('请先写下答案。');
          return;
        }
        setFull(false);
        setReview({ ...answer, ink: !!image });
      });
      return;
    }
    if (!submit) return;
    const summary = [review.text.trim(), review.ink ? '手写解答见最后一张附图。' : '']
      .filter(Boolean)
      .join('\n');
    const prompt =
      '请批改我的作答，核对解题过程并指出第一处需要改进的地方。看不清的笔迹请先向我确认。\n\n题目：' +
      question +
      (points ? '（满分 ' + points + ' 分）' : '') +
      '\n\n我的回答：' +
      summary;
    submit(prompt, review.images);
    record(summary, review.ink ? page : undefined);
    setReview(undefined);
  }
  const prompt = (
    <div className="paper-question">
      <small>
        {course}　 /　{title}
      </small>
      <div>
        <b>{index + 1}.</b>
        <ProblemRichText content={question} />
        {points && <small>{points} 分</small>}
      </div>
    </div>
  );
  return (
    <section
      ref={sheet}
      className="practice-paper"
      aria-label="练习答题纸"
      onBlurCapture={(event) => {
        if (!writing && !event.currentTarget.contains(event.relatedTarget)) void flush();
      }}
    >
      <div className="paper-bar">
        <div>
          <button
            type="button"
            aria-label="上一题"
            disabled={locked || !index}
            onClick={() => void afterSave(() => navigate(index - 1))}
          >
            <ChevronLeft size={17} />
            <span>上一题</span>
          </button>
          <span>
            {index + 1} / {total}
          </span>
          <button
            type="button"
            aria-label="下一题"
            disabled={locked || index + 1 === total}
            onClick={() => void afterSave(() => navigate(index + 1))}
          >
            <span>下一题</span>
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="paper-modes">
          <button
            type="button"
            disabled={locked}
            aria-pressed={!writing}
            onClick={() => switchMode(false)}
          >
            <Keyboard size={16} />
            Word
          </button>
          <button
            type="button"
            disabled={locked}
            aria-pressed={writing}
            onClick={() => switchMode(true)}
          >
            <PenLine size={15} />
            手写
          </button>
        </div>
        {!writing && !review && <div ref={setTools} className="paper-tools" />}
        <div>
          {status === '保存中…' && <small role="status">保存中…</small>}
          {status === '已保存' && (
            <small title="已保存在本机">
              <Check size={14} />
              已保存
            </small>
          )}
          <button
            type="button"
            className="paper-send"
            disabled={
              locked ||
              (!word && !text.trim() && !hasInk && status !== '保存中…') ||
              Boolean(review && !submit)
            }
            title={review ? '将本题文字和手写作答发送到当前聊天批改' : '检查本题作答'}
            onClick={send}
          >
            {review ? '发送批改' : '提交本题'}
          </button>
        </div>
      </div>
      {status && status !== '已保存' && status !== '保存中…' && <p role="alert">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {review ? (
        <div className="paper-text">
          {prompt}
          <h3>本题作答</h3>
          {review.text.trim() && <ProblemRichText content={review.text} />}
          {review.images.map((image) => (
            <img
              key={image.id}
              className="paper-snapshot"
              src={'data:image/jpeg;base64,' + image.dataBase64}
              alt={image.name}
            />
          ))}
        </div>
      ) : writing ? (
        <HandwritingPanel
          page={page}
          disabled={false}
          writing={drawing}
          redoStrokes={redo}
          underlay={prompt}
          onWritingChange={setDrawing}
          onPageChange={(next, history) => {
            setRedo(history);
            setError('');
            update({ page: next });
          }}
        />
      ) : (
        <WordSurface name={wordFilename(title + ' · 第 ' + (index + 1) + ' 题')}>
          <PracticeWord
            active={active}
            tools={tools}
            name={wordFilename(title + ' · 第 ' + (index + 1) + ' 题')}
            prompt={{ course, title, question, points, number: index + 1 }}
            draft={draft}
            changed={(instance) => {
              setError('');
              changed(instance);
            }}
            save={() => void flush()}
            draw={() => switchMode(true)}
          />
        </WordSurface>
      )}
      {full && <div className="paper-full">{prompt}</div>}
      <div className="paper-end">
        {review ? (
          <button type="button" onClick={() => setReview(undefined)}>
            继续修改
          </button>
        ) : (
          writing && (
            <button type="button" aria-expanded={full} onClick={() => setFull(!full)}>
              {full ? '收起题干' : '完整题干'}
            </button>
          )
        )}
        <span>
          {review
            ? submit
              ? '确认后发送至当前聊天'
              : '当前聊天无法批改，答案仅保存在本机'
            : writing && (word || text.trim())
              ? '含 Word 草稿 · 提交前可预览'
              : !writing && hasInk
                ? '含手写作答 · 一并提交'
                : writing
                  ? '提交后在聊天中查看批改'
                  : 'Word 草稿自动保存在本机'}
        </span>
      </div>
    </section>
  );
}
