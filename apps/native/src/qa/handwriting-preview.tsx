/** Local QA entry (offline unless the dev grading bridge is explicitly enabled). Vite's production entry remains index.html. */
import { createRoot } from 'react-dom/client';
import { ProblemPracticePage } from '../components/ProblemPracticePage';
import { getLocalRepository } from '../data/repository';
import { browserApp, setBrowserAccount } from '../data/browser-runtime';
import { SYNTARA_ARCHIVE_FORMAT, SYNTARA_ARCHIVE_VERSION } from '../data/archive';
import type { LocalProblem } from '../domain/models';
import { buildPreviewProblems } from './problem-preview-fixtures';
import { buildWordPreviewHistory } from './word-preview-history';
import { buildEco101Preview } from './eco101-preview';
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
const common = {
  courseId: `${fixturePrefix}-course`,
  notebookId: null,
  status: 'published' as const,
  difficulty: 'medium' as const,
  tags: [],
  createdAt: now,
  updatedAt: now,
};
const economics =
  tablePreview && !gradingCheck && !params.has('bank') && params.get('course') === 'eco101'
    ? buildEco101Preview({ ...common, courseId: 'eco101-preview-course' }, params.get('lang'))
    : undefined;
const problems: LocalProblem[] =
  economics?.problems ??
  buildPreviewProblems(common, fixturePrefix, { tablePreview, gradingCheck });
const previewHistory =
  economics?.history ?? (tablePreview && !gradingCheck ? buildWordPreviewHistory(now) : undefined);
if (tablePreview && params.has('bank')) {
  const ids = ['a', 'items', 'last', 'count'];
  problems.push(
    {
      ...common,
      id: 'word-bank-memory',
      type: 'fill_blank',
      title: '内存图 · 共享引用',
      publicContent: {
        type: 'fill_blank',
        stemTemplate:
          '在 append(7) 执行后、函数返回前，补全内存图。也可以从空白画布开始绘制。\n\n```python\ndef add_item(items):\n    items.append(7)\n\na = [2, 5]\nadd_item(a)\n```',
        blanks: ids.map((id) => ({ id, answerKind: 'text' })),
        memoryDiagram: {
          frames: ['__main__', 'add_item'],
          variables: [
            { name: 'a', reference: { blankId: 'a' } },
            { name: 'items', frame: 1, reference: { blankId: 'items' } },
          ],
          objects: [
            { id: 'id1', pythonType: 'list', value: ['id2', 'id3', { blankId: 'last' }] },
            ...['2', '5', '7'].map((value, i) => ({
              id: 'id' + (i + 2),
              pythonType: 'int',
              value,
            })),
          ],
          listCount: { blankId: 'count' },
        },
      },
      grading: {
        type: 'fill_blank',
        blanks: ids.map((id, i) => ({ id, acceptedAnswers: [['id1', 'id1', 'id4', '1'][i]] })),
        analysis: '两个变量引用同一个列表。',
      },
    },
    {
      ...common,
      id: 'word-bank-open',
      type: 'short_answer',
      title: '开放题 · 无参考答案',
      publicContent: {
        type: 'short_answer',
        stem: '写出一个你想在下次课讨论的问题。可以附上公式、表格或图片。',
      },
      grading: { type: 'short_answer', rubric: '清楚描述问题。' },
    },
  );
}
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
        previewLocales={economics?.locales}
        problems={problems}
        launch={{
          problemIds: problems.map((p) => p.id),
          initialProblemId: tablePreview
            ? (problems[Number(params.get('question')) - 1] ?? problems[economics ? 0 : 2]).id
            : problems[0].id,
          teacherPreview: tablePreview,
          language: economics
            ? economics.language
            : tablePreview && !params.has('question')
              ? 'en-US'
              : undefined,
          title: economics
            ? undefined
            : params.has('question')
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
