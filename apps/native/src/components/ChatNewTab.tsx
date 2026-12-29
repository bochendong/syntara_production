import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { resolveNativeCourseAvatar } from '../assets';
import folderIcon from '../assets/course-files/folder.png?url';
import { ChatFlight } from './ChatFlight';
import { useChatDeleted } from '../lib/chat-deletion';
import { getLocalRepository } from '../data/repository';
import type { LocalConversation, LocalCourseSummary } from '../domain/models';
import type { ChatTab } from './ChatDesk';

function CourseAvatar({ course }: { course: LocalCourseSummary }) {
  return (
    <img
      className="cnt-avatar"
      src={resolveNativeCourseAvatar(course.id, course.courseCode)}
      alt=""
      draggable={false}
    />
  );
}

export function ChatNewTab({
  side,
  courses,
  courseId,
  tabs,
  focus,
  choose,
}: {
  side: ChatTab['side'];
  courses: LocalCourseSummary[];
  courseId: string | null;
  tabs: ChatTab[];
  focus: () => void;
  choose: (courseId: string | null, files: boolean, conversationId?: string) => void;
}) {
  const scope = courses.find((course) => course.id === courseId);
  const scopeId = scope?.id;
  const [query, setQuery] = useState('');
  const [pickingCourse, setPickingCourse] = useState(false);
  const [chats, setChats] = useState<LocalConversation[]>([]);
  const [failed, setFailed] = useState(false);
  useChatDeleted(({ courseId, id }) => {
    if (scopeId === courseId) setChats((rows) => rows.filter((chat) => chat.id !== id));
  });
  useEffect(() => {
    // Never use the global recent-chat feed inside a course tab.
    if (!scopeId) return;
    let disposed = false;
    void getLocalRepository()
      .then((repo) => repo.listConversations([scopeId]))
      .then(
        (rows) => {
          if (!disposed) {
            setFailed(false);
            setChats(rows);
          }
        },
        () => {
          if (!disposed) setFailed(true);
        },
      );
    return () => {
      disposed = true;
    };
  }, [scopeId]);

  if (courseId !== null && !scope)
    return (
      <div className="chat-desk-loading" role="status" data-chat-side={side}>
        这门课程暂时不可用
      </div>
    );
  const searchLabel = scope ? '搜索本课程聊天' : '搜索课程';
  const keyword = query.trim().toLowerCase();
  const matches =
    !scope && (pickingCourse || keyword)
      ? courses.filter((c) =>
          [c.courseCode, c.name].some((name) => name?.toLowerCase().includes(keyword)),
        )
      : [];
  const recent =
    !scope || pickingCourse
      ? []
      : chats
          .filter(
            (chat) =>
              chat.courseId === scope.id &&
              !tabs.some((t) => t.courseId === chat.courseId && t.conversationId === chat.id) &&
              chat.title.toLowerCase().includes(keyword),
          )
          .slice(0, keyword ? 30 : 3);
  function reset() {
    setPickingCourse(false);
    setQuery('');
  }
  return (
    <section
      className="chat-new-tab"
      aria-label="新标签页"
      data-chat-side={side}
      onFocusCapture={focus}
      onPointerDownCapture={focus}
    >
      <div className="cnt-panel">
        <label className="cnt-search">
          <Search size={17} aria-hidden />
          <input
            type="search"
            value={query}
            aria-label={searchLabel}
            placeholder={searchLabel}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape') {
                event.preventDefault();
                reset();
              }
              if (event.key === 'Enter' && keyword) {
                if (matches.length) choose(matches[0].id, true);
                else if (recent.length) choose(recent[0].courseId, false, recent[0].id);
              }
            }}
          />
        </label>
        {!keyword && !pickingCourse ? (
          <>
            <div className="cnt-heading">
              打开
              {scope && (
                <span>
                  <CourseAvatar course={scope} />
                  <span>{scope.courseCode || scope.name}</span>
                </span>
              )}
            </div>
            <div className="cnt-actions">
              <button
                type="button"
                onClick={() => (scope ? choose(scope.id, true) : setPickingCourse(true))}
              >
                <img className="cnt-folder" src={folderIcon} alt="" draggable={false} />
                工作空间
              </button>
              <button type="button" onClick={() => choose(scope?.id ?? null, false)}>
                <ChatFlight />
                新聊天
              </button>
            </div>
          </>
        ) : (
          <div className="cnt-heading">
            {pickingCourse ? '选择课程' : '搜索结果'}
            <button type="button" onClick={reset}>
              取消
            </button>
          </div>
        )}
        <div className="cnt-results" key={keyword}>
          {matches.map((course) => (
            <button type="button" key={course.id} onClick={() => choose(course.id, true)}>
              <CourseAvatar course={course} />
              <span>{course.courseCode || course.name}</span>
              <small>工作空间</small>
            </button>
          ))}
          {!keyword && recent.length > 0 && <div className="cnt-heading">最近聊天</div>}
          {scope &&
            recent.map((chat) => (
              <button type="button" key={chat.id} onClick={() => choose(scope.id, false, chat.id)}>
                <CourseAvatar course={scope} />
                <span>{chat.title || '新聊天'}</span>
                <small>{scope.courseCode || scope.name}</small>
              </button>
            ))}
          {(keyword || pickingCourse) && !matches.length && !recent.length && (
            <p role="status">
              {pickingCourse
                ? '没有可用的课程'
                : failed
                  ? '暂时无法加载聊天记录'
                  : scope
                    ? '本课程没有匹配的聊天'
                    : '未找到匹配的课程'}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
