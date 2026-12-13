import { useEffect, useState } from 'react';
import type { LocalProblem, LocalProblemAttempt } from '../domain/models';
import { getLocalRepository } from '../data/repository';
import { isPlatformCourse } from '../data/chat-sync';
import { getNativeProblemAttempts } from '../data/platform-api-client';
import { bankResetTimes } from '../data/problem-bank-round';
import { mergeSyncedProblemAttempts } from '../data/problem-sync';
import { studentAnswers } from '../lib/course-files';
import { AttemptHistory } from './problem-bank/attempt-history';

const pageSize = 20;

// Use the learner endpoint only. Opening the preview never writes a practice attempt.
export default function WorkspaceAnswers({ problem }: { problem: LocalProblem }) {
  const { courseId, id, publicContent } = problem;
  const [attempts, setAttempts] = useState<LocalProblemAttempt[]>([]);
  const [request, setRequest] = useState<{ before?: string }>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    async function read() {
      const repo = await getLocalRepository();
      if (cancelled) return;
      const since = bankResetTimes(courseId)[id];
      if (!request.before) {
        const local = await repo.loadProblemDocument(id);
        if (cancelled) return;
        setAttempts(
          local?.problem.courseId === courseId ? studentAnswers(id, local.attempts, since) : [],
        );
      }
      if (!(await isPlatformCourse(repo, courseId)) || cancelled) return;
      const result = await getNativeProblemAttempts(courseId, id, request.before);
      if (cancelled) return;
      setAttempts((current) => {
        const rows = new Map(current.map((item) => [item.id, item]));
        for (const item of mergeSyncedProblemAttempts(
          current,
          studentAnswers(id, result.attempts, since),
        ))
          rows.set(item.id, item);
        return studentAnswers(id, [...rows.values()], since);
      });
      setCursor(result.nextCursor);
    }
    read()
      .catch(() => {
        if (!cancelled) setError('未能加载全部作答记录。');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, courseId, request]);
  function load(before?: string) {
    setLoading(true);
    setError('');
    setRequest({ before });
  }
  const code =
    publicContent.type === 'code'
      ? publicContent
      : Array.isArray(publicContent.parts)
        ? publicContent.parts.find((part) => part?.content?.type === 'code')?.content
        : undefined;
  return (
    <section className="cp-answers" aria-label="我的回答">
      <h2>{problem.title}</h2>
      {attempts.length > 0 && (
        <AttemptHistory
          attempts={attempts}
          title="我的回答"
          language={code?.language}
          visibleCount={limit}
        />
      )}
      {loading ? (
        <p role="status">正在读取回答…</p>
      ) : error ? (
        <p role="alert">
          {error}
          <button type="button" onClick={() => load(request.before)}>
            重试
          </button>
        </p>
      ) : !attempts.length && !cursor ? (
        <p>这道题还没有提交过回答。</p>
      ) : null}
      {!loading && !error && (attempts.length > limit || cursor) && (
        <button
          type="button"
          onClick={() => {
            if (attempts.length <= limit && cursor) load(cursor);
            setLimit((value) => value + pageSize);
          }}
        >
          加载更早的回答
        </button>
      )}
    </section>
  );
}
