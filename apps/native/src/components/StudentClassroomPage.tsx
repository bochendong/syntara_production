import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, LayoutGrid, List } from 'lucide-react';

import { profileThemeForAvatar, resolveNativeCourseAvatar } from '../assets';
import type { LocalCourse } from '../domain/models';

import {
  nativeClassroomAction,
  type NativeClassroomItem,
  type NativeClassroomSession,
  type NativeClassroomState,
} from '../data/platform-api-client';
import type { ClassroomOpenProblem } from './ClassroomPanel';
import { CourseModal } from './CourseModal';
import { PhoneEmpty, PhonePage } from './PhonePages';
import { SheetCell, progressStatus } from './problem-bank/answer-sheet';
import { ProblemTitleText } from './problem-bank/problem-rich-text';
import { clock, courseLabel, Marble, problemName, teachResultStatus } from './teach-shared';
import { classSessionLabel } from '../lib/class-session-label';
import './teach-page.css';
import './student-classroom.css';
import './course-pages.css';

/**
 * 学生的「上课」页（网页版、iPad、电脑 App；手机没有）：
 * 先选课程，再进入正在上的课或回看历史课次；课堂码也可直接加入。
 * 课内是题单和自己的弹珠，点开就是平常的做题页，做完回到这里。
 * 从这里交的题记到这节课上，下课后回来补交也算。
 */
type ClassroomCourse = Pick<LocalCourse, 'id' | 'name' | 'courseCode'>;

export function StudentClassroomPage({
  courses,
  teachingSection,
  state,
  onState,
  initialSessionId,
  onBack,
  onJoinedCourse,
  onOpenProblem,
}: {
  courses: ClassroomCourse[];
  teachingSection?: ReactNode;
  state: NativeClassroomState;
  onState: (state: NativeClassroomState) => void;
  initialSessionId: string | null;
  onBack: () => void;
  /** 进课堂 / 进班后可能多了一门课，App 重新同步课程列表。 */
  onJoinedCourse: (courseId: string) => Promise<void>;
  onOpenProblem: ClassroomOpenProblem;
}) {
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId);
  const [courseId, setCourseId] = useState<string | null>(null);
  // 保留仍可回看的课次，即使课程暂未出现在本机课程列表中。
  const courseMap = new Map(courses.map((course) => [course.id, course]));
  for (const entry of [...state.sessions, ...state.past]) {
    if (!courseMap.has(entry.courseId)) {
      courseMap.set(entry.courseId, {
        id: entry.courseId,
        name: entry.courseName,
        courseCode: null,
      });
    }
  }
  const enterSession = (id: string) => {
    const entry = [...state.sessions, ...state.past].find((value) => value.id === id);
    if (entry) setCourseId(entry.courseId);
    setSessionId(id);
  };
  const session =
    [...state.sessions, ...state.past].find((entry) => entry.id === sessionId) ?? null;
  if (session?.joined) {
    return (
      <ClassroomSession
        key={session.id}
        session={session}
        onBack={() => {
          setCourseId(session.courseId);
          setSessionId(null);
        }}
        onOpenProblem={onOpenProblem}
      />
    );
  }
  return (
    <ClassroomHome
      courses={[...courseMap.values()]}
      teachingSection={teachingSection}
      course={courseId ? (courseMap.get(courseId) ?? null) : null}
      onSelectCourse={setCourseId}
      state={state}
      onState={onState}
      onBack={onBack}
      onJoinedCourse={onJoinedCourse}
      onEnter={enterSession}
    />
  );
}

function ClassroomHome({
  teachingSection,
  courses,
  course,
  onSelectCourse,
  state,
  onState,
  onBack,
  onJoinedCourse,
  onEnter,
}: {
  courses: ClassroomCourse[];
  teachingSection?: ReactNode;
  course: ClassroomCourse | null;
  onSelectCourse: (courseId: string | null) => void;
  state: NativeClassroomState;
  onState: (state: NativeClassroomState) => void;
  onBack: () => void;
  onJoinedCourse: (courseId: string) => Promise<void>;
  onEnter: (sessionId: string) => void;
}) {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const sessions = state.sessions.filter((session) => session.courseId === course?.id);
  const past = state.past.filter((session) => session.courseId === course?.id);
  const title = course ? courseLabel(course) : '上课';
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);

  const join = async (
    payload: { action: 'join-code'; code: string } | { action: 'join-session'; sessionId: string },
  ) => {
    setBusy(payload.action === 'join-code' ? 'code' : payload.sessionId);
    setMessage(null);
    try {
      const result = await nativeClassroomAction(payload);
      onState({ sessions: result.sessions, past: result.past ?? [] });
      await onJoinedCourse(result.joined.courseId);
      setCode('');
      setShowCode(false);
      if (result.joined.kind === 'session' && result.joined.sessionId) {
        onEnter(result.joined.sessionId);
      } else {
        onSelectCourse(result.joined.courseId);
        setMessage({ tone: 'ok', text: '已进班' });
      }
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : '进入失败' });
    } finally {
      setBusy('');
    }
  };

  return (
    <PhonePage
      title={title}
      overlay
      largeTitle
      onBack={course ? () => onSelectCourse(null) : onBack}
    >
      <div className="tp-page tc-page">
        <header className="phone-large-head phone-large-head-aligned tp-head">
          <h1>{title}</h1>
          <button
            type="button"
            className="tp-course-card-publish tc-code-toggle"
            aria-expanded={showCode}
            aria-haspopup="dialog"
            disabled={Boolean(busy)}
            onClick={() => {
              setMessage(null);
              setShowCode(true);
            }}
          >
            输入课堂码 / 班级码
          </button>
        </header>
        {showCode ? (
          <CourseModal
            title="输入课堂码 / 班级码"
            busy={busy === 'code'}
            onClose={() => {
              setShowCode(false);
              setMessage(null);
            }}
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy && code.length === 6) void join({ action: 'join-code', code });
              }}
            >
              <label className="cp-field">
                6 位课堂码或班级码
                <input
                  value={code}
                  onChange={(event) =>
                    setCode(
                      event.target.value
                        .toUpperCase()
                        .replace(/[^0-9A-Z]/g, '')
                        .slice(0, 6),
                    )
                  }
                  disabled={busy === 'code'}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="输入 6 位字母或数字"
                />
              </label>
              {message?.tone === 'error' ? (
                <p className="cp-error" role="alert">
                  {message.text}
                </p>
              ) : null}
              <div className="cp-form-actions">
                <button className="cp-primary" type="submit" disabled={code.length !== 6 || !!busy}>
                  {busy === 'code' ? '进入中' : '进入'}
                </button>
              </div>
            </form>
          </CourseModal>
        ) : null}
        {!showCode && message ? (
          <p className={`tc-message is-${message.tone}`} role="status">
            {message.text}
          </p>
        ) : null}

        {!course ? (
          <>
            {teachingSection}
            {(courses.length > 0 || !teachingSection) && (
              <ClassroomCourseList
                assisted={!!teachingSection}
                courses={courses}
                state={state}
                onOpen={(id) => {
                  setMessage(null);
                  onSelectCourse(id);
                }}
              />
            )}
          </>
        ) : (
          <>
            {sessions.length ? <p className="phone-group-title">正在上课</p> : null}
            {sessions.length ? (
              <div className="phone-group">
                {sessions.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    className="phone-row"
                    disabled={busy === session.id}
                    onClick={() =>
                      session.joined
                        ? onEnter(session.id)
                        : void join({ action: 'join-session', sessionId: session.id })
                    }
                  >
                    <span className="tl-dot" aria-hidden />
                    <span className="tp-course-copy">
                      <strong>{classSessionLabel(session)}</strong>
                      <small>{session.teacherName}</small>
                    </span>
                    {session.joined ? (
                      <ChevronRight size={16} className="tp-chevron" aria-hidden />
                    ) : (
                      <span className="tp-live-pill">
                        {busy === session.id ? '进入中' : '进入'}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : null}

            {past.length ? <p className="phone-group-title">上过的课</p> : null}
            {past.length ? (
              <div className="phone-group">
                {past.map((session) => {
                  const done = session.items.filter((item) => item.myStatus).length;
                  return (
                    <button
                      key={session.id}
                      type="button"
                      className="phone-row"
                      onClick={() => onEnter(session.id)}
                    >
                      <span className="tp-course-copy">
                        <strong>{classSessionLabel(session)}</strong>
                        <small>
                          {clock(session.startedAt)} · {done}/{session.items.length}
                        </small>
                      </span>
                      <ChevronRight size={16} className="tp-chevron" aria-hidden />
                    </button>
                  );
                })}
              </div>
            ) : null}
            {!sessions.length && !past.length ? (
              <PhoneEmpty
                title="还没有课堂"
                hint="老师开课后会显示在这里，也可以输入课堂码加入。"
              />
            ) : null}
          </>
        )}
      </div>
    </PhonePage>
  );
}

function ClassroomCourseList({
  assisted,
  courses,
  state,
  onOpen,
}: {
  assisted: boolean;
  courses: ClassroomCourse[];
  state: NativeClassroomState;
  onOpen: (id: string) => void;
}) {
  if (!courses.length) {
    return <PhoneEmpty title="还没有课程" hint="添加课程，或输入老师给你的课堂码 / 班级码。" />;
  }
  const liveIds = new Set(state.sessions.map((session) => session.courseId));
  const featured = courses.find((entry) => liveIds.has(entry.id));
  const remaining = courses.filter((entry) => entry.id !== featured?.id);
  const avatar = featured && resolveNativeCourseAvatar(featured.id, featured.courseCode);
  const scene = avatar && profileThemeForAvatar(avatar)?.backgroundUrl;
  return (
    <div className="tc-course-directory">
      {featured && (
        <article className="tc-featured-course">
          <img className="tc-featured-cover" src={scene || avatar} alt="" />
          <div className="tc-featured-copy">
            <span className="tc-course-status is-live">正在上课</span>
            <h2>{courseLabel(featured)}</h2>
            <div className="tc-featured-actions">
              <img src={avatar} alt="" />
              <button type="button" onClick={() => onOpen(featured.id)}>
                进入课堂 <ChevronRight size={18} aria-hidden />
              </button>
            </div>
          </div>
        </article>
      )}
      {remaining.length > 0 && (
        <section>
          <header className="tc-directory-heading">
            <h2>{featured ? '其他课程' : assisted ? '我修读的课程' : '我的课程'}</h2>
            <span>{remaining.length} 门课程</span>
          </header>
          <ul className="tc-directory-list">
            {remaining.map((entry) => {
              const image = resolveNativeCourseAvatar(entry.id, entry.courseCode);
              const live = liveIds.has(entry.id);
              const pastCount = state.past.filter(
                (session) => session.courseId === entry.id,
              ).length;
              return (
                <li key={entry.id}>
                  <button type="button" onClick={() => onOpen(entry.id)}>
                    <img src={profileThemeForAvatar(image)?.backgroundUrl || image} alt="" />
                    <span className="tc-directory-copy">
                      <strong>{courseLabel(entry)}</strong>
                      <span className={`tc-course-status${live ? ' is-live' : ''}`}>
                        {live
                          ? '正在上课'
                          : pastCount
                            ? `上过 ${pastCount} 节课`
                            : '暂无正在上的课'}
                      </span>
                    </span>
                    <ChevronRight size={20} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

type ClassroomSessionContentData = Pick<
  NativeClassroomSession,
  'id' | 'number' | 'name' | 'status' | 'courseId' | 'items'
>;

function ClassroomSession({
  session,
  onBack,
  onOpenProblem,
}: {
  session: ClassroomSessionContentData & Pick<NativeClassroomSession, 'courseName'>;
  onBack: () => void;
  onOpenProblem: ClassroomOpenProblem;
}) {
  return (
    <PhonePage title={classSessionLabel(session)} overlay largeTitle onBack={onBack}>
      <div className="tp-page tc-page">
        <header className="phone-large-head phone-large-head-aligned tp-head">
          <h1>{classSessionLabel(session)}</h1>
          <span className="tp-term">{session.courseName}</span>
        </header>
        <ClassroomSessionProblems session={session} onOpenProblem={onOpenProblem} />
      </div>
    </PhonePage>
  );
}

export type ClassroomProblemView = 'list' | 'grid';

export function ClassroomSessionProblems({
  session,
  onOpenProblem,
  teacherView,
}: {
  session: ClassroomSessionContentData;
  onOpenProblem: ClassroomOpenProblem;
  teacherView?: {
    view: ClassroomProblemView;
    onChange: (view: ClassroomProblemView) => void;
  };
}) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const seen = useRef(new Set(session.items.map((item) => item.id)));
  const live = session.status === 'live';

  // 老师加了题：一个小提示 + 新弹珠弹出来。
  const itemKey = session.items.map((item) => item.id).join(',');
  useEffect(() => {
    const added = session.items.filter((item) => !seen.current.has(item.id));
    seen.current = new Set(session.items.map((item) => item.id));
    if (!added.length) return;
    const showTimer = window.setTimeout(() => {
      setFresh(new Set(added.map((item) => item.id)));
      setToast(added.length > 1 ? `新题 · ${added.length} 道` : `新题 · ${added[0].title}`);
    }, 0);
    const hideTimer = window.setTimeout(() => {
      setToast('');
      setFresh(new Set());
    }, 2_600);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
    // 题单变了才看一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey]);

  const open = async (item: NativeClassroomItem) => {
    setBusy(item.id);
    setError('');
    try {
      await onOpenProblem({
        courseId: session.courseId,
        problemIds: session.items.map((entry) => entry.problemId),
        problemId: item.problemId,
        title: classSessionLabel(session),
        classSessionId: session.id,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '打不开这道题');
    } finally {
      setBusy('');
    }
  };

  const done = session.items.filter((item) => item.myStatus).length;
  return (
    <>
      <div className="tc-status">
        {teacherView ? (
          <span>题单</span>
        ) : (
          <>
            {live ? <span className="tl-dot" aria-hidden /> : null}
            <span>{live ? '上课中' : '已下课'}</span>
          </>
        )}
        {session.items.length ? (
          <b>
            {done}/{session.items.length}
          </b>
        ) : null}
        {teacherView && session.items.length ? (
          <div className="pb-view-toggle" role="group" aria-label="题单显示方式">
            <button
              type="button"
              className={teacherView.view === 'grid' ? 'is-active' : undefined}
              onClick={() => teacherView.onChange('grid')}
              aria-label="答题卡"
              aria-pressed={teacherView.view === 'grid'}
              title="答题卡"
            >
              <LayoutGrid size={16} aria-hidden />
            </button>
            <button
              type="button"
              className={teacherView.view === 'list' ? 'is-active' : undefined}
              onClick={() => teacherView.onChange('list')}
              aria-label="列表"
              aria-pressed={teacherView.view === 'list'}
              title="列表"
            >
              <List size={16} aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      {error ? <p className="phone-page-error">{error}</p> : null}
      {!session.items.length ? (
        <PhoneEmpty title={teacherView ? '这节课还没有题' : '等老师加题'} hint="" />
      ) : teacherView?.view === 'grid' ? (
        <div className="pb-sheet" role="list" aria-label="课堂答题卡">
          {session.items.map((item, index) => (
            <span key={item.id} role="listitem">
              <SheetCell
                number={item.number ?? index + 1}
                status={progressStatus(item.myStatus)}
                title={problemName(item)}
                disabled={Boolean(busy)}
                onClick={() => void open(item)}
              />
            </span>
          ))}
        </div>
      ) : (
        <ol className="tc-items">
          {session.items.map((item) => {
            const status = item.myStatus ?? 'none';
            const label = teachResultStatus(status, item.myAttempts).label;
            return (
              <li key={item.id} className={fresh.has(item.id) ? 'is-fresh' : undefined}>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  aria-busy={busy === item.id}
                  onClick={() => void open(item)}
                >
                  <Marble status={status} attempts={item.myAttempts} size={34} />
                  <span className="tc-item-copy">
                    <strong>
                      <ProblemTitleText content={problemName(item)} />
                    </strong>
                    <small>
                      {label === '没交' ? '未作答' : label}
                      {item.myAttempts > 1 ? ` · ${item.myAttempts} 次` : ''}
                    </small>
                  </span>
                  <ChevronRight size={17} className="tp-chevron" aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {toast ? (
        <div className="tc-toast" role="status">
          {toast}
        </div>
      ) : null}
    </>
  );
}
