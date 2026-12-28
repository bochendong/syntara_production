/** Loopback-only entry. See scripts/learn/preview-word-papers.mjs. */
import { createRoot } from 'react-dom/client';
import { useMemo, useRef, useState } from 'react';
import { ProblemPracticePage } from '../components/ProblemPracticePage';
import type { LocalProblem } from '../domain/models';
import { groupExamProblem } from '../components/problem-bank/ut/edition';
import { localizeProblem, type ProblemContentLanguage } from '../lib/problem-language';
import { createTeacherPracticeStore } from '../data/teacher-practice-store';
import { setBrowserAccount } from '../data/browser-runtime';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/compact-layout.css';
import '../components/course-preview.css';

if (!import.meta.env.DEV || location.hostname !== '127.0.0.1') throw new Error('仅供本地核对');
setBrowserAccount('word-paper-local-review');
const params = new URLSearchParams(location.search);
type Bank = {
  name: string;
  courses: Array<{ name: string; count: number }>;
  problems: LocalProblem[];
  numbers: (string | null)[];
};
function Review({ name, courses, problems, numbers }: Bank) {
  const [active, setActive] = useState(problems[Number(params.get('n')) - 1] ?? problems[0]);
  const [start, setStart] = useState(active);
  const [open, setOpen] = useState(true);
  const navigate = useRef<(id: string) => void>(null);
  const [store] = useState(() => createTeacherPracticeStore(problems));
  const [language, setLanguage] = useState<ProblemContentLanguage>(
    params.get('lang') === 'zh' ? 'zh-CN' : 'en-US',
  );
  const titles = useMemo(
    () =>
      problems.map((p) =>
        [localizeProblem(p, language).chapterName, localizeProblem(p, language).title.slice(0, 100)]
          .filter(Boolean)
          .join(' · '),
      ),
    [language, problems],
  );
  function selectProblem(problem: LocalProblem) {
    setActive(problem);
    if (params.has('single')) return;
    params.set('n', String(problems.indexOf(problem) + 1));
    history.replaceState(null, '', '?' + params);
  }
  return (
    <div
      style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: '#f5f6f8' }}
    >
      {!params.has('single') && (
        <footer
          style={{
            order: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '7px 12px',
            fontSize: 13,
            borderTop: '1px solid #dde3ea',
            color: '#25354d',
            background: 'white',
          }}
        >
          <span
            title="测试服公开题目快照及本地修订，作答仅限本次窗口"
            style={{ whiteSpace: 'nowrap', color: '#275899' }}
          >
            本地核对
          </span>
          <select
            aria-label="切换课程"
            style={{ maxWidth: '42%', fontWeight: 600 }}
            value={name}
            onChange={(e) => {
              params.set('course', e.target.value);
              params.delete('n');
              location.search = params.toString();
            }}
          >
            {courses.map((c) => (
              <option value={c.name} key={c.name}>
                {c.name} · {c.count}
              </option>
            ))}
          </select>
          <select
            aria-label="选择题目"
            style={{ minWidth: 0, flex: 1 }}
            value={active.id}
            onChange={(e) => {
              // Let onProblemChange update the picker and URL only after a successful save.
              if (open) return navigate.current?.(e.target.value);
              const problem = problems.find((p) => p.id === e.target.value)!;
              selectProblem(problem);
              setStart(problem);
              setOpen(true);
            }}
          >
            {problems.map((p, i) => (
              <option key={p.id} value={p.id}>
                {numbers[i] ? '#' + numbers[i] : i + 1} · {titles[i]}
              </option>
            ))}
          </select>
        </footer>
      )}
      <main className="course-preview" style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {open ? (
          <ProblemPracticePage
            previewNavigationRef={navigate}
            problems={problems}
            embedded
            launch={{
              problemIds: problems.map((p) => p.id),
              initialProblemId: start.id,
              teacherPreview: true,
              title: name,
              language,
            }}
            teacherPracticeStore={store}
            onLanguageChange={(value) => {
              setLanguage(value);
              params.set('lang', value === 'zh-CN' ? 'zh' : 'en');
              history.replaceState(null, '', '?' + params);
            }}
            onProblemChange={selectProblem}
            onBack={() => setOpen(false)}
          />
        ) : (
          <button
            style={{ margin: '2em' }}
            onClick={() => {
              setStart(active);
              setOpen(true);
            }}
          >
            继续核对 · {name}
          </button>
        )}
      </main>
    </div>
  );
}
const root = createRoot(document.getElementById('root')!);
async function load() {
  const query = new URLSearchParams({ course: params.get('course') ?? 'UTM-ECO101WA' });
  if (params.has('single')) query.set('single', params.get('single')!);
  const response = await fetch('/local-paper?' + query, { headers: { 'X-Local-Review': '1' } });
  if (!response.ok) throw new Error();
  const bank: Bank = await response.json();
  root.render(<Review {...bank} problems={bank.problems.map(groupExamProblem)} />);
}
load().catch(() => root.render(<p>请使用本地核对服务启动时生成的链接打开试卷。</p>));
import.meta.hot?.dispose(() => root.unmount());
