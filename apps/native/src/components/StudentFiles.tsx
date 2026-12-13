import { useEffect, useState } from 'react';
import folderIcon from '../assets/course-files/folder.png?url';
import {
  getManagedCourseStudents,
  getStudentWorkspaceFiles,
  type ManagedCourseStudents,
  type StudentWorkspaceFiles,
} from '../data/platform-api-client';
import type { LocalStudyMemory } from '../domain/models';
import type { StudentFolder } from '../lib/course-files';
import { CourseFileHeader, CourseFilePath, FileItem } from './CourseFileHeader';
import { FileVisual } from './FileVisual';
import { MemoryView } from './MemoryView';
import { StudentProblemAttempts } from './StudentAttemptReview';
import type { Preview } from './WorkspaceFrame';
import './course-content-manager.css';

function path(...parts: string[]): StudentFolder {
  return `students:${parts.map(encodeURIComponent).join('/')}`;
}

type Entry = { id: StudentFolder; name: string; detail?: string };
export function StudentFiles({
  courseId,
  courseName,
  preview,
  folder,
}: {
  courseId: string;
  courseName: string;
  preview: Preview;
  folder: StudentFolder;
}) {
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
    entries = [
      { id: path(term.key, student.userId, 'problems'), name: '做过的题' },
      { id: path(term.key, student.userId, 'memories'), name: '学习记忆' },
    ];
  }
  const section = student && (kind === 'problems' || kind === 'memories') ? kind : null;
  if (section) trail.push(entries[section === 'problems' ? 0 : 1]);
  const { query, setQuery, navigate } = preview;
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const filtered = entries.filter((e) => matches(e.name + ' ' + (e.detail ?? '')));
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
  ) : section && student && term ? (
    !list.insights ? (
      <p role="status">私有课程不提供学生作答和学习记忆。</p>
    ) : (
      <StudentItems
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
  ) : filtered.length ? (
    <div className="cf-items cf-folders">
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
    <p role="status">{query ? '没有匹配的内容' : '还没有学生加入这门课。'}</p>
  );
  if (memoryId) trail.push({ name: '记忆详情', id: folder });
  return (
    <div className="cp-library" data-view={preview.fileView}>
      <CourseFileHeader
        navigation={preview}
        title={trail.at(-1)!.name}
        badge={<span className="cf-readonly">只读</span>}
        showView={!memoryId && section !== 'problems'}
        search={memoryId ? undefined : { label: '搜索学生文件', value: query, onChange: setQuery }}
      />
      <div className="cf-scroll" key={folder}>
        {content}
      </div>
      <CourseFilePath
        courseName={courseName}
        trail={trail}
        navigate={navigate}
        searching={!!query}
        summary={section ? '只读' : filtered.length + ' 项'}
      />
    </div>
  );
}

function StudentItems({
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
    getStudentWorkspaceFiles(courseId, studentId, kind)
      .then((value) => {
        if (live) setData(value);
      })
      .catch((e) => {
        if (live) setError(e.message || '读取失败');
      });
    return () => {
      live = false;
    };
  }, [courseId, studentId, kind, retry]);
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
          name={m.title || m.text}
          detail={new Date(m.updatedAt).toLocaleDateString('zh-CN')}
          icon={<FileVisual kind="memory" name={m.title} />}
          onOpen={() => open(m.id)}
        />
      ))}
    </div>
  ) : (
    <p role="status">{memories.length ? '没有匹配的记忆' : '暂无可查看的学习记忆。'}</p>
  );
}
