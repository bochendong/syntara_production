// Local browser fixture. All student data is synthetic and stays on this page.
import { createRoot } from 'react-dom/client';
import { StudentFiles } from '../src/components/StudentFiles';
import { useCoursePreview } from '../src/components/WorkspaceFrame';
import { studentFolder } from '../src/lib/course-files';
import { setBrowserAccount } from '../src/data/browser-runtime';
import '../src/styles.css';
import '../src/components/course-preview.css';
import '../src/components/marble-tokens.css';

if (
  !import.meta.env.DEV ||
  !['localhost', '127.0.0.1'].includes(location.hostname) ||
  '__TAURI_INTERNALS__' in window
)
  throw Error('只供本地预览');
setBrowserAccount('student-folder-fixture');
const createdAt = '2026-09-16T13:05:00Z';
const attempt = { id: 'attempt', createdAt, status: 'passed', score: 1 };
const title = '统计列表中偶数的个数';
const memories = [
  ['循环边界', '能用 range(len(values)) 访问列表的每一个位置，已能独立处理空列表。'],
  ['遍历列表', '需要使用元素位置时用下标，只需要元素本身时直接遍历。'],
  ['计数器初始化', '已能在循环外初始化计数器，接下来练习同时维护两个统计量。'],
].map(([title, text], i) => ({
  id: String(i),
  kind: 'learning',
  title,
  text,
  updatedAt: Date.parse(createdAt),
  sourceReferences: ['concept:列表遍历'],
}));
const fetchLocal = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  if (url.origin === location.origin && url.pathname === '/__syntara_preview/status')
    return fetchLocal(input, init);
  if (url.pathname !== '/api/native/v1/store') throw Error('模拟课程仅支持学生目录');
  const params = url.searchParams;
  if (params.has('studentsOf'))
    return Response.json({
      insights: true,
      total: 3,
      terms: [
        {
          key: '2026-fall',
          label: '2026 秋季',
          students: [
            { userId: 's1', name: '林晓' },
            { userId: 's2', name: '陈星' },
          ],
        },
        { key: '2026-summer', label: '2026 夏季', students: [{ userId: 's3', name: '周宁' }] },
      ],
    });
  const hasData = params.get('userId') === 's1';
  if (params.get('folder') === 'memories')
    return Response.json({ memories: hasData ? memories : [] });
  if (params.get('folder') === 'problems')
    return Response.json({
      problems: hasData
        ? [
            {
              id: 'problem',
              title,
              chapterName: '列表与循环',
              status: 'passed',
              attemptCount: 1,
              lastAttemptAt: createdAt,
            },
          ]
        : [],
    });
  if (params.has('attemptId'))
    return Response.json({
      attempt: {
        ...attempt,
        title,
        language: 'python',
        answer: { code: 'def count_even(values):\n    return sum(n % 2 == 0 for n in values)' },
        result: null,
        activeDurationMs: 56000,
      },
    });
  return Response.json({ attempts: [attempt], total: 1, page: 1, pageSize: 10 });
};
function Demo() {
  const preview = useCoursePreview(true);
  return (
    <main
      style={{
        height: '100dvh',
        display: 'flex',
        background: '#f4f6fa',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <header style={{ padding: '18px', fontSize: 14, color: '#4b5b75' }}>
        CSC 108 · 教师视角 · 本地模拟数据
      </header>
      <div
        className="course-preview"
        style={{
          position: 'relative',
          border: '1px solid #e7e7e9',
          overflow: 'hidden',
          width: 'min(100%, 800px)',
          minHeight: 0,
          flex: 1,
          background: 'white',
          borderRadius: '16px',
          marginBottom: 18,
        }}
      >
        <StudentFiles
          teacherOwner
          preview={preview}
          courseId="fixture"
          courseName="CSC 108"
          folder={studentFolder(preview.folder) ? preview.folder : '学生'}
        />
      </div>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Demo />);
