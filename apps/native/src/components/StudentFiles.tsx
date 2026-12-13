import { useEffect, useState } from 'react';
import { StudentChatReader } from '../../../../components/teacher/student-chat-reader';
import {
  questionFile,
  questionPath,
  questionRows,
  questionText,
  transcriptText,
  type StudentQuestions,
} from '../../../../lib/student-chat-files';
import folderIcon from '../assets/course-files/folder.png?url';
import {
  getManagedCourseStudents,
  getManagedCourseStudent,
  getStudentChatPage,
  getStudentQuestionReply,
  getStudentQuestions,
  getStudentWorkspaceFiles,
  type ManagedCourseStudents,
  type StudentWorkspaceFiles,
} from '../data/platform-api-client';
import type { LocalStudyMemory } from '../domain/models';
import type { StudentFolder } from '../lib/course-files';
import { CourseFileHeader, CourseFilePath, FileItem } from './CourseFileHeader';
import { FileVisual } from './FileVisual';
import { useFileMenu } from './CourseFileMenu';
import { markdownFile } from '../data/workspace-chat-files';
import type { WorkspaceChat } from '../lib/use-chat-file-drop';
import { MemoryView } from './MemoryView';
import { StudentProblemAttempts } from './StudentAttemptReview';
import type { Preview } from './WorkspaceFrame';
import './course-content-manager.css';

function path(...parts: string[]): StudentFolder {
  return `students:${parts.map(encodeURIComponent).join('/')}`;
}

type Entry = { id: StudentFolder; name: string; detail?: string };
export function StudentFiles({
  teacherOwner,
  chatFiles,
  courseId,
  courseName,
  preview,
  folder,
}: {
  courseId: string;
  courseName: string;
  preview: Preview;
  folder: StudentFolder;
  teacherOwner: boolean;
  chatFiles?: WorkspaceChat;
}) {
  const menu = useFileMenu(chatFiles);
  const [list, setList] = useState<ManagedCourseStudents>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    getManagedCourseStudents(courseId)
      .then((data) => {
        if (live) setList(data);
      })
      .catch((e) => {
        if (live) setError(e.message || '无法读取名单');
      });
    return () => {
      live = false;
    };
  }, [courseId, retry]);
  const [termKey, userId, kind, memoryId] =
    folder === '学生' ? [] : folder.slice('students:'.length).split('/').map(decodeURIComponent);
  const term = list?.terms.find((t) => t.key === termKey);
  const student = term?.students.find((s) => s.userId === userId);
  const trail: Entry[] = [{ name: '学生', id: '学生' }];
  const weekly = folder === questionPath;
  if (weekly) trail.push({ name: questionFile, id: questionPath });
  let entries: Entry[] =
    list?.terms.map((t) => ({
      id: path(t.key),
      name: t.label,
      detail: t.students.length + ' 人',
    })) ?? [];
  if (term) {
    trail.push({ id: path(term.key), name: term.label });
    entries = term.students.map((s) => ({
      id: path(term.key, s.userId),
      name: s.name || s.email || '未命名学生',
      detail: s.name ? (s.email ?? undefined) : undefined,
    }));
  }
  if (term && student) {
    trail.push({
      id: path(term.key, student.userId),
      name: student.name || student.email || '未命名学生',
    });
    entries = [];
    if (list?.insights)
      entries.push({
        id: path(term.key, student.userId, 'problems'),
        name: teacherOwner ? '做过的题' : '最近做题',
      });
    if (teacherOwner && list?.insights)
      entries.push({ id: path(term.key, student.userId, 'memories'), name: '学习记忆' });
    if (list?.canReadChats)
      entries.push({
        id: path(term.key, student.userId, 'chats'),
        name: '课程对话',
        detail: '学生与 Agent · 只读',
      });
  }
  const entry =
    term && student && kind
      ? entries.find((e) => e.id === path(term.key, student.userId, kind))
      : undefined;
  const section =
    entry && (kind === 'problems' || kind === 'memories' || kind === 'chats') ? kind : null;
  if (entry) trail.push(entry);
  const { query, setQuery, navigate } = preview;
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const filtered = entries.filter((e) => matches(e.name + ' ' + (e.detail ?? '')));
  const showWeek = folder === '学生' && list?.canReadChats && matches(questionFile);
  const content = error ? (
    <p role="alert">
      {error}{' '}
      <button
        className="cf-link"
        onClick={() => {
          setError('');
          setRetry((n) => n + 1);
        }}
      >
        重试
      </button>
    </p>
  ) : !list ? (
    <p role="status">正在读取学生名单…</p>
  ) : weekly ? (
    list.canReadChats ? (
      <WeeklyQuestions courseId={courseId} filter={query} />
    ) : (
      <p role="status">无权查看本课程提问。</p>
    )
  ) : section === 'chats' && student ? (
    <StudentChatReader
      courseId={courseId}
      studentId={student.userId}
      load={getStudentChatPage}
      renderFiles={(threads, open) => (
        <div className="cf-items">
          {threads.map((thread) => (
            <FileItem
              singleClick
              key={thread.id}
              icon={<FileVisual kind="chat" name={thread.title} />}
              detail={new Date(thread.date).toLocaleDateString('zh-CN')}
              {...menu.fileItem(
                thread.title || '未命名对话',
                () => open(thread.id),
                async () => {
                  const page = await getStudentChatPage(courseId, student.userId, 1, thread.id);
                  if (!('messages' in page) || !page.messages.length)
                    throw Error('暂无可添加的消息。');
                  return markdownFile(
                    page.title + (page.more ? '（最近30条）' : ''),
                    transcriptText(page),
                  );
                },
              )}
            />
          ))}
        </div>
      )}
    />
  ) : section && section !== 'chats' && student && term ? (
    !list.insights ? (
      <p role="status">私有课程不提供学生作答和学习记忆。</p>
    ) : (
      <StudentItems
        teacherOwner={teacherOwner}
        fileItem={menu.fileItem}
        key={JSON.stringify([courseId, student.userId, section])}
        courseId={courseId}
        studentId={student.userId}
        kind={section}
        memoryId={memoryId}
        matches={matches}
        open={(id) => navigate(path(term.key, student.userId, section, id))}
        active={preview.shown && !preview.active}
        courseName={courseName}
      />
    )
  ) : filtered.length || showWeek ? (
    <div className="cf-items cf-folders">
      {showWeek && (
        <FileItem
          singleClick
          icon={<FileVisual kind="markdown" name={questionFile} />}
          detail="全班 · 动态更新"
          {...menu.fileItem(
            questionFile,
            () => navigate(questionPath),
            async () =>
              markdownFile(questionFile, questionText(await getStudentQuestions(courseId))),
          )}
        />
      )}
      {filtered.map((item) => (
        <FileItem
          key={item.id}
          name={item.name}
          detail={item.detail}
          icon={folderIcon}
          onOpen={() => navigate(item.id)}
        />
      ))}
    </div>
  ) : (
    <p role="status">
      {query ? '没有匹配的内容' : student ? '当前没有可查看的学情。' : '还没有学生加入这门课。'}
    </p>
  );
  if (memoryId) trail.push({ name: '记忆详情', id: folder });
  return (
    <div className="cp-library" data-view={preview.fileView}>
      <CourseFileHeader
        navigation={preview}
        title={trail.at(-1)!.name}
        badge={<span className="cf-readonly">只读</span>}
        showView={!weekly && !memoryId && section !== 'problems'}
        search={
          memoryId || section === 'chats'
            ? undefined
            : { label: weekly ? '筛选近期提问' : '搜索学生文件', value: query, onChange: setQuery }
        }
      />
      <div className="cf-scroll" key={folder}>
        {content}
      </div>
      {menu.controls}
      <CourseFilePath
        courseName={courseName}
        trail={trail}
        navigate={navigate}
        searching={!!query}
        summary={section || weekly ? '只读' : filtered.length + Number(!!showWeek) + ' 项'}
      />
    </div>
  );
}

function WeeklyQuestions({ courseId, filter }: { courseId: string; filter: string }) {
  const [data, setData] = useState<StudentQuestions>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    getStudentQuestions(courseId)
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [courseId, retry]);
  if (failed)
    return (
      <p role="alert">
        无法读取近期提问。
        <button
          type="button"
          className="cf-link"
          onClick={() => {
            setFailed(false);
            setRetry((n) => n + 1);
          }}
        >
          重试
        </button>
      </p>
    );
  if (!data) return <p role="status">正在读取提问…</p>;
  const rows = questionRows(data, filter);
  return (
    <section className="cf-week">
      <div className="cf-scope">
        {data.sampled ? '仅取最近 ' : '共 '}
        {data.questions.length} 条提问{filter.trim() ? ' · 匹配 ' + rows.length + ' 条' : ''} ·
        点击查看当时的回答
      </div>
      {rows.map((row) => (
        <QuestionPair key={row.id} courseId={courseId} row={row} />
      ))}
    </section>
  );
}

function QuestionPair({
  courseId,
  row,
}: {
  courseId: string;
  row: ReturnType<typeof questionRows>[number];
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <small>
          {row.number} · {row.date}
        </small>
        {row.text}
      </summary>
      {open && <QuestionReply courseId={courseId} id={row.id} truncated={row.text.endsWith('…')} />}
    </details>
  );
}
function QuestionReply({
  courseId,
  id,
  truncated,
}: {
  courseId: string;
  id: string;
  truncated: boolean;
}) {
  const [reply, setReply] = useState<Awaited<ReturnType<typeof getStudentQuestionReply>> | null>();
  useEffect(() => {
    let live = true;
    getStudentQuestionReply(courseId, id)
      .then((r) => {
        if (live) setReply(r);
      })
      .catch(() => {
        if (live) setReply(null);
      });
    return () => {
      live = false;
    };
  }, [courseId, id]);
  if (!reply)
    return (
      <div role="status">{reply === null ? '提问已不可用，或无法读取。' : '正在读取回答…'}</div>
    );
  return (
    <div>
      {truncated && (
        <>
          <b>完整提问</b>
          {reply.question}
        </>
      )}
      <b>Agent</b>
      {reply.answer || '没有可查看的文字回复。'}
    </div>
  );
}

function StudentItems({
  teacherOwner,
  fileItem,
  courseId,
  studentId,
  kind,
  open,
  memoryId,
  active,
  courseName,
  matches,
}: {
  courseId: string;
  studentId: string;
  kind: 'problems' | 'memories';
  teacherOwner: boolean;
  fileItem: ReturnType<typeof useFileMenu>['fileItem'];
  open: (id: string) => void;
  memoryId?: string;
  active: boolean;
  courseName: string;
  matches: (s: string) => boolean;
}) {
  const [data, setData] = useState<StudentWorkspaceFiles>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    // Assigned teachers already see recent attempts in the course roster.
    // Keep the full archive and learning memories in the course owner's view.
    const request = teacherOwner
      ? getStudentWorkspaceFiles(courseId, studentId, kind)
      : getManagedCourseStudent(courseId, studentId).then((detail) => ({
          problems: detail.insights?.problems ?? [],
        }));
    request
      .then((value) => {
        if (live) setData(value);
      })
      .catch((e) => {
        if (live) setError(e.message || '读取失败');
      });
    return () => {
      live = false;
    };
  }, [courseId, studentId, kind, retry, teacherOwner]);
  if (error)
    return (
      <p role="alert">
        {error}{' '}
        <button
          className="cf-link"
          onClick={() => {
            setError('');
            setRetry((n) => n + 1);
          }}
        >
          重试
        </button>
      </p>
    );
  if (!data) return <p role="status">正在读取…</p>;
  if ('problems' in data) {
    const problems = data.problems.filter((p) => matches(p.title + ' ' + (p.chapterName ?? '')));
    return problems.length ? (
      <ul className="csv-attempts">
        {problems.map((p) => (
          <StudentProblemAttempts
            key={p.id}
            courseId={courseId}
            studentId={studentId}
            problem={p}
            ago={(date) => new Date(date).toLocaleDateString('zh-CN')}
          />
        ))}
      </ul>
    ) : (
      <p role="status">{data.problems.length ? '没有匹配的题目' : '还没有作答记录。'}</p>
    );
  }
  const memories: LocalStudyMemory[] = data.memories.map((m) => ({
    ...m,
    courseId,
    notebookId: null,
    source: 'student',
    status: 'active',
    scope: 'course',
    targetType: 'course',
    createdAt: m.updatedAt,
    reason: null,
    question: null,
    confidence: null,
  }));
  if (memoryId) {
    const memory = memories.find((m) => m.id === memoryId);
    return memory ? (
      <MemoryView
        memory={memory}
        active={active}
        course={courseName}
        library={{ memories, open: (m) => open(m.id), sources: () => [] }}
      >
        <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.75 }}>
          {memory.text}
        </div>
      </MemoryView>
    ) : (
      <p role="status">记忆已不可用。</p>
    );
  }
  const rows = memories.filter((m) => matches(m.title + ' ' + m.text));
  return rows.length ? (
    <div className="cf-items">
      {rows.map((m) => (
        <FileItem
          singleClick
          key={m.id}
          {...fileItem(
            m.title || m.text,
            () => open(m.id),
            async () => markdownFile(m.title || '学习记忆', m.text),
          )}
          detail={new Date(m.updatedAt).toLocaleDateString('zh-CN')}
          icon={<FileVisual kind="memory" name={m.title} />}
        />
      ))}
    </div>
  ) : (
    <p role="status">{memories.length ? '没有匹配的记忆' : '暂无可查看的学习记忆。'}</p>
  );
}
