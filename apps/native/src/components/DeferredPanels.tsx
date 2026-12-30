import { createElement, useEffect, useState, type ComponentType } from 'react';

// Share the download across tabs and mount it as soon as it completes. A
// Suspense fallback would hold back the course's data requests on a warm cache.
function deferredPanel<P extends object>(label: string, load: () => Promise<ComponentType<P>>) {
  let request: Promise<ComponentType<P> | null> | undefined;
  let ready: ComponentType<P> | undefined;
  function open() {
    request ??= load().then(
      (component) => {
        ready = component;
        return component;
      },
      (cause) => {
        request = undefined;
        console.error('[deferred-panel]', label, cause);
        return null;
      },
    );
    return request;
  }

  function DeferredPanel(props: P) {
    const [Panel, setPanel] = useState<ComponentType<P> | null | undefined>(() => ready);
    useEffect(() => {
      if (Panel !== undefined) return;
      let active = true;
      void open().then((next) => {
        if (active) setPanel(() => next);
      });
      return () => {
        active = false;
      };
    }, [Panel]);

    if (Panel) return createElement(Panel, props);
    if (Panel === undefined) return <p role="status">正在加载{label}…</p>;
    return (
      <p role="alert">
        {label}加载失败。
        <button type="button" onClick={() => setPanel(undefined)}>
          重试
        </button>
      </p>
    );
  }
  return Object.assign(DeferredPanel, { preload: open });
}

export const CourseWorkspace = deferredPanel(
  '课程',
  async () => (await import('./CourseWorkspace')).CourseWorkspace,
);
export const CourseFiles = deferredPanel(
  '课程资料',
  async () => (await import('./CourseFiles')).CourseFiles,
);
// Keep the synchronous rich-text renderer intact, including math, quiz and
// code rendering. Empty conversations don't need any of these engines.
export const ChatRichText = deferredPanel(
  '消息内容',
  async () => (await import('./chat-rich/ChatRichText')).ChatRichText,
);
export const ProblemRichText = deferredPanel(
  '记忆内容',
  async () => (await import('./problem-bank/problem-rich-text')).ProblemRichText,
);
export const AdminPage = deferredPanel(
  '管理页面',
  async () => (await import('./AdminPage')).AdminPage,
);
export const StorePage = deferredPanel(
  '课程商城',
  async () => (await import('./StorePage')).StorePage,
);
export const TeachPage = deferredPanel(
  '教学页面',
  async () => (await import('./TeachPage')).TeachPage,
);
export const ClassroomPage = deferredPanel(
  '课堂',
  async () => (await import('./ClassroomPage')).ClassroomPage,
);
const loadBank = () => import('./ProblemBankPage');
export const ProblemBankPage = deferredPanel(
  '题库',
  async () => (await loadBank()).ProblemBankPage,
);
export const StandaloneProblemBank = deferredPanel(
  '题库',
  async () => (await loadBank()).StandaloneProblemBank,
);
export const ChatProblemPeek = deferredPanel(
  '题目预览',
  async () => (await import('./problem-bank/ChatProblemPeek')).ChatProblemPeek,
);
export const ChatActivity = deferredPanel(
  '互动练习',
  async () => (await import('./chat-rich/ChatActivity')).ChatActivity,
);
