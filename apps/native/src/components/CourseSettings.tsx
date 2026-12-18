import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronRight,
  CloudUpload,
  Languages,
  MessageCircle,
  Sparkles,
  Users,
  LayoutGrid,
  List,
  Pencil,
  ShieldCheck,
} from 'lucide-react';
import type { WorkspaceAgentAccess } from '../ai/types';
import { resolveNativeCourseAvatar } from '../assets';
import { platformAvailable } from '../data/browser-runtime';
import { getLocalRepository } from '../data/repository';
import type { LocalCourse, LocalCourseSummary } from '../domain/models';
import type { PlatformCourseMeta } from '../lib/platform-course-meta';
import type { ChatResponseStrength } from '../data/ai-client';
import type { CourseLearningPreferences, courseSettingsRole } from '../lib/course-preferences';
import { DEFAULT_PROBLEM_CONTENT_LANGUAGE } from '../lib/problem-language';
import { getCoursePublication, type CoursePublication } from '../data/platform-api-client';
import { CourseModal } from './CourseModal';
import { CourseAgentRulesView } from './CourseAgentRulesView';
import { CourseAssistantsView } from './CourseAssistantsView';
import { useAppNavigation } from './app-navigation-context';
import { CourseFileHeader, CourseFilePath, type FileNavigation } from './CourseFileHeader';
import type { Preview } from './WorkspaceFrame';
import './course-settings.css';

export function CourseSettings({
  course,
  summary,
  meta,
  role,
  preferences,
  defaultStrength,
  onPreferences,
  preview,
  agentAccess,
  onAgentAccess,
  onAvatar,
  onWorkspaceChanged,
}: LearningProps & {
  role: ReturnType<typeof courseSettingsRole>;
  course: LocalCourse;
  summary?: LocalCourseSummary;
  meta?: PlatformCourseMeta;
  preview: FileNavigation & Pick<Preview, 'navigate'>;
  agentAccess: WorkspaceAgentAccess;
  onAgentAccess: (value: WorkspaceAgentAccess) => void;
  onAvatar: () => void;
  onWorkspaceChanged: () => Promise<void>;
}) {
  const navigation = useAppNavigation();
  const manage = meta?.accessRole === 'owner' && summary && navigation?.onManageCourse;
  const allowProposals = agentAccess === 'confirm';
  return (
    <section className="cp-library course-settings" aria-label="课程设置">
      <CourseFileHeader
        navigation={preview}
        title="课程设置"
        showView={false}
        badge={
          <span className="cf-readonly">
            {role === 'teacher' ? '老师版' : role === 'assistant' ? '老师版 · 助教' : '学生版'}
          </span>
        }
      />
      <div className="cf-scroll">
        <div className="cs-body">
          <div className="cs-group">
            <button
              type="button"
              className="cs-row cs-profile"
              autoFocus
              onClick={onAvatar}
              aria-haspopup="dialog"
            >
              <img src={resolveNativeCourseAvatar(course.id, course.courseCode)} alt="" />
              <span>
                <strong>{course.name}</strong>
              </span>
              <small>更换课程头像</small>
              <ChevronRight />
            </button>
          </div>
          {role === 'student' ? (
            <LearningSettings
              preferences={preferences}
              defaultStrength={defaultStrength}
              onPreferences={onPreferences}
            />
          ) : (
            <TeachingSettings
              key={course.id}
              course={course}
              assistant={role === 'assistant'}
              onEdit={manage ? () => manage(summary, 'edit') : undefined}
              onPublish={manage ? () => manage(summary, 'publish') : undefined}
            />
          )}
          <h3>工作空间偏好</h3>
          <div className="cs-group">
            <div className="cs-row">
              <LayoutGrid className="cs-icon" />
              <span>文件视图</span>
              <div className="cf-pill cs-views" role="group" aria-label="文件视图">
                <button
                  type="button"
                  aria-label="图标视图"
                  aria-pressed={preview.fileView === 'grid'}
                  onClick={() => preview.setFileView('grid')}
                >
                  <LayoutGrid />
                </button>
                <button
                  type="button"
                  aria-label="列表视图"
                  aria-pressed={preview.fileView === 'list'}
                  onClick={() => preview.setFileView('list')}
                >
                  <List />
                </button>
              </div>
            </div>
            <button
              type="button"
              className="cs-row"
              role="switch"
              aria-checked={allowProposals}
              aria-describedby="cs-agent-hint"
              onClick={() => onAgentAccess(allowProposals ? 'read' : 'confirm')}
            >
              <ShieldCheck className="cs-icon" />
              <span>允许 Agent 提议修改</span>
              <i className="cs-switch" aria-hidden />
            </button>
          </div>
          <p id="cs-agent-hint">
            {allowProposals
              ? 'Agent 修改个人笔记、记忆和日历前，都需要你确认。'
              : 'Agent 只能读取这门课的资料。'}
          </p>
          <h3>课程资料</h3>
          <div className="cs-group">
            <details>
              <summary className="cs-row">
                <BookOpen className="cs-icon" />
                <span>课程信息</span>
                <small>{course.courseCode}</small>
                <ChevronRight />
              </summary>
              <div className="cs-info">
                {meta?.organizationName && <strong>{meta.organizationName}</strong>}
                {course.description || '暂无课程说明'}
              </div>
            </details>
            {role === 'student' && manage && (
              <EditCourseRow onEdit={() => manage(summary, 'edit')} />
            )}
            {!platformAvailable() && (
              <LocalCourseEditor course={course} onSaved={onWorkspaceChanged} />
            )}
          </div>
        </div>
      </div>
      <CourseFilePath
        courseName={course.courseCode || course.name}
        trail={[{ id: '设置', name: '设置' }]}
        navigate={preview.navigate}
        summary=""
      />
    </section>
  );
}

type LearningProps = {
  preferences: CourseLearningPreferences;
  defaultStrength: ChatResponseStrength;
  onPreferences: (preferences: CourseLearningPreferences) => void;
};

function LearningSettings({ preferences, defaultStrength, onPreferences }: LearningProps) {
  const [failed, setFailed] = useState(false);
  function choose(patch: CourseLearningPreferences) {
    try {
      onPreferences({ ...preferences, ...patch });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  const language = preferences.language ?? DEFAULT_PROBLEM_CONTENT_LANGUAGE;
  const strength = preferences.strength ?? defaultStrength;
  return (
    <>
      <h3>学习偏好</h3>
      <div className="cs-group">
        <div className="cs-row">
          <Languages className="cs-icon" />
          <span>双语练习</span>
          <div className="cf-pill cs-views" role="group" aria-label="双语练习默认语言">
            <button
              type="button"
              aria-pressed={language === 'zh-CN'}
              onClick={() => choose({ language: 'zh-CN' })}
            >
              中文
            </button>
            <button
              type="button"
              aria-pressed={language === 'en-US'}
              onClick={() => choose({ language: 'en-US' })}
            >
              英文
            </button>
          </div>
        </div>
        <div className="cs-row">
          <MessageCircle className="cs-icon" />
          <span>回复强度</span>
          <div className="cf-pill cs-views cs-strength" role="group" aria-label="课程聊天回复强度">
            {(['low', 'medium', 'high'] as const).map((value, index) => (
              <button
                key={value}
                type="button"
                aria-pressed={strength === value}
                onClick={() => choose({ strength: value })}
              >
                {['低', '中', '高'][index]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p>
        {strength === 'high'
          ? '高强度适合复杂推导，会消耗更多用量。'
          : '仅影响这门课的新练习和聊天回复。'}
      </p>
      {failed && <p role="alert">无法在本机保存偏好，请检查存储空间。</p>}
    </>
  );
}

function TeachingSettings({
  course,
  assistant,
  onEdit,
  onPublish,
}: {
  course: LocalCourse;
  assistant: boolean;
  onEdit?: () => void;
  onPublish?: () => void;
}) {
  const [publication, setPublication] = useState<CoursePublication>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dialog, setDialog] = useState<'rules' | 'assistants'>();
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    let current = true;
    getCoursePublication(course.id).then(
      (result) => {
        if (current) setPublication(result);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [course.id, attempt]);
  const canManage = publication?.canManageContent ?? publication?.canEditProfile;
  return (
    <>
      <h3>教学管理</h3>
      <div className="cs-group">
        {failed ? (
          <button
            type="button"
            className="cs-row"
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            无法读取教学权限，点击重试
          </button>
        ) : (
          !publication && (
            <div className="cs-row" role="status">
              正在读取教学权限…
            </div>
          )
        )}
        {publication?.canEditProfile && !assistant && onEdit && <EditCourseRow onEdit={onEdit} />}
        {canManage && (
          <button
            type="button"
            className="cs-row"
            onClick={() => setDialog('rules')}
            aria-haspopup="dialog"
          >
            <Sparkles className="cs-icon" />
            <span>课程 Agent 规则</span>
            <ChevronRight />
          </button>
        )}
        {canManage && !assistant && (
          <button
            type="button"
            className="cs-row"
            onClick={() => setDialog('assistants')}
            aria-haspopup="dialog"
          >
            <Users className="cs-icon" />
            <span>课程助教</span>
            <ChevronRight />
          </button>
        )}
        {publication?.canPublish && !assistant && onPublish && (
          <button type="button" className="cs-row" onClick={onPublish} aria-haspopup="dialog">
            <CloudUpload className="cs-icon" />
            <span>{publication.listed ? '发布与加入设置' : '发布到商城'}</span>
            <ChevronRight />
          </button>
        )}
        {publication && !canManage && !publication.canPublish && (
          <div className="cs-row">当前课程没有可修改的教学设置</div>
        )}
      </div>
      {canManage && <p>课程 Agent 规则会影响学生在这门课中收到的回复。</p>}
      {dialog && (
        <CourseModal
          title={dialog === 'rules' ? '课程 Agent 规则' : '课程助教'}
          subtitle={course.name}
          onClose={() => {
            if (dirty && !window.confirm('有未保存的规则，确定放弃修改吗？')) return;
            setDirty(false);
            setDialog(undefined);
          }}
        >
          <div className="tp-page cp-management tcv-page">
            {dialog === 'rules' ? (
              <CourseAgentRulesView courseId={course.id} onDirtyChange={setDirty} />
            ) : (
              <CourseAssistantsView courseId={course.id} />
            )}
          </div>
        </CourseModal>
      )}
    </>
  );
}

function EditCourseRow({ onEdit }: { onEdit: () => void }) {
  return (
    <button type="button" className="cs-row" onClick={onEdit} aria-haspopup="dialog">
      <Pencil className="cs-icon" />
      <span>编辑课程资料</span>
      <ChevronRight />
    </button>
  );
}

function LocalCourseEditor({
  course,
  onSaved,
}: {
  course: LocalCourse;
  onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const editor = form.closest('details');
    const values = new FormData(form);
    const name = String(values.get('name')).trim();
    if (!name) return setError('请输入课程名称');
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const repository = await getLocalRepository();
      await repository.updateCourse({
        id: course.id,
        name,
        courseCode: String(values.get('code')).trim() || null,
        description: String(values.get('description')).trim(),
      });
      await onSaved();
      if (editor) editor.open = false;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary className="cs-row">
        <Pencil className="cs-icon" />
        <span>编辑课程资料</span>
        <ChevronRight />
      </summary>
      <form onSubmit={save} key={course.updatedAt}>
        <label>
          课程名称{' '}
          <input name="name" maxLength={80} required disabled={busy} defaultValue={course.name} />
        </label>
        <label>
          课程代码{' '}
          <input
            name="code"
            maxLength={32}
            disabled={busy}
            defaultValue={course.courseCode ?? ''}
          />
        </label>
        <label>
          课程说明{' '}
          <textarea
            name="description"
            rows={3}
            maxLength={500}
            disabled={busy}
            defaultValue={course.description}
          />
        </label>
        {error && <span role="alert">{error}</span>}
        <button type="submit" disabled={busy}>
          {busy ? '保存中…' : '保存到本机'}
        </button>
      </form>
    </details>
  );
}
