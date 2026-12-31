import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ProblemWordLoader } from '../components/problem-bank/word-file';

import type { ProblemWord } from '../../../../lib/problem-bank/word-source';
import { ProblemEditor } from '../components/CourseContentEditor';
import { CourseModal } from '../components/CourseModal';
import '../components/course-content-manager.css';
import '../components/problem-bank/bank-problem-editor.css';
import type { LocalProblem } from '../domain/models';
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
// Exercise the actual authoring component with a disposable, in-memory bank.
const docs = new Map<string, ProblemWord>();
async function loadPreviewWord(_: string, __: string, source: string) {
  const doc = docs.get(source);
  if (!doc) throw Error('预览原稿不存在');
  return doc;
}
function BankPreview() {
  const [problem, setProblem] = useState<LocalProblem>({
    id: 'qa-bank',
    courseId: 'qa',
    notebookId: null,
    status: 'draft',
    difficulty: 'easy',
    tags: [],
    createdAt: 0,
    updatedAt: 0,
    title: '列表与函数',
    type: 'multipart',
    publicContent: {
      type: 'multipart',
      stem: '请完成下面四道题。',
      assets: {
        images: [
          {
            id: 'qa-image',
            role: 'context',
            alt: '列表图示',
            src:
              'data:image/svg+xml;charset=utf-8,' +
              encodeURIComponent(
                '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="36"><rect x="1" y="1" width="148" height="34" stroke="#557799" fill="#eef5ff"/><text x="25" y="24" font-size="18">[ 2, 5 ]</text></svg>',
              ),
          },
        ],
      },
      parts: [
        {
          label: 'a',
          points: 2,
          content: {
            type: 'choice',
            stem: '列表 `[2, 5]` 中有几个元素？',
            selectionMode: 'single',
            options: [
              { id: 'one', label: '1' },
              { id: 'two', label: '2' },
              { id: 'three', label: '3' },
            ],
          },
        },
        {
          label: 'b',
          points: 3,
          content: { type: 'short_answer', stem: '已知 $f(x)=x^2$，请解释计算过程。' },
        },
        {
          label: 'c',
          points: 2,
          content: {
            type: 'table',
            stem: '请填写输出。',
            columns: [
              { id: 'a', role: 'given', header: '输入', cellKind: 'text' },
              { id: 'b', role: 'answer', header: '输出', cellKind: 'text' },
            ],
            rows: [
              { id: 'r1', cells: { a: '示例数据' } },
              { id: 'r2', cells: { a: '示例二' } },
            ],
          },
        },
        {
          label: 'd',
          points: 3,
          content: {
            type: 'fill_blank',
            blankLayout: 'inline',
            stemTemplate:
              '已知 `a = [2, 5]`，请填写下列表达式的值。\n`a[0]` = {{1}}，`a[-1]` = {{2}}，`sum(a)` = {{3}}。',
            blanks: [
              { id: '1', answerKind: 'number' },
              { id: '2', answerKind: 'number' },
              { id: '3', answerKind: 'number' },
            ],
          },
        },
      ],
    },
    grading: {
      type: 'multipart',
      parts: [
        { label: 'a', grading: { type: 'choice', correctOptionIds: ['two'] } },
        { label: 'b', grading: { type: 'short_answer', referenceAnswer: '保留评分依据' } },
        {
          label: 'c',
          grading: {
            type: 'table',
            cells: [{ rowId: 'r1', colId: 'b', acceptedAnswers: ['测试值'] }],
          },
        },
        {
          label: 'd',
          grading: {
            type: 'fill_blank',
            blanks: [
              { id: '1', acceptedAnswers: ['2'], matcher: 'numeric_tolerance' },
              { id: '2', acceptedAnswers: ['5'], matcher: 'numeric_tolerance' },
              { id: '3', acceptedAnswers: ['7'], matcher: 'numeric_tolerance' },
            ],
          },
        },
      ],
    },
  });
  const [open, setOpen] = useState(true);
  if (!open)
    return (
      <>
        <button onClick={() => setOpen(true)}>重新打开题目</button>

        <pre>{JSON.stringify(problem, null, 2)}</pre>
      </>
    );
  return (
    <CourseModal title="编辑题目" onClose={() => setOpen(false)}>
      <div className="bank-problem-editor">
        <ProblemEditor
          returnMode="做题"
          courseId="qa"
          targets={{ chapters: [], notebooks: [] }}
          problem={problem}
          onDirty={noop}
          onClose={() => setOpen(false)}
          onSaved={noop}
          persist={async (_, __, { wordFile, ...patch }) => {
            if (!wordFile) throw Error('缺少原稿');
            const wordSource = crypto.randomUUID();
            docs.set(wordSource, wordFile);
            setProblem({
              ...problem,
              ...patch,
              publicContent: { ...patch.publicContent, wordSource },
            });
            return { saved: true, wordSource };
          }}
        />
      </div>
    </CourseModal>
  );
}
createRoot(document.getElementById('root')!).render(
  params.has('bank') ? (
    <ProblemWordLoader.Provider value={loadPreviewWord}>
      <BankPreview />
    </ProblemWordLoader.Provider>
  ) : (
    <Preview />
  ),
);
