// Local-only, scripted interaction. All edits live in React state until reset.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  LockKeyhole,
  NotebookPen,
  RotateCcw,
} from 'lucide-react';
import { NativeLearningActions } from '../src/components/NativeLearningActions';
import { ChatRichText } from '../src/components/chat-rich/ChatRichText';
import { marbleImages } from '../src/lib/learning-action-marbles';
import { WorkspaceFrame, useCoursePreview, type Preview } from '../src/components/WorkspaceFrame';
import { CourseFileHeader, CourseFilePath, FileItem } from '../src/components/CourseFileHeader';
import { workspaceFolders, bankFolders, folderTrail } from '../src/lib/course-files';
import folderIcon from '../src/assets/course-files/folder.png?url';
import book from '../src/assets/course-files/book.svg';
import doc from '../src/assets/course-files/document.svg';
import clipboard from '../src/assets/course-files/clipboard.svg';
import memory from '../src/assets/course-files/lightbulb.svg';
import '../src/components/marble-tokens.css';
import '../src/styles.css';
import '../src/components/course-preview.css';
import './workspace-agent.css';

if (
  !import.meta.env.DEV ||
  !['127.0.0.1', 'localhost'].includes(location.hostname) ||
  '__TAURI_INTERNALS__' in window
)
  throw Error('仅供本机模拟演示');

const sources = {
  attempt: {
    folder: '题库',
    name: '练习 04 · 二分查找',
    icon: clipboard,
    body: '在有序列表 [2, 5, 8, 12, 16, 23, 38] 中查找 16，返回它的下标。若找不到，返回 −1。',
  },
  lecture: {
    folder: '讲义',
    name: '第 10 章 · 查找与排序',
    icon: book,
    body: '使用闭区间 [left, right] 时，左右端点都是候选位置。只有 left > right 时，候选区间才为空。\n\n每次检查中点。若中间值小于目标，就把左端点移到 mid + 1。若大于目标，就把右端点移到 mid − 1。',
  },
  note: {
    folder: '笔记',
    name: '二分查找 · 课堂笔记.docx',
    icon: doc,
    body: '每轮比较中间的数，排除一半候选位置。\n\n我容易忘记最后一个数要不要比。下次试试用只有一个元素的列表检查。',
  },
  memory: {
    folder: '记忆',
    name: '循环边界',
    icon: memory,
    body: '上次复习时，我容易混淆闭区间和左闭右开区间的退出条件。用只有一个元素的例子最容易看明白。',
  },
} as const;
type Source = keyof typeof sources;
const first = '二分查找第 4 题，我后来做对了吗？对照讲义和我的笔记，帮我看看第一次错在哪。';
const summary =
  '易错点 · 最后一个候选位置\n闭区间 [left, right] 要用 while left <= right。两端相等时还剩一个数，需要再比较一次。\n自测：在 [16] 里找 16，结果应为下标 0。';
const review =
  '**第二次做对了，返回的下标是 4。** [^w1] 第一次返回了 `-1`，因为你写的 `while left < right` 提前结束了。\n\n你在笔记里问过「最后一个数要不要比」。[^w3] 按讲义的闭区间写法，**还要比一次**。[^w2] 看最后一步就很清楚。';
const practice =
  '在列表 `[16]` 里查找 16。初始时 `left = right = 0`。如果仍用 `while left < right`，程序会返回什么？';
type Turn = { question: string; text: string; refs: Source[]; trace?: boolean; proposal?: boolean };
function reply(question: string, readOnly: boolean, saved: boolean): Turn {
  const turn = (text: string, refs: Source[], extra?: Partial<Turn>) => ({
    question,
    text,
    refs,
    ...extra,
  });
  if (/(改|删|写|更新).*(讲义|题面|成绩|得分)/.test(question))
    return turn('讲义、题面和成绩只允许查阅。你可以把更正建议整理到个人课堂笔记里。', []);
  if (/整理|保存|追加|写入|记到|记下|加到/.test(question)) {
    if (saved) return turn('这段总结已经在本次演示的课堂笔记末尾了。', ['note']);
    if (readOnly)
      return turn(
        '当前是**只读**模式，笔记没有改动。切换到「修改需确认」后，重新发送请求就能预览。',
        ['note'],
      );
    return turn(
      '我准备把这个易错点追加到你的课堂笔记末尾。可以先展开预览，确认后再写入。',
      ['note'],
      { proposal: true },
    );
  }
  if (/类似|出题|练习|考我/.test(question)) return turn(practice, ['attempt']);
  if (/^(-1|−1|0)$/.test(question))
    return turn(
      (question === '0' ? '0 是正确下标，但这段代码会返回 **−1**。' : '答对了，返回 **−1**。') +
        '因为 0 < 0 不成立，循环一次都没执行。改成 `<=` 就能检查下标 0。',
      ['lecture'],
    );
  if (/记忆|薄弱/.test(question))
    return turn(
      '你上次记下的难点是**区间的右端点算不算在里面**。闭区间 `[left, right]` 在两端相等时还有一个元素，左闭右开区间 `[left, right)` 在这时已经空了。',
      ['memory', 'lecture'],
    );
  if (/第.?4|二分|错|改对|正误|提交|为什么|讲义/.test(question))
    return turn(review, ['attempt', 'lecture', 'note'], { trace: true });
  if (/笔记/.test(question))
    return turn(sources.note.body + (saved ? '\n\n' + summary : ''), ['note']);
  return turn('这段模拟对话可以查二分查找的作答记录、讲义和笔记。', []);
}
const steps = [
  [0, 6, 3, '12 < 16，继续看右半边。'],
  [4, 6, 5, '23 > 16，继续看左半边。'],
  [4, 4, 4, '只剩下标 4。用 ≤ 才会检查到 16。'],
] as const;
function Trace() {
  const [step, setStep] = useState(2);
  const [low, high, mid, caption] = steps[step];
  return (
    <section className="demo-trace">
      <div className="trace-head">
        <strong>查找 16</strong>
        <span>
          left = {low}　right = {high}
        </span>
        <button aria-label="上一步" disabled={!step} onClick={() => setStep(step - 1)}>
          <ChevronLeft />
        </button>
        {step + 1} / 3
        <button aria-label="下一步" disabled={step === 2} onClick={() => setStep(step + 1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="numbers">
        {[2, 5, 8, 12, 16, 23, 38].map((n, i) => (
          <div key={n} className={i === mid ? 'mid' : i < low || i > high ? 'out' : ''}>
            <b>{n}</b>
            <small>{i}</small>
          </div>
        ))}
      </div>
      <div aria-live="polite">{caption}</div>
    </section>
  );
}
const ids = Object.keys(sources) as Source[];
function DemoLibrary({ preview, show }: { preview: Preview; show: (id: Source) => void }) {
  const { folder, navigate, query, setQuery } = preview;
  const match = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const folders = (
    folder === null ? workspaceFolders : folder === '题库' ? bankFolders : []
  ).filter(match);
  const rows = ids.filter((id) => {
    if (query.trim() && !folder) return match(sources[id].name);
    if (!folder) return preview.tabs.some((tab) => tab.id === id);
    return (
      match(sources[id].name) &&
      ((folder === sources[id].folder && folder !== '题库') ||
        (id === 'attempt' && preview.bankPage))
    );
  });
  const trail = folderTrail(folder, []);
  return (
    <div className="cp-library" data-view={preview.fileView}>
      <CourseFileHeader
        navigation={preview}
        title={folder ?? 'CSC 108'}
        search={{ label: '搜索资料', value: query, onChange: setQuery }}
      />
      <div className="cf-scroll" key={folder}>
        {folders.length > 0 && (
          <div className="cf-items cf-folders">
            {folders.map((name) => (
              <FileItem key={name} name={name} icon={folderIcon} onOpen={() => navigate(name)} />
            ))}
          </div>
        )}
        {rows.length > 0 && !folder && !query && <h3>已打开</h3>}
        <div className="cf-items">
          {rows.map((id) => (
            <FileItem
              key={id}
              name={sources[id].name}
              icon={sources[id].icon}
              onOpen={() => show(id)}
            />
          ))}
        </div>
        {!rows.length && !folders.length && (
          <p>{query ? '没有匹配的资料。' : '此文件夹暂无模拟资料。'}</p>
        )}
      </div>
      <CourseFilePath
        courseName="CSC 108"
        trail={trail}
        navigate={navigate}
        searching={!!query}
        summary={folders.length + rows.length + ' 项'}
      />
    </div>
  );
}
function Demo({ restart }: { restart: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([reply(first, false, false)]);
  const [phase, setPhase] = useState(0);
  const [draft, setDraft] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [saved, setSaved] = useState(false);
  const preview = useCoursePreview();
  const open = preview.shown;
  const selected = ids.find((id) => id === preview.active);
  const [compact, setCompact] = useState(() => window.innerWidth <= 830);
  useEffect(() => {
    const resize = () => setCompact(window.innerWidth <= 830);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const log = useRef<HTMLDivElement>(null);
  const last = turns.at(-1)!;
  const busy = phase < last.refs.length;
  const file = selected && sources[selected];
  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(() => setPhase((p) => p + 1), 650);
    return () => window.clearTimeout(id);
  }, [busy, phase]);
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, phase, saved]);
  function send(text: string) {
    if (!text.trim() || busy) return;
    setTurns([...turns, reply(text.trim(), readOnly, saved)]);
    setPhase(0);
    setDraft('');
  }
  function show(id: Source) {
    const name = sources[id].name;
    if (id === 'attempt')
      preview.show({ kind: 'problem', id, problemId: id, title: name, series: '练习 04', name });
    else preview.show({ id, name, kind: id === 'note' ? 'doc' : 'note' });
  }
  return (
    <main className="agent-demo" data-open={open} data-full={open && (compact || preview.expanded)}>
      <section className="demo-chat" inert={open && (compact || preview.expanded)}>
        <header>
          <img src={marbleImages.blue} alt="" />
          <strong>CSC 108</strong>
          <small>模拟对话</small>
          <button onClick={restart}>
            <RotateCcw />
            重播
          </button>
          {!open && (
            <button aria-label="打开工作空间" onClick={preview.reopen}>
              <FolderOpen />
            </button>
          )}
        </header>
        <div className="demo-log" ref={log}>
          <div className="demo-width">
            {turns.map((t, i) => (
              <article key={i}>
                <div className="demo-user">{t.question}</div>
                <div className="demo-agent">
                  <img src={marbleImages.blue} alt="" />
                  <strong>Syntara</strong>
                </div>
                {i === turns.length - 1 && busy ? (
                  <div role="status" className="demo-reading">
                    正在查阅工作空间…　{sources[t.refs[phase]].folder} ·{' '}
                    {sources[t.refs[phase]].name}
                  </div>
                ) : (
                  <div className="demo-response">
                    <ChatRichText
                      text={t.text}
                      workspace={t.refs.map((id, index) => ({
                        sourceType: 'source',
                        title: sources[id].name,
                        sourceId: id,
                        metadata: {
                          workspaceFolder: sources[id].folder,
                          workspaceNumber: index + 1,
                        },
                      }))}
                      onOpenWorkspace={(ref) => {
                        const id = ids.find((value) => value === ref.sourceId);
                        if (id) show(id);
                      }}
                    />
                    {t.trace && <Trace />}
                    {t === last && t.text === practice && (
                      <div className="demo-answers">
                        {['-1', '0'].map((answer) => (
                          <button key={answer} onClick={() => send(answer)}>
                            {answer}
                          </button>
                        ))}
                      </div>
                    )}
                    {t.proposal && i === turns.length - 1 && (!readOnly || saved) && (
                      <NativeLearningActions
                        compact
                        actions={[
                          {
                            id: 'demo',
                            kind: 'note.propose_write',
                            label: '追加到「二分查找 · 课堂笔记」',
                            status: saved ? 'completed' : 'proposed',
                            confirmation: 'required',
                            payload: { text: summary },
                          },
                        ]}
                        onExecute={() => {
                          if (!readOnly) {
                            setSaved(true);
                            show('note');
                          }
                        }}
                      />
                    )}
                    {t.proposal && readOnly && !saved && <p>已切换为只读，笔记未改动。</p>}
                    {t.proposal && saved && (
                      <button className="demo-saved" onClick={() => show('note')}>
                        <Check />
                        已追加到模拟笔记，查看内容
                        <ArrowUpRight />
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
        <footer>
          <div className="demo-width">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
            >
              <input
                aria-label="模拟提问"
                placeholder="问 CSC 108 一个问题"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div>
                <button type="button" onClick={open && !selected ? preview.hide : preview.browse}>
                  <FolderOpen />
                  工作空间
                </button>
                <select
                  aria-label="Agent 工作空间权限"
                  value={readOnly ? 'read' : 'confirm'}
                  onChange={(e) => setReadOnly(e.target.value === 'read')}
                >
                  <option value="confirm">Agent · 修改需确认</option>
                  <option value="read">Agent · 只读</option>
                </select>
                <button aria-label="发送" disabled={!draft.trim() || busy}>
                  <ArrowUp />
                </button>
              </div>
            </form>
          </div>
        </footer>
      </section>
      {open && (
        <WorkspaceFrame
          preview={preview}
          compact={compact}
          agentAccess={readOnly ? 'read' : 'confirm'}
          onAgentAccess={(value) => setReadOnly(value === 'read')}
        >
          {selected && file ? (
            <div className="demo-files-inner">
              <button
                className="cp-path"
                onClick={() => {
                  preview.navigate(file.folder);
                  preview.browse();
                }}
              >
                CSC 108 <ChevronRight /> {file.folder}
              </button>
              <section className="demo-paper" key={selected}>
                <small>
                  {selected === 'note' ? (
                    <>
                      <NotebookPen />
                      个人笔记{saved ? ' · 已更新' : ''}
                    </>
                  ) : (
                    <>
                      <LockKeyhole />
                      只读
                    </>
                  )}
                </small>
                <h3>{file.name}</h3>
                <p>{file.body}</p>
                {selected === 'attempt' &&
                  ['第一次提交', '第二次提交'].map((label, i) => (
                    <div className="submission" key={label}>
                      <strong>{label}</strong>
                      <span>{i ? '通过 · 1/1' : '未通过 · 0/1'}</span>
                      <code>
                        while left <mark>{i ? '<=' : '<'}</mark> right:
                      </code>
                      <small>返回值 {i ? '4' : '−1'}　·　预期 4</small>
                    </div>
                  ))}
                {selected === 'note' && saved && <p className="demo-new">{summary}</p>}
              </section>
            </div>
          ) : (
            <DemoLibrary preview={preview} show={show} />
          )}
        </WorkspaceFrame>
      )}
    </main>
  );
}
function App() {
  const [run, setRun] = useState(0);
  return <Demo key={run} restart={() => setRun(run + 1)} />;
}
createRoot(document.getElementById('root')!).render(<App />);
