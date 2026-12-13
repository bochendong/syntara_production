'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { StudentChatPage, StudentThreads } from '../../lib/student-chat-files';
import styles from './student-chat-reader.module.css';

type Props = {
  courseId: string;
  studentId: string;
  load: (
    courseId: string,
    studentId: string,
    page: number,
    thread?: string,
  ) => Promise<StudentChatPage>;
  renderFiles?: (threads: StudentThreads['threads'], open: (id: string) => void) => ReactNode;
};

export function StudentChatReader(props: Props) {
  return <Reader key={JSON.stringify([props.courseId, props.studentId])} {...props} />;
}

function Reader({ courseId, studentId, load, renderFiles }: Props) {
  const [thread, setThread] = useState<string>();
  const [listing, setListing] = useState(1);
  const [history, setHistory] = useState(1);
  const [data, setData] = useState<StudentChatPage>();
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const page = thread ? history : listing;
  function go(next: number) {
    setData(undefined);
    (thread ? setHistory : setListing)(next);
  }
  useEffect(() => {
    let live = true;
    load(courseId, studentId, page, thread)
      .then((result) => {
        if (live) setData(result);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [courseId, studentId, page, thread, load, reload]);
  function open(id?: string) {
    setError(false);
    setData(undefined);
    setHistory(1);
    setThread(id);
  }
  return (
    <section className={styles.reader} aria-label="学生与 Agent 的课程对话">
      {thread && (
        <button type="button" onClick={() => open()}>
          ‹ 返回课程对话
        </button>
      )}
      {error ? (
        <div role="alert">
          无法读取对话，请确认课程权限。
          <button
            type="button"
            onClick={() => {
              setError(false);
              setReload((n) => n + 1);
            }}
          >
            重试
          </button>
        </div>
      ) : !data ? (
        <div role="status">正在读取课程对话…</div>
      ) : 'threads' in data ? (
        !data.threads.length ? (
          <div role="status">还没有已同步的课程对话。</div>
        ) : renderFiles ? (
          renderFiles(data.threads, open)
        ) : (
          data.threads.map((row) => (
            <button className={styles.row} key={row.id} type="button" onClick={() => open(row.id)}>
              <span>{row.title || '未命名对话'}</span>
              <time>{new Date(row.date).toLocaleDateString('zh-CN')} ›</time>
            </button>
          ))
        )
      ) : (
        <>
          <strong>{data.title || '未命名对话'}</strong>
          <div className={styles.messages} key={page}>
            {!data.messages.length && <div>没有可查看的消息。</div>}
            {data.messages.map((message, i) => (
              <article key={i}>
                <header>
                  <b>{message.role === 'user' ? '学生' : 'Agent'}</b>
                  <time>{new Date(message.date).toLocaleString('zh-CN')}</time>
                </header>
                <div>{message.text}</div>
              </article>
            ))}
          </div>
        </>
      )}
      {data && (page > 1 || data.more) && (
        <footer>
          <button type="button" disabled={page <= 1} onClick={() => go(page - 1)}>
            {thread ? '较新消息' : '上一页'}
          </button>
          <span>第 {page} 页</span>
          <button type="button" disabled={!data.more} onClick={() => go(page + 1)}>
            {thread ? '更早消息' : '下一页'}
          </button>
        </footer>
      )}
    </section>
  );
}
