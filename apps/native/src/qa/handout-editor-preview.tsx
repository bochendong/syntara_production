import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CoursePreview, useCoursePreview } from '../components/CoursePreview';
import { browserApp, setBrowserAccount } from '../data/browser-runtime';
import type { LocalCourseWorkspace } from '../domain/models';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/compact-layout.css';
import '../components/avatar-theme.css';
import '../components/chat-visual-hierarchy.css';

if (!import.meta.env.DEV || !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname))
  throw new Error('仅供本机开发预览。');
if (browserApp) setBrowserAccount('local-handout-editor-preview');

// Use the course file manager and its own editor, storage and reader. No cloud sync.
const params = new URLSearchParams(location.search);
const exampleKind = (
  ['sizes', 'interaction', 'snap', 'student', 'dense', 'memory', 'practice'] as const
).find((key) => params.has(key));
const interaction = exampleKind === 'interaction' || exampleKind === 'sizes';
const practice = exampleKind === 'practice';
const workspace: LocalCourseWorkspace = {
  course: {
    id: exampleKind ? 'qa-word-' + exampleKind + '-lab' : 'qa-handout-insertion',
    courseCode: interaction ? 'DEM101' : practice ? 'CSC108' : exampleKind ? 'CSC148' : 'MAT102',
    name: interaction
      ? '作答体验'
      : practice
        ? 'Python 列表与函数'
        : exampleKind
          ? 'Python 内存模型'
          : '讲义插题测试',
    description: '',
    language: 'zh-CN',
    tags: [],
    purpose: 'university',
    university: null,
    createdAt: 0,
    updatedAt: 0,
  },
  notebooks: [],
  problems: [],
  conversations: [],
  memories: [],
};
const scope = JSON.stringify([null, workspace.course.id]);
const example = exampleKind
  ? import('./memory-handout').then((m) => m.openExample(scope, exampleKind))
  : null;
const noop = () => {};
function Preview() {
  const preview = useCoursePreview(true, true, scope);
  const { show } = preview;
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    example?.then(
      (tab) => {
        if (live) show(tab);
      },
      (err) => {
        if (live) setError(String(err));
      },
    );
    return () => {
      live = false;
    };
  }, [show]);
  return (
    <div className="course-workspace" data-preview="full" style={{ height: '100dvh' }}>
      {error && <p role="alert">{error}</p>}
      {!preview.shown && (
        <button type="button" onClick={preview.reopen} className="m-auto rounded border px-4 py-2">
          打开工作空间
        </button>
      )}
      <CoursePreview
        preview={preview}
        wordScope={scope}
        workspace={workspace}
        compact={false}
        layered={false}
        canManageHandouts
        teacherOwner
        canBrowseStudents={false}
        chat={{
          activeId: null,
          remove: noop,
          open: noop,
          totalCount: 0,
          hasMore: false,
          state: 'idle',
          onLoadMore: noop,
        }}
        chatFiles={{ add: noop, startDrag: noop }}
        attachments={[]}
        questions={[]}
        onTeacherVisibilityChange={noop}
        onDeleteMemory={async () => {}}
        onOpenPage={noop}
        onOpenPractice={noop}
        onOpenChatLecture={noop}
        onQuote={() => false}
        onRead={noop}
        agentAccess="read"
        practiceTools={{}}
        problemBank={null}
        courseSettings={null}
      />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Preview />);
