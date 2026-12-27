/** Local QA entry (offline unless the dev grading bridge is explicitly enabled). Vite's production entry remains index.html. */
import { createRoot } from 'react-dom/client';
import { ProblemPracticePage } from '../components/ProblemPracticePage';
import { getLocalRepository } from '../data/repository';
import type { LocalProblem } from '../domain/models';
import { SYNTARA_ARCHIVE_FORMAT, SYNTARA_ARCHIVE_VERSION } from '../data/archive';
import { buildAdditionalPreviewProblems } from './problem-preview-fixtures';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/compact-layout.css';
import '../components/course-preview.css';

if (!import.meta.env.DEV) throw new Error('仅供本机开发预览。');
const params = new URLSearchParams(window.location.search);
const gradingCheck = params.get('grading-check') === '1';
const embedded = params.get('embedded') === '1';
const fixturePrefix = gradingCheck ? 'browser-grading-qa' : 'handwriting-qa';
const now = Date.now();
const common = {
  courseId: `${fixturePrefix}-course`,
  notebookId: null,
  status: 'published' as const,
  difficulty: 'medium' as const,
  tags: [],
  createdAt: now,
  updatedAt: now,
};
const problems: LocalProblem[] = [
  {
    ...common,
    id: `${fixturePrefix}-single`,
    title: '单题 · 手写证明',
    type: gradingCheck ? 'short_answer' : 'proof',
    publicContent: {
      type: gradingCheck ? 'short_answer' : 'proof',
      stem: gradingCheck
        ? '计算 $2+2$，只写出结果。'
        : '证明：若 $f:A \\to B$ 与 $g:B \\to C$ 都是单射，则 $g \\circ f$ 也是单射。',
    },
    grading: gradingCheck
      ? { referenceAnswer: '4', points: 5 }
      : {
          type: 'proof',
          referenceProof:
            '设 $x_1,x_2\\in A$ 且 $(g\\circ f)(x_1)=(g\\circ f)(x_2)$。由于 $g$ 是单射，得 $f(x_1)=f(x_2)$；又由于 $f$ 是单射，得 $x_1=x_2$。因此 $g\\circ f$ 是单射。',
        },
  },
  {
    ...common,
    id: `${fixturePrefix}-parts`,
    title: '小问 · 手写解答',
    type: 'multipart',
    publicContent: {
      type: 'multipart',
      stem: '设 $f(x)=x^2$。请回答下面各问。',
      parts: [
        {
          label: 'i',
          type: 'short_answer',
          points: 5,
          prompt: '在实数集上，$f$ 是单射吗？说明理由。',
          content: { type: 'short_answer', stem: '在实数集上是单射吗？' },
        },
        {
          label: 'ii',
          type: gradingCheck ? 'short_answer' : 'proof',
          points: 5,
          prompt: gradingCheck
            ? '计算 $2+2$，只写出结果。'
            : '限制定义域为非负实数后，证明 $f$ 是单射。',
          content: {
            type: gradingCheck ? 'short_answer' : 'proof',
            stem: gradingCheck ? '计算 $2+2$，只写出结果。' : '证明限制定义域后是单射。',
          },
        },
      ],
    },
    grading: {
      type: 'multipart',
      parts: [
        {
          label: 'i',
          grading: {
            type: 'short_answer',
            referenceAnswer: '不是单射：$1$ 和 $-1$ 不同，但 $f(1)=f(-1)=1$。',
          },
        },
        {
          label: 'ii',
          grading: gradingCheck
            ? { type: 'short_answer', referenceAnswer: '4' }
            : {
                type: 'proof',
                referenceProof:
                  '若 $x,y\\ge 0$ 且 $x^2=y^2$，则 $x=\\sqrt{x^2}=\\sqrt{y^2}=y$。因此 $f$ 限制在非负实数上是单射。',
              },
        },
      ],
    },
  },
  ...buildAdditionalPreviewProblems(common, fixturePrefix),
];
const repo = await getLocalRepository();
await repo.importArchive({
  format: SYNTARA_ARCHIVE_FORMAT,
  version: SYNTARA_ARCHIVE_VERSION,
  exportedAt: now,
  source: { kind: 'postgresql' },
  courses: [
    {
      id: common.courseId,
      name: '手写作答本机试用',
      description: '离线 QA 样例',
      language: 'zh-CN',
      tags: [],
      purpose: 'university',
      university: null,
      courseCode: null,
      createdAt: now,
      updatedAt: now,
    },
  ],
  notebooks: [],
  notebookPages: [],
  markdownSections: [],
  problems,
  problemAttempts: [],
  problemProgress: [],
  conversations: [],
  messages: [],
  studyMemories: [],
  assets: [],
  pageAssets: [],
  notebookAssets: [],
  missingAssetPaths: [],
});
function Preview() {
  return (
    <main
      className={embedded ? 'course-preview' : undefined}
      style={{ height: '100dvh', padding: embedded ? 0 : 12 }}
    >
      <ProblemPracticePage
        embedded={embedded}
        problems={problems}
        launch={{
          problemIds: problems.map((p) => p.id),
          initialProblemId: problems[0].id,
          title: '全题型作答预览 · 本机样例',
        }}
        onBack={() => {
          window.location.href = embedded
            ? '/handwriting-preview.html?embedded=1'
            : '/handwriting-preview.html';
        }}
        loadHiddenTests={async (problemId, part) => ({
          cases:
            problemId === `${fixturePrefix}-code`
              ? [
                  { expression: 'sum_positive([-5, -1, 0])', expected: '0' },
                  { expression: 'sum_positive([7, 7, -3])', expected: '14' },
                ]
              : problemId === `${fixturePrefix}-code-slots` ||
                  (problemId === `${fixturePrefix}-mixed-parts` && part === 'f')
                ? [{ expression: 'count_even([-2, 1, 4])', expected: '2' }]
                : [],
          hasScript: false,
        })}
      />
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Preview />);
import.meta.hot?.dispose(() => root.unmount());
