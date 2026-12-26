import {
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  Database,
  FileText,
  Library,
  Plus,
  Save,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { resolveNativeCourseAvatar } from '../../assets';
import type { LocalCourseEvent } from '../../domain/learning-experiences';
import { buildLearningCalendarDays, LearningCalendarMini } from '../LearningCalendarGrid';
import { GlassSpinner } from '../GlassLoadMore';
import type {
  LocalCourseLearningState,
  LocalCourseSearchResult,
  LocalCourseWorkspace,
  LocalNotebook,
} from '../../domain/models';
import { CourseLearningProgressPanel } from './CourseLearningProgressPanel';
import { scheduleLabels } from '../../lib/course-schedule';

export type CourseTool = (typeof courseTools)[number]['id'];
export const courseTools = [
  { id: 'overview', label: '概览', Icon: Target },
  { id: 'library', label: '资料库', Icon: Library },
  { id: 'calendar', label: '日历', Icon: CalendarDays },
  { id: 'settings', label: '设置', Icon: SlidersHorizontal },
] as const;

function LibrarySearchRow({
  result,
  onOpen,
}: {
  result: LocalCourseSearchResult;
  onOpen: () => void;
}) {
  const label =
    result.type === 'notebook' ? '笔记本' : result.type === 'problem' ? '题目' : '学习记忆';
  const content = (
    <>
      <span className="tool-row-icon">
        {result.type === 'notebook' ? (
          <BookOpen size={16} strokeWidth={1.8} />
        ) : result.type === 'problem' ? (
          <CheckCircle2 size={16} strokeWidth={1.8} />
        ) : (
          <Sparkles size={16} strokeWidth={1.8} />
        )}
      </span>
      <span>
        <strong>{result.title}</strong>
        <small>{result.excerpt}</small>
      </span>
      <span className="tool-row-badge">{label}</span>
    </>
  );
  return (
    <button type="button" className="tool-list-row local-search-result" onClick={onOpen}>
      {content}
    </button>
  );
}

export function CourseToolsPanel({
  workspace,
  activeTool: requestedTool,
  progressOnly = false,
  backendLabel,
  courseLearningState,
  syllabusAvailable,
  librarySearchBusy,
  librarySearchQuery,
  librarySearchResults,
  scheduleItems,
  syllabusBusy,
  hasSyllabusUploaded,
  onAddSchedule,
  onClearCalendar,
  onClose,
  onCollapse,
  onDeleteSchedule,
  onEditSchedule,
  onOpenCalendar,
  onOpenNotebook,
  onOpenNotebookLibrary,
  onOpenProblemBank,
  onOpenSearchResult,
  onSearchQueryChange,
  onSaveCourseSettings,
  onCourseProgressChange,
  onToolChange,
  onUploadNotes,
  onUploadProblems,
  onUploadSyllabus,
  courseNameDraft,
  courseCodeDraft,
  courseDescriptionDraft,
  courseAvatarIdDraft,
  onCourseNameDraftChange,
  onCourseCodeDraftChange,
  onCourseDescriptionDraftChange,
  onOpenAvatarPicker,
  courseSettingsBusy,
}: {
  workspace: LocalCourseWorkspace;
  activeTool: CourseTool;
  /** iPhone 右上角「进度」入口：只显示学习进度，不显示工具分栏。 */
  progressOnly?: boolean;
  backendLabel: string;
  courseLearningState: LocalCourseLearningState | null;
  syllabusAvailable: boolean;
  librarySearchBusy: boolean;
  librarySearchQuery: string;
  librarySearchResults: LocalCourseSearchResult[];
  scheduleItems: LocalCourseEvent[];
  syllabusBusy: boolean;
  hasSyllabusUploaded: boolean;
  onAddSchedule: () => void;
  onClearCalendar: () => void;
  onClose?: () => void;
  onCollapse?: () => void;
  onDeleteSchedule: (itemId: string) => void;
  onEditSchedule: (item: LocalCourseEvent) => void;
  onOpenCalendar: () => void;
  onOpenNotebook: (notebook: LocalNotebook) => void;
  onOpenNotebookLibrary: () => void;
  onOpenProblemBank: () => void;
  onOpenSearchResult: (result: LocalCourseSearchResult) => void;
  onSearchQueryChange: (query: string) => void;
  onSaveCourseSettings: () => void;
  onCourseProgressChange: (
    completedNotebookCount: number,
    currentNotebookId: string | null,
  ) => void;
  onToolChange: (tool: CourseTool) => void;
  onUploadNotes: () => void;
  onUploadProblems: () => void;
  onUploadSyllabus: () => void;
  courseNameDraft: string;
  courseCodeDraft: string;
  courseDescriptionDraft: string;
  courseAvatarIdDraft: string | null;
  onCourseNameDraftChange: (value: string) => void;
  onCourseCodeDraftChange: (value: string) => void;
  onCourseDescriptionDraftChange: (value: string) => void;
  onOpenAvatarPicker: () => void;
  courseSettingsBusy: boolean;
}) {
  const publishedProblemCount = workspace.problems.filter(
    (problem) => problem.status === 'published',
  ).length;
  const syllabusActionLabel = hasSyllabusUploaded ? '重新上传时间表' : '上传时间表';
  const syllabusActionHint = syllabusAvailable
    ? 'TXT / Markdown / PDF / 图片'
    : 'TXT / Markdown；PDF 与图片需平台 AI';
  const upcomingScheduleItems = [...scheduleItems]
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        left.updatedAt - right.updatedAt ||
        left.id.localeCompare(right.id),
    )
    .slice(0, 6);
  const activeTool: CourseTool = progressOnly ? 'overview' : requestedTool;

  return (
    <div className="course-tools-panel">
      <header className="course-tools-heading">
        <h2>{progressOnly ? '学习进度' : '课程工具'}</h2>
        {onClose ? (
          <button type="button" className="round-ghost-button" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        ) : onCollapse ? (
          <button
            type="button"
            className="round-ghost-button"
            onClick={onCollapse}
            aria-label="收起课程工具"
          >
            <ChevronRight size={17} />
          </button>
        ) : null}
      </header>

      {progressOnly ? null : (
        <nav className="course-tool-tabs" aria-label="课程工具">
          {courseTools.map(({ id, label, Icon }) => (
            <button
              type="button"
              key={id}
              className={
                activeTool === id ? 'course-tool-tab course-tool-tab-active' : 'course-tool-tab'
              }
              onClick={() => onToolChange(id)}
            >
              <Icon size={15} strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="course-tools-scroll">
        {activeTool === 'overview' ? (
          <>
            <CourseLearningProgressPanel
              key={`${workspace.course.id}:${courseLearningState?.updatedAt ?? 'loading'}:${workspace.notebooks.length}`}
              learningState={courseLearningState}
              notebooks={workspace.notebooks}
              onProgressChange={onCourseProgressChange}
              onOpenNotebook={onOpenNotebook}
            />

            <section className="tool-card">
              <h3>
                <CloudUpload size={16} strokeWidth={1.7} />
                {syllabusActionLabel}
              </h3>
              <p>导入课程大纲后，日历会自动带上考试、作业等安排。</p>
              <button
                type="button"
                className="tool-action-row tool-action-row-dark tool-action-row-center"
                onClick={onUploadSyllabus}
                disabled={syllabusBusy}
                title={syllabusBusy ? '正在解析…' : '点击上传'}
              >
                {syllabusBusy ? '正在解析…' : '点击上传'}
              </button>
            </section>
          </>
        ) : null}

        {activeTool === 'library' ? (
          <>
            <label className="local-library-search">
              <Search size={15} strokeWidth={1.8} />
              <input
                type="search"
                value={librarySearchQuery}
                onChange={(event) => onSearchQueryChange(event.target.value)}
                placeholder="搜索本机笔记本、题目和学习记忆"
                autoComplete="off"
              />
              {librarySearchBusy ? <GlassSpinner size={14} /> : null}
            </label>
            {librarySearchQuery.trim() ? (
              <section className="tool-card tool-card-list local-search-results">
                <h3>
                  <Search size={16} strokeWidth={1.7} />
                  本机搜索
                  <small>{librarySearchBusy ? '检索中' : librarySearchResults.length}</small>
                </h3>
                {!librarySearchBusy && librarySearchResults.length === 0 ? (
                  <p>当前课程没有匹配的本地资料。</p>
                ) : null}
                {librarySearchResults.map((result) => (
                  <LibrarySearchRow
                    key={`${result.type}:${result.id}`}
                    result={result}
                    onOpen={() => onOpenSearchResult(result)}
                  />
                ))}
              </section>
            ) : (
              <>
                <section className="tool-card">
                  <h3>
                    <Library size={16} strokeWidth={1.7} />
                    资料库
                  </h3>
                  <p>打开题库或笔记本库；内容在独立页面中查看。</p>
                  <button type="button" className="tool-action-row" onClick={onOpenProblemBank}>
                    <span className="tool-action-icon">
                      <BookOpenCheck size={17} />
                    </span>
                    <span>
                      <strong>打开题库</strong>
                      <small>
                        独立题库页 · {workspace.problems.length} 题
                        {publishedProblemCount ? ` · ${publishedProblemCount} 已发布` : ''}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                  <button type="button" className="tool-action-row" onClick={onOpenNotebookLibrary}>
                    <span className="tool-action-icon">
                      <BookOpen size={17} />
                    </span>
                    <span>
                      <strong>打开笔记本库</strong>
                      <small>独立笔记本页 · {workspace.notebooks.length} 本</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                </section>
                <section className="tool-card">
                  <h3>
                    <Upload size={16} strokeWidth={1.7} />
                    上传资料
                  </h3>
                  <p>导入文本资料到本机题库或笔记本库。</p>
                  <button type="button" className="tool-action-row" onClick={onUploadProblems}>
                    <span className="tool-action-icon">
                      <Upload size={17} />
                    </span>
                    <span>
                      <strong>上传题目</strong>
                      <small>TXT / Markdown · 导入为本机简答题</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                  <button type="button" className="tool-action-row" onClick={onUploadNotes}>
                    <span className="tool-action-icon">
                      <FileText size={17} />
                    </span>
                    <span>
                      <strong>上传笔记</strong>
                      <small>TXT / Markdown · 导入为本机笔记本</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                </section>
              </>
            )}
          </>
        ) : null}

        {activeTool === 'calendar' ? (
          <section className="tool-card">
            <h3>
              <CalendarDays size={16} strokeWidth={1.7} />
              学习日历
              <span className="tool-card-heading-actions">
                <button type="button" className="tool-card-heading-action" onClick={onAddSchedule}>
                  <Plus size={14} strokeWidth={2} />
                  添加安排
                </button>
              </span>
            </h3>
            <LearningCalendarMini
              days={buildLearningCalendarDays(new Date(), scheduleItems)}
              onOpen={onOpenCalendar}
            />
            {upcomingScheduleItems.length ? (
              <div className="course-calendar-agenda" aria-label="近期课程安排">
                {upcomingScheduleItems.map((item) => (
                  <div className="course-calendar-agenda-row" key={item.id}>
                    <button
                      type="button"
                      className="course-calendar-agenda-open"
                      onClick={() => onEditSchedule(item)}
                      title={`查看或编辑：${item.title}`}
                    >
                      <time>{item.date.slice(5).replace('-', '/')}</time>
                      <span>
                        <strong>{item.title}</strong>
                        <small>
                          {scheduleLabels(workspace.course.purpose === 'research')[item.kind] ||
                            '事项'}
                        </small>
                      </span>
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="course-calendar-agenda-delete"
                      onClick={() => onDeleteSchedule(item.id)}
                      aria-label={`删除日程：${item.title}`}
                      title="删除日程"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="calendar-tool-actions">
              <button
                type="button"
                className="tool-action-row"
                onClick={onUploadSyllabus}
                disabled={syllabusBusy}
              >
                <span className="tool-action-icon">
                  {syllabusBusy ? <GlassSpinner size={17} /> : <CloudUpload size={17} />}
                </span>
                <span>
                  <strong>{syllabusBusy ? '正在解析 syllabus…' : syllabusActionLabel}</strong>
                  <small>{syllabusActionHint}</small>
                </span>
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                className="tool-action-row"
                onClick={onClearCalendar}
                disabled={!scheduleItems.length}
              >
                <span className="tool-action-icon">
                  <Trash2 size={17} />
                </span>
                <span>
                  <strong>清空日历</strong>
                  <small>
                    {scheduleItems.length
                      ? `删除当前 ${scheduleItems.length} 项日程`
                      : '当前没有可清空的日程'}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
              <button type="button" className="tool-action-row" onClick={onAddSchedule}>
                <span className="tool-action-icon">
                  <Plus size={17} />
                </span>
                <span>
                  <strong>添加日程</strong>
                  <small>手动添加考试、作业或学习安排</small>
                </span>
                <ChevronRight size={16} />
              </button>
            </div>
          </section>
        ) : null}

        {activeTool === 'settings' ? (
          <>
            <section className="tool-card">
              <h3>
                <Settings2 size={16} strokeWidth={1.7} />
                课程设置
              </h3>
              <p>直接修改后点击保存，只更新当前设备上的课程信息。</p>
              <div className="course-inline-settings">
                <button
                  type="button"
                  className="tool-action-row course-avatar-picker-row"
                  onClick={() => onOpenAvatarPicker()}
                  disabled={courseSettingsBusy}
                >
                  <img
                    src={resolveNativeCourseAvatar(
                      workspace.course.id,
                      courseCodeDraft || workspace.course.courseCode,
                      courseAvatarIdDraft,
                    )}
                    alt=""
                    className="course-settings-avatar"
                    aria-hidden
                  />
                  <span>
                    <strong>更换头像</strong>
                    <small>在弹窗中选择课程头像</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
                <label className="native-settings-field">
                  <span>课程名称</span>
                  <input
                    value={courseNameDraft}
                    onChange={(event) => onCourseNameDraftChange(event.target.value)}
                    placeholder="课程名称"
                    maxLength={80}
                    disabled={courseSettingsBusy}
                  />
                </label>
                <label className="native-settings-field">
                  <span>课程代码</span>
                  <input
                    value={courseCodeDraft}
                    onChange={(event) => onCourseCodeDraftChange(event.target.value)}
                    placeholder="例如：MAT136"
                    maxLength={32}
                    disabled={courseSettingsBusy}
                  />
                </label>
                <label className="native-settings-field">
                  <span>课程说明</span>
                  <textarea
                    rows={3}
                    value={courseDescriptionDraft}
                    onChange={(event) => onCourseDescriptionDraftChange(event.target.value)}
                    placeholder="这门课程的学习目标与范围"
                    maxLength={500}
                    disabled={courseSettingsBusy}
                  />
                </label>
                <button
                  type="button"
                  className="secondary-button course-inline-settings-save"
                  onClick={onSaveCourseSettings}
                  disabled={!courseNameDraft.trim() || courseSettingsBusy}
                >
                  {courseSettingsBusy ? <GlassSpinner size={14} /> : <Save size={14} />}
                  {courseSettingsBusy ? '保存中…' : '保存'}
                </button>
              </div>
            </section>
            <section className="tool-card">
              <h3>
                <Database size={16} strokeWidth={1.7} />
                本地资料
              </h3>
              <div className="settings-fact">
                <span>数据源</span>
                <strong>{backendLabel}</strong>
              </div>
              <div className="settings-fact">
                <span>笔记本</span>
                <strong>{workspace.notebooks.length}</strong>
              </div>
              <div className="settings-fact">
                <span>题目</span>
                <strong>{workspace.problems.length}</strong>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
