import { BookOpen, FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { bookSchema } from '../../../../lib/teaching-activity';
import { gradeChoice } from '../../../../lib/word-choice';
import { fieldMark, gradeFill, isFill } from '../../../../lib/word-question';
import { wordDocument } from '../ai/workspace-word';
import LessonReader from '../components/LessonReader';
import { browserApp, setBrowserAccount } from '../data/browser-runtime';
import { choiceRanges } from '../data/choice-rows';
import { speedUpCourse, handoutTitle } from '../data/handout-exam';
import { openWord } from '../data/handout-template';
import type { Pen } from '../data/paper-ink';
import type { Lesson } from '../data/teaching-paper';
import '../tailwind.css';
import '../components/marble-tokens.css';
import '../styles.css';
import '../components/compact-layout.css';
import '../components/course-preview.css';
import '../components/word-editor.css';

if (!import.meta.env.DEV || !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname))
  throw new Error('仅供本机开发预览。');
if (browserApp) setBrowserAccount('local-handout-preview');

async function sample(): Promise<Lesson> {
  const { body, doc, element: w, zip } = await wordDocument();
  let sequence = 0;
  function line(text: string, heading = false, parent = body) {
    const id = String(++sequence).padStart(8, '0');
    const p = w('p'),
      run = w('r'),
      t = w('t');
    p.setAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml', 'w14:paraId', id);
    if (heading) {
      const props = w('rPr');
      props.append(w('b'));
      run.append(props);
    }
    t.textContent = text;
    run.append(t);
    p.append(run);
    parent.append(p);
    return id;
  }
  line('Parity and direct proofs', true);
  line('An integer is even if it can be written as 2k for some integer k.');
  line('We can use this definition to prove that a sum or a product is even.');
  line('Example：', true);
  line('Which expression is even for every integer n?');
  line('A. 2n + 1');
  line('B. 2n + 2');
  line('C. 2n + 3');
  line('Answer:', true);
  line('B');
  line('Since 2n + 2 = 2(n + 1), it is a multiple of two.');
  line('Exercise:', true);
  line('Prove that the sum of two even integers is even.');
  line('Answer:', true);
  line('Write the integers as 2a and 2b. Their sum is 2(a + b), where a + b is an integer.');

  // These questions use the same exclusive paragraph boundaries as authored handouts.
  const stem = line('Which integer is odd?');
  const options = ['12', '15', '18'].map((text) => line(text));
  const after = line('Next, write each integer in terms of its quotient and remainder.');
  const fill = line('Complete the equality 18 = 2 × ' + fieldMark('1') + '.');
  const endFill = line('The remainder after division by two is either zero or one.');
  const grid = line('Fill in the remainders when dividing by two.');
  const table = w('tbl');
  const columns = w('tblGrid');
  columns.append(w('gridCol', { w: '4200' }), w('gridCol', { w: '4200' }));
  table.append(columns);
  for (const pair of [
    ['Integer', 'Remainder'],
    ['12', fieldMark('1')],
    ['15', fieldMark('2')],
  ]) {
    const row = w('tr');
    for (const text of pair) {
      const cell = w('tc');
      line(text, false, cell);
      row.append(cell);
    }
    table.append(row);
  }
  body.append(table);
  const endGrid = line('The same argument also applies to negative integers.');
  const book = bookSchema.parse({
    version: 1,
    items: [],
    choices: [{ stem, options, after, multiple: false, points: 1, answers: [options[1]] }],
    fills: [
      {
        kind: 'fill',
        stem: fill,
        after: endFill,
        points: 1,
        fields: [{ id: '1', answer: '9', points: 1 }],
      },
      {
        kind: 'table',
        stem: grid,
        after: endGrid,
        points: 2,
        fields: [
          { id: '1', answer: '0', points: 1 },
          { id: '2', answer: '1', points: 1 },
        ],
      },
    ],
  });
  choiceRanges([...body.children], [...book.choices!, ...book.fills!]);
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  const file = new File(
    [await zip.generateAsync({ type: 'arraybuffer' })],
    'MAT102 Lecture 1.docx',
    {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  );
  return { file, book };
}

const example = await sample();
type Entry = {
  id: string;
  course: string;
  name: string;
  label: string;
  count: number;
  practice?: { fileHash: string; previousHash: string };
};
const requested = new URLSearchParams(location.search).get('lesson');
const library: Entry[] =
  requested === null
    ? []
    : await fetch('/.local-handouts/catalog.json', { cache: 'no-store' })
        .then(async (r) => {
          if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) return [];
          const entries: Entry[] = await r.json();
          return entries.filter(
            (e) => /^[A-Za-z0-9-]+$/.test(e.id) && speedUpCourse(e.course) === e.course,
          );
        })
        .catch(() => []);
const initial = {
  lesson: example,
  storage: 'local-handout-preview:sample-v1',
  practice: 'local-handout-preview:sample-v1',
  course: 'MAT102',
  entry: '',
};
async function fileLesson(file: File, entry?: Entry) {
  await openWord(file);
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const id = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
  const lesson: Lesson = { file, book: { version: 1, items: [] } };
  // Only a catalogued revision with matching bytes can share practice history.
  // Changed questions get new paragraph IDs. Page ink remains file-specific.
  const previous = library.find((e) => e.practice?.fileHash === id)?.practice?.previousHash;
  return {
    lesson,
    storage: 'local-handout-preview:' + id,
    practice:
      'local-handout-preview:' + (previous && /^[0-9a-f]{64}$/.test(previous) ? previous : id),
    course: entry?.course ?? speedUpCourse(file.name) ?? 'MAT102',
    entry: entry?.id ?? '',
  };
}
async function fromLibrary(e: Entry) {
  const response = await fetch('/.local-handouts/' + e.id + '.docx');
  if (!response.ok) throw new Error('未找到讲义。');
  return fileLesson(
    new File([await response.blob()], e.name, {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
    e,
  );
}
const first = requested ? library.find((e) => e.id === requested) : library[0];
const start =
  first && requested !== 'sample' ? await fromLibrary(first).catch(() => initial) : initial;

function Preview() {
  const [{ lesson, storage, practice, course, entry }, open] = useState(start);
  useEffect(() => {
    document.title = course + ' · 本机讲义预览';
  }, [course]);
  const picker = useRef<HTMLInputElement>(null);
  const [mode, pen] = useState<Pen>();
  const [page, onPage] = useState({ index: 1, count: 1, scale: 1 });
  const [zoom, setZoom] = useState(0);
  const [notice, notify] = useState('');
  const [busy, loading] = useState(false);
  async function select(file?: File | Entry) {
    loading(true);
    notify('');
    try {
      const next =
        file instanceof File ? await fileLesson(file) : file ? await fromLibrary(file) : initial;
      const url = new URL(location.href);
      url.searchParams.set('lesson', next.entry || 'sample');
      history.replaceState(null, '', url);
      pen(undefined);
      onPage({ index: 1, count: 1, scale: 1 });
      setZoom(0);
      open(next);
    } catch (error) {
      notify(error instanceof Error ? error.message : '无法打开这份讲义。');
    } finally {
      loading(false);
    }
  }
  return (
    <main className="course-preview" style={{ display: 'flex', height: '100dvh' }}>
      <section className="word-pane wl-workspace" data-mode="read">
        <header className="wl-bar wl-preview-bar">
          <BookOpen size={19} />
          {library.length > 0 ? (
            <>
              <select
                aria-label="课程"
                className="wl-course-select"
                disabled={busy}
                value={course}
                onChange={(e) => void select(library.find((x) => x.course === e.target.value))}
              >
                {Array.from(new Set(library.map((x) => x.course))).map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
              <select
                aria-label="讲义"
                className="wl-lecture-select"
                disabled={busy}
                value={entry}
                onChange={(e) => void select(library.find((x) => x.id === e.target.value))}
              >
                {!entry && <option value="">{handoutTitle(lesson.file.name, course)}</option>}
                {library
                  .filter((x) => x.course === course)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
              </select>
            </>
          ) : (
            <>
              <strong>{course}</strong>
              <span title={lesson.file.name}>{handoutTitle(lesson.file.name, course)}</span>
            </>
          )}
          <button
            disabled={busy}
            title="仅在本机读取 Word 讲义"
            onClick={() => picker.current?.click()}
          >
            <FolderOpen size={16} />
            打开 .docx
          </button>
          <input
            ref={picker}
            type="file"
            accept=".docx"
            hidden
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void select(file);
            }}
          />
          {lesson !== example && !entry && (
            <button disabled={busy} onClick={() => void select()}>
              返回示例
            </button>
          )}
        </header>
        {notice && (
          <div role="status" className="wl-bar">
            {notice}
            <button onClick={() => notify('')}>关闭</button>
          </div>
        )}
        <LessonReader
          key={storage}
          lesson={lesson}
          course={course}
          courseTitle={course === 'MAT102' ? '数学证明' : undefined}
          control={{ mode, pen, syncInk: false }}
          storage={storage}
          answers={{
            storage: practice,
            grade: async (q, selected, drawing) => {
              const result = isFill(q) ? gradeFill(q, selected, drawing) : gradeChoice(q, selected);
              if (!result) throw new Error('请检查作答内容和本机答案。');
              return result;
            },
          }}
          page={page}
          onPage={onPage}
          zoom={zoom}
          setZoom={setZoom}
          quote={() => notify('本机预览不发送聊天消息。')}
          fallback={<p role="alert">请重新选择 Word 文档或返回示例。</p>}
        />
      </section>
    </main>
  );
}
const root = createRoot(document.getElementById('root')!);
root.render(<Preview />);
import.meta.hot?.dispose(() => root.unmount());
