/** The authenticated staging entry can only open the in-memory sample bank. */
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ProblemPracticePage } from '../components/ProblemPracticePage';
import { getLocalRepository } from '../data/repository';
import { browserApp, setBrowserAccount } from '../data/browser-runtime';
import { SYNTARA_ARCHIVE_FORMAT, SYNTARA_ARCHIVE_VERSION } from '../data/archive';
import type { LocalProblem } from '../domain/models';
import { buildPreviewProblems } from './problem-preview-fixtures';
import { buildWordPreviewHistory } from './word-preview-history';
import { buildBankExamples, buildSubmission } from './bank-examples';
import { SubmissionControls } from './submitted';
import { buildEco101Preview } from './eco101-preview';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/compact-layout.css';
import '../components/course-preview.css';

const params = new URLSearchParams(window.location.search);
const hosted = import.meta.env.PROD;
if (
  hosted &&
  (!browserApp ||
    import.meta.env.VITE_SYNTARA_CHANNEL !== 'staging' ||
    params.get('preview') !== 'submitted')
)
  throw new Error('仅供测试服预览。');
const tablePreview = hosted || params.get('word-table') === '1';
if (import.meta.env.DEV && tablePreview && browserApp)
  setBrowserAccount('local-word-table-preview');
const gradingCheck = import.meta.env.DEV && params.get('grading-check') === '1';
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
  import.meta.env.DEV &&
  tablePreview &&
  !gradingCheck &&
  !params.has('bank') &&
  params.get('course') === 'eco101'
    ? buildEco101Preview({ ...common, courseId: 'eco101-preview-course' }, params.get('lang'))
    : undefined;
const bank = hosted || (tablePreview && !gradingCheck && params.has('bank'));
const csc108 = import.meta.env.DEV && bank && params.get('bank') === 'csc108';
const bundled = csc108
  ? (await import('../data/bundled-problem-snapshot')).bundledProblems
      .filter((p) => p.courseId === 'course-csc108-local')
      .map((p) => ({ ...p, courseId: common.courseId }))
  : undefined;
const problems: LocalProblem[] =
  bundled ??
  economics?.problems ??
  buildPreviewProblems(common, fixturePrefix, { tablePreview, gradingCheck });
const previewHistory =
  economics?.history ??
  (tablePreview && !gradingCheck && !csc108 ? buildWordPreviewHistory(now) : undefined);
const examples = bank && !csc108 ? buildBankExamples(common) : undefined;
if (examples) {
  const ids = ['a', 'items', 'last', 'count'];
  const example =
    '\n\n```python\ndef add_item(items):\n    items.append(7)\n\na = [2, 5]\nadd_item(a)\n```';
  problems.push(
    {
      ...common,
      id: 'word-bank-memory',
      type: 'fill_blank',
      title: '内存图 · 共享引用',
      publicContent: {
        type: 'fill_blank',
        stemTemplate:
          '在 append(7) 执行后、函数返回前，补全内存图。也可以从空白画布开始绘制。' + example,
        translations: {
          'en-US': {
            stemTemplate:
              'Complete the memory diagram after `append(7)` runs and before the function returns. You may also start with a blank canvas.' +
              example,
          },
        },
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
        presentation: { 'en-US': { analysis: 'Both variables refer to the same list.' } },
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
        translations: {
          'en-US': {
            stem: 'Write a question you would like to discuss in the next class. You can include equations, tables or images.',
          },
        },
      },
      grading: { type: 'short_answer', rubric: '清楚描述问题。' },
    },
    ...examples.problems,
  );
  // The expressions table has four half-mark rows. Multipart examples already
  // carry their own marks on each part.
  for (const problem of problems) {
    if (problem.type !== 'multipart')
      problem.sourceMarks ??= problem.id === 'word-table-signs' ? 2 : 5;
  }
  for (const [id, attempts] of examples.history) previewHistory?.set(id, attempts);
}
const submission =
  examples && previewHistory ? buildSubmission(problems, previewHistory, now) : undefined;
if (import.meta.env.DEV && !tablePreview) {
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
const initial =
  problems[Number(params.get('question')) - 1] ?? problems[hosted ? 13 : economics || bank ? 0 : 2];
const problemIds = problems.map((p) => p.id);
function sectionName(problem: LocalProblem, index: number) {
  if (!csc108) {
    if (index < 16) return '基础示例';
    if (index < 22) return '选择、判断与填空';
    if (index < 27) return '表格与追踪';
    return '编程与综合';
  }
  if (problem.type === 'choice')
    return problem.publicContent.selectionMode === 'multiple' ? '多选题' : '单选题';
  return problem.type === 'code' ? '代码题' : '简答题';
}
const sections = new Map<string, number[]>();
if (bank)
  problems.forEach((problem, i) => {
    const name = sectionName(problem, i);
    if (!sections.has(name)) sections.set(name, []);
    sections.get(name)!.push(i);
  });
const menu = Array.from(sections, ([name, indices]) => (
  <optgroup key={name} label={name + ' · ' + indices.length}>
    {indices.map((i) => (
      <option key={problems[i].id} value={problems[i].id}>
        {i + 1} · {problems[i].title}
      </option>
    ))}
  </optgroup>
));
export function Preview() {
  const [active, setActive] = useState(initial);
  const [submitted, setSubmitted] = useState(
    !!submission && (hosted ? params.get('submitted') !== '0' : params.get('submitted') === '1'),
  );
  const [reference, setReference] = useState<string>();
  function toggleSubmission() {
    if (submitted && hosted) params.set('submitted', '0');
    else if (submitted) params.delete('submitted');
    else params.set('submitted', '1');
    history.replaceState(null, '', '?' + params);
    setReference(undefined);
    setSubmitted(!submitted);
  }
  const navigate = useRef<(id: string) => void>(null);
  function selectProblem(problem: LocalProblem) {
    setReference(undefined);
    setActive(problem);
    params.set('question', String(problemIds.indexOf(problem.id) + 1));
    history.replaceState(null, '', '?' + params);
  }
  const picker = bank && (
    <select
      aria-label="按题型跳转"
      title={active.title}
      style={{
        width: 'min(38vw, 245px)',
        height: 26,
        padding: '0 6px',
        borderRadius: 6,
        color: '#245198',
        background: '#eaf1ff',
        fontSize: 13,
        textOverflow: 'ellipsis',
      }}
      value={active.id}
      onChange={(event) => navigate.current?.(event.target.value)}
    >
      {menu}
    </select>
  );
  return (
    <main
      className={embedded ? 'course-preview' : undefined}
      style={{ height: '100dvh', padding: embedded ? 0 : 12 }}
    >
      <ProblemPracticePage
        draftPreview={hosted}
        embedded={embedded}
        previewPicker={(before) => (
          <>
            {picker}
            {submission && (
              <SubmissionControls
                attempts={submission}
                active={active.id}
                submitted={submitted}
                toggle={() => before(toggleSubmission)}
                navigate={(id) => navigate.current?.(id)}
              />
            )}
          </>
        )}
        previewSubmission={
          submitted && submission
            ? {
                attempts: submission,
                reference,
                toggleReference: (label) =>
                  setReference((current) => (current === label ? undefined : label)),
              }
            : undefined
        }
        previewNavigationRef={bank ? navigate : undefined}
        onProblemChange={bank ? selectProblem : undefined}
        previewHistory={previewHistory}
        previewLocales={economics?.locales}
        problems={problems}
        launch={{
          problemIds,
          initialProblemId: tablePreview ? initial.id : problems[0].id,
          teacherPreview: tablePreview,
          language:
            economics?.language ??
            (tablePreview
              ? csc108 || initial.id === 'word-table-signs'
                ? 'en-US'
                : 'zh-CN'
              : undefined),
          title: csc108
            ? 'CSC108'
            : economics
              ? undefined
              : bank || params.has('question')
                ? '数学与程序设计 · 综合练习'
                : tablePreview
                  ? 'CSC108 · 基础类型与表达式'
                  : '全题型作答预览 · 本机样例',
        }}
        onBack={() => {
          if (hosted) {
            window.location.href = '/test/app';
            return;
          }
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
                : (examples?.hidden.get(problemId) ?? []),
          hasScript: false,
        })}
      />
    </main>
  );
}
if (import.meta.env.DEV) {
  const root = createRoot(document.getElementById('root')!);
  root.render(<Preview />);
  import.meta.hot?.dispose(() => root.unmount());
}
