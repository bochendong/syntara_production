/** Local QA entry (offline unless the dev grading bridge is explicitly enabled). Vite's production entry remains index.html. */
import { createRoot } from 'react-dom/client';
import { ProblemPracticePage } from '../components/ProblemPracticePage';
import { getLocalRepository } from '../data/repository';
import { browserApp, setBrowserAccount } from '../data/browser-runtime';
import { SYNTARA_ARCHIVE_FORMAT, SYNTARA_ARCHIVE_VERSION } from '../data/archive';
import { buildPreviewProblems } from './problem-preview-fixtures';
import { buildWordPreviewHistory } from './word-preview-history';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/compact-layout.css';
import '../components/course-preview.css';

if (!import.meta.env.DEV) throw new Error('仅供本机开发预览。');
const params = new URLSearchParams(window.location.search);
const tablePreview = params.get('word-table') === '1';
if (tablePreview && browserApp) setBrowserAccount('local-word-table-preview');
const gradingCheck = params.get('grading-check') === '1';
const embedded = tablePreview || params.get('embedded') === '1';
const fixturePrefix = gradingCheck ? 'browser-grading-qa' : 'handwriting-qa';
const now = Date.now();
const previewHistory = tablePreview && !gradingCheck ? buildWordPreviewHistory(now) : undefined;
const common = {
  courseId: `${fixturePrefix}-course`,
  notebookId: null,
  status: 'published' as const,
  difficulty: 'medium' as const,
  tags: [],
  createdAt: now,
  updatedAt: now,
};
const problems = buildPreviewProblems(common, fixturePrefix, { tablePreview, gradingCheck });
if (!tablePreview) {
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
}
function Preview() {
  return (
    <main
      className={embedded ? 'course-preview' : undefined}
      style={{ height: '100dvh', padding: embedded ? 0 : 12 }}
    >
      <ProblemPracticePage
        embedded={embedded}
        previewHistory={previewHistory}
        problems={problems}
        launch={{
          problemIds: problems.map((p) => p.id),
          initialProblemId: tablePreview
            ? (problems[Number(params.get('question')) - 1] ?? problems[2]).id
            : problems[0].id,
          teacherPreview: tablePreview,
          language: tablePreview && !params.has('question') ? 'en-US' : undefined,
          title: params.has('question')
            ? '数学与程序设计 · 综合练习'
            : tablePreview
              ? 'CSC108 · 基础类型与表达式'
              : '全题型作答预览 · 本机样例',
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
