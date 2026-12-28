import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Search,
  Sparkle,
  X,
} from 'lucide-react';
import { bundledMarbleAvatar, resolveNativeCourseAvatar } from '../assets';
import {
  getNativeStoreCourse,
  listNativeStoreCourses,
  nativeStoreAction,
} from '../data/platform-api-client';
import type { NativeStoreCourse, NativeStoreCourseDetail } from '../data/platform-api-contracts';
import { GlassSkeletonRows } from './GlassLoadMore';
import { PhoneEmpty, PhonePage } from './PhonePages';
import { CourseJoinDialog, CoursePrivacyNote } from './CourseJoinDialog';
import { subscribeVisibleRefresh } from '../lib/visible-refresh';
import {
  completeOnboardingStep,
  PLATFORM_TUTORIAL_COURSE_ID,
  onboardingStore,
} from '../lib/onboarding';
import { onboardingFeaturedCourses } from '../../../../lib/onboarding/store-featured';
import { handoutBadge } from '../../../../lib/handout-order';
import { groupStoreCoursesByCategory, storeCourseCategory } from '../lib/store-course-categories';
import {
  mockStoreEnabled,
  listMockStoreCourses,
  getMockStoreCourse,
  joinMockStoreCourse,
} from '../data/mock-store';
import {
  selectStoreCourses,
  storeCampuses,
  storeCatalogSections,
  storeTerm,
  storeTitle,
  type StoreSort,
} from '../lib/store-catalog';
import { useBackDismiss } from '../lib/use-back-dismiss';
import alpineLake from '../assets/store/alpine-lake.webp?url';
import coastalLighthouse from '../assets/store/coastal-lighthouse.webp?url';
import hilltopTemple from '../assets/store/hilltop-temple.webp?url';
import './teach-page.css';
import './store-page.css';

/**
 * App 商城，参照 App Store：精选轮播、热门排行、按学科及校区筛选的课程卡片、课程详情页。
 * 课程都是机构做好的，点「获取」只是加入（引用，不复制），之后变成「打开」。
 * 和网页 /store/courses 同一份数据。
 */

type JoinState = 'idle' | 'joining';

function hashId(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) | 0;
  return Math.abs(hash);
}

/** 每门课一种柔和底色，跟着它的弹珠色相走（没有弹珠时按 id 取）。 */
function tintFor(course: Pick<NativeStoreCourse, 'id' | 'avatarUrl'>): CSSProperties {
  const hue = bundledMarbleAvatar(course.avatarUrl)?.hue ?? (hashId(course.id) * 47) % 360;
  return {
    '--st-from': `hsl(${hue} 85% 88%)`,
    '--st-to': `hsl(${(hue + 40) % 360} 90% 94%)`,
    '--st-accent': `hsl(${hue} 55% 34%)`,
  } as CSSProperties;
}

function marbleFor(course: Pick<NativeStoreCourse, 'id' | 'courseCode' | 'avatarUrl'>): string {
  return (
    bundledMarbleAvatar(course.avatarUrl)?.url ??
    resolveNativeCourseAvatar(course.id, course.courseCode)
  );
}

function compactCount(value: number): string {
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`;
  return String(value);
}

/** 获取后，课程弹珠缩小飞向左上角（侧栏的课程列表）。 */
function flyMarble(from: HTMLElement | null, src: string) {
  if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rect = from.getBoundingClientRect();
  const size = Math.min(rect.width, rect.height);
  const marble = document.createElement('img');
  marble.src = src;
  marble.alt = '';
  marble.className = 'st-flying-marble';
  Object.assign(marble.style, {
    left: `${rect.left + (rect.width - size) / 2}px`,
    top: `${rect.top}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  document.body.appendChild(marble);
  const dx = 36 - (rect.left + rect.width / 2);
  const dy = 120 - (rect.top + rect.height / 2);
  const animation = marble.animate(
    [
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.3 - 70}px) scale(0.5)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.14)`, opacity: 0.15 },
    ],
    { duration: 820, easing: 'cubic-bezier(.5,0,.2,1)' },
  );
  animation.onfinish = () => marble.remove();
}

function GetButton({
  course,
  state,
  size = 'sm',
  onGet,
}: {
  course: NativeStoreCourse;
  state: JoinState;
  size?: 'sm' | 'lg' | 'hero';
  onGet: (course: NativeStoreCourse, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const joining = state === 'joining';
  const pending = !course.joined && course.applicationStatus === 'pending';
  const label = course.joined
    ? '打开'
    : pending
      ? '待批准'
      : course.admission?.mode === 'approval'
        ? '申请加入'
        : '获取';
  const hero =
    size === 'hero' && !pending && (course.joined || course.admission?.mode !== 'approval');
  return (
    <button
      type="button"
      className={`st-get st-get-${size}${course.joined ? ' is-open' : ''}${joining ? ' is-busy' : ''}`}
      aria-label={`${label}${hero ? '课程' : ''}${course.name}`}
      aria-busy={joining}
      data-onboarding={
        course.id === PLATFORM_TUTORIAL_COURSE_ID
          ? course.joined
            ? 'tutorial-open'
            : 'tutorial-get'
          : undefined
      }
      disabled={joining || pending}
      onClick={(event) => {
        event.stopPropagation();
        onGet(course, event);
      }}
    >
      {joining ? (
        <span className="st-get-ring" aria-hidden />
      ) : hero ? (
        <>
          {label}课程
          <ArrowRight size={20} aria-hidden />
        </>
      ) : (
        label
      )}
    </button>
  );
}

type CardProps = {
  course: NativeStoreCourse;
  state: JoinState;
  onOpen: (course: NativeStoreCourse, button: HTMLButtonElement) => void;
  onGet: (course: NativeStoreCourse, event: MouseEvent<HTMLButtonElement>) => void;
};

function courseStats(course: NativeStoreCourse, withTerm = false) {
  return (
    [
      withTerm && storeTerm(course),
      course.notebookCount && `${course.notebookCount} 章`,
      course.problemCount && `${course.problemCount} 题`,
    ]
      .filter(Boolean)
      .join(' · ') || storeCourseCategory(course).label
  );
}

// 商城有独立封面的头像主题，其他课程沿用资料页的场景图。
const covers: Record<string, string> = {
  SSR01: alpineLake,
  R21: coastalLighthouse,
  SSR04: hilltopTemple,
};

function sceneFor(course: NativeStoreCourse) {
  const avatar = bundledMarbleAvatar(course.avatarUrl) ?? bundledMarbleAvatar(marbleFor(course));
  return avatar && (covers[avatar.id] ?? avatar.sceneUrl);
}

function FeatureCard({ course, state, onOpen, onGet }: CardProps) {
  const title = storeTitle(course).replace(/^([a-z]+)-(?=[a-z]+\s*\d)/i, '$1 · ');
  return (
    <div className="st-feature" style={tintFor(course)}>
      <img className="st-cover" src={sceneFor(course)} alt="" fetchPriority="high" />
      <span className="st-kicker">
        <Sparkle size={22} fill="currentColor" aria-hidden />
        本周精选
      </span>
      <h2>
        <button
          type="button"
          className="st-more"
          onClick={(event) => onOpen(course, event.currentTarget)}
        >
          {title}
        </button>
      </h2>
      <p>{courseStats(course, true)}</p>
      <GetButton course={course} state={state} size="hero" onGet={onGet} />
    </div>
  );
}

function CourseCard({
  course,
  rank,
  showTerm,
  state,
  onOpen,
  onGet,
}: CardProps & {
  rank?: number;
  showTerm?: boolean;
}) {
  const title = storeTitle(course);
  return (
    <article className={rank ? 'st-row' : 'tp-course-card st-tile'}>
      {!rank && (
        <div className="st-art" style={tintFor(course)}>
          <img className="st-cover" loading="lazy" src={sceneFor(course)} alt="" />
        </div>
      )}
      <div className="tp-course-card-head">
        {rank && <span className="st-rank">{rank}</span>}
        <img className="tp-course-marble" loading="lazy" src={marbleFor(course)} alt="" data-fly />
        <div className="st-copy">
          <button
            type="button"
            className="st-more"
            title={title}
            onClick={(event) => onOpen(course, event.currentTarget)}
          >
            {title}
          </button>
          <small>{courseStats(course, showTerm)}</small>
        </div>
        <GetButton course={course} state={state} onGet={onGet} />
      </div>
    </article>
  );
}

function StoreHighlights({
  featured,
  ranked,
  stateOf,
  onOpen,
  onGet,
}: Pick<CardProps, 'onOpen' | 'onGet'> & {
  featured: NativeStoreCourse[];
  ranked: NativeStoreCourse[];
  stateOf: (course: NativeStoreCourse) => JoinState;
}) {
  const [slide, setSlide] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const current = featured[slide % featured.length];
  const move = (delta: number) => setSlide((i) => (i + delta + featured.length) % featured.length);
  return (
    <div className="st-highlights">
      <section className="st-carousel" aria-label="精选课程" aria-roledescription="轮播">
        <div aria-live="polite" aria-atomic="true">
          <FeatureCard
            key={current.id}
            course={current}
            state={stateOf(current)}
            onOpen={onOpen}
            onGet={onGet}
          />
        </div>
        {featured.length > 1 && (
          <div className="st-controls">
            <button type="button" aria-label="上一门精选课程" onClick={() => move(-1)}>
              <ChevronLeft aria-hidden />
            </button>
            <button type="button" aria-label="下一门精选课程" onClick={() => move(1)}>
              <ChevronRight aria-hidden />
            </button>
          </div>
        )}
      </section>
      <section className="st-popular">
        <header>
          <h2>热门课程{expanded && <small> · {ranked.length} 门</small>}</h2>
          {ranked.length > 4 && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? '收起' : '查看全部'}
              {expanded ? (
                <ChevronUp size={18} aria-hidden />
              ) : (
                <ChevronRight size={18} aria-hidden />
              )}
            </button>
          )}
        </header>
        <div className="st-ranking">
          {(expanded ? ranked : ranked.slice(0, 4)).map((course, i) => (
            <CourseCard
              key={course.id}
              course={course}
              rank={i + 1}
              state={stateOf(course)}
              onOpen={onOpen}
              onGet={onGet}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="st-shelf">
      <header className="st-shelf-head">
        <h2>{title}</h2>
      </header>
      {children}
    </section>
  );
}

/** 课程详情：大图标 + 获取，信息条，章节，简介，评价。 */
function StoreDetail({
  course,
  state,
  onBack,
  onGet,
  joinError,
}: {
  joinError?: string;
  course: NativeStoreCourse;
  state: JoinState;
  onBack: () => void;
  onGet: (course: NativeStoreCourse, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const [detail, setDetail] = useState<NativeStoreCourseDetail | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useBackDismiss(true, onBack, 20);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    let cancelled = false;
    (mockStoreEnabled ? getMockStoreCourse(course.id) : getNativeStoreCourse(course.id))
      .then((next) => {
        if (!cancelled) setDetail(next);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [course.id, attempt]);

  const merged = { ...(detail ?? course), joined: course.joined } as NativeStoreCourseDetail;
  const scene = sceneFor(course);
  const title = storeTitle(course);
  const facts = [
    merged.averageRating
      ? {
          label: `${compactCount(merged.reviewCount)} 个评分`,
          value: merged.averageRating.toFixed(1),
          stars: merged.averageRating,
        }
      : null,
    merged.learnerCount ? { label: '学习者', value: compactCount(merged.learnerCount) } : null,
    { label: '章节', value: String(merged.notebookCount) },
    merged.sceneCount ? { label: '课堂页', value: compactCount(merged.sceneCount) } : null,
    merged.problemCount ? { label: '题目', value: compactCount(merged.problemCount) } : null,
    merged.university ? { label: '学校', value: merged.university } : null,
    merged.campus ? { label: '校区', value: merged.campus } : null,
  ].filter(Boolean) as Array<{ label: string; value: string; stars?: number }>;

  return (
    <PhonePage title="课程详情" overlay largeTitle onBack={onBack}>
      <div className="tp-page st-detail">
        <header className="phone-large-head phone-large-head-aligned">
          <h1>课程详情</h1>
        </header>
        {scene ? (
          <div
            className="st-detail-scene"
            style={{ backgroundImage: `url("${scene}")` }}
            aria-hidden
          />
        ) : null}
        <header className={`st-detail-head${scene ? ' has-scene' : ''}`}>
          <img className="st-detail-marble" src={marbleFor(course)} alt="" aria-hidden data-fly />
          <div className="st-detail-title">
            <h2 ref={heading} tabIndex={-1}>
              {title}
            </h2>
            {course.courseCode && course.name.replace(/\s/g, '') !== title.replace(/\s/g, '') ? (
              <p>{course.name}</p>
            ) : null}
            {course.organization ? (
              <span className="st-org">
                {course.organization.name}
                {course.organization.verified ? (
                  <BadgeCheck size={14} strokeWidth={2} aria-label="已认证" />
                ) : null}
              </span>
            ) : null}
            <GetButton course={course} state={state} size="lg" onGet={onGet} />
            {joinError && (
              <p role="alert" className="phone-page-error">
                {joinError}
              </p>
            )}
            {course.organization && !course.joined ? <CoursePrivacyNote /> : null}
            {course.admission?.mode === 'approval' && !course.joined ? (
              <p>
                {course.applicationStatus === 'pending'
                  ? '待批准：申请已发送，等老师同意后就能进入课程'
                  : course.applicationStatus === 'rejected'
                    ? '上次申请未通过，可以重新填写申请'
                    : '加入需要老师同意'}
              </p>
            ) : null}
          </div>
        </header>

        <div className="st-facts" role="list">
          {facts.map((fact) => (
            <div key={fact.label} role="listitem">
              <small>{fact.label}</small>
              <strong>{fact.value}</strong>
              {fact.stars ? (
                <span className="st-stars" aria-hidden>
                  {'★★★★★'.slice(0, Math.round(fact.stars))}
                  <i>{'★★★★★'.slice(Math.round(fact.stars))}</i>
                </span>
              ) : null}
            </div>
          ))}
        </div>

        {detail?.notebooks.length ? (
          <Shelf title="章节">
            <div className="st-chapters">
              {detail.notebooks.map((notebook, index) => (
                <div key={notebook.id} className="st-chapter" style={tintFor(course)}>
                  <b>{handoutBadge(notebook.name, index)}</b>
                  <strong>{notebook.name}</strong>
                  <small>
                    {notebook.sceneCount ? `${notebook.sceneCount} 页` : ''}
                    {notebook.sceneCount && notebook.problemCount ? ' · ' : ''}
                    {notebook.problemCount ? `${notebook.problemCount} 题` : ''}
                  </small>
                </div>
              ))}
            </div>
          </Shelf>
        ) : loadFailed ? (
          <p className="phone-page-error" role="alert">
            暂时无法加载课程详情。
            <button
              type="button"
              onClick={() => {
                setLoadFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              重试
            </button>
          </p>
        ) : !detail ? (
          <GlassSkeletonRows rows={1} height={120} />
        ) : null}

        {merged.description ? (
          <section className="st-about">
            <p className={expanded ? 'is-open' : undefined}>{merged.description}</p>
            {!expanded && merged.description.length > 90 ? (
              <button type="button" onClick={() => setExpanded(true)}>
                更多
              </button>
            ) : null}
          </section>
        ) : null}

        {detail?.reviews.length ? (
          <Shelf title="评分及评价">
            <div className="st-review-summary">
              <strong>{merged.averageRating.toFixed(1)}</strong>
              <small>满分 5 分 · {compactCount(merged.reviewCount)} 个评分</small>
            </div>
            <div className="st-reviews">
              {detail.reviews.map((review) => (
                <article key={review.id} className="st-review">
                  <span className="st-stars" aria-label={`${review.rating} 星`}>
                    {'★★★★★'.slice(0, review.rating)}
                    <i>{'★★★★★'.slice(review.rating)}</i>
                  </span>
                  <p>{review.comment || '—'}</p>
                  <small>{review.reviewerName}</small>
                </article>
              ))}
            </div>
          </Shelf>
        ) : null}
      </div>
    </PhonePage>
  );
}

export function StorePage({
  onBack,
  onJoined,
  onOpenCourse,
}: {
  onBack: () => void;
  /** 加入后刷新课程列表，返回时课程已经在侧栏里。 */
  onJoined: (courseId: string) => Promise<void>;
  onOpenCourse: (courseId: string) => void;
}) {
  const [courses, setCourses] = useState<NativeStoreCourse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [joining, setJoining] = useState<Set<string>>(() => new Set());
  const [joinError, setJoinError] = useState<{ id: string; message: string } | null>(null);
  const [campus, setCampus] = useState('');
  const [sort, setSort] = useState<StoreSort>('popular');
  const searchInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [applying, setApplying] = useState<NativeStoreCourse | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const stop = subscribeVisibleRefresh(async () => {
      try {
        const next = await (mockStoreEnabled ? listMockStoreCourses() : listNativeStoreCourses());
        if (!cancelled) {
          setCourses(next);
          setError(null);
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [reload]);

  const all = useMemo(() => courses ?? [], [courses]);
  const ranked = useMemo(
    () => selectStoreCourses(all, { query: '', category: null, campus: '', sort: 'popular' }),
    [all],
  );
  const onboarding = useSyncExternalStore(onboardingStore.subscribe, onboardingStore.snapshot);
  const featured = onboardingFeaturedCourses(ranked, onboarding?.status === 'active');
  const categories = useMemo(() => groupStoreCoursesByCategory(all), [all]);
  const campuses = useMemo(() => storeCampuses(all), [all]);
  const filtering = Boolean(query.trim() || campus || category);
  const listed = useMemo(() => {
    if (filtering || sort !== 'popular')
      return selectStoreCourses(all, { query, category, campus, sort });
    // 默认首排优先展示不同的封面主题，每个主题只取热度最高的一门。
    const themes = new Set(['R13', ...Object.keys(covers)]);
    const first: NativeStoreCourse[] = [];
    const rest: NativeStoreCourse[] = [];
    for (const course of ranked) {
      const theme = bundledMarbleAvatar(course.avatarUrl)?.id;
      if (theme && themes.delete(theme)) first.push(course);
      else rest.push(course);
    }
    return [...first, ...rest];
  }, [all, ranked, category, campus, filtering, query, sort]);

  const sections = useMemo(
    () => storeCatalogSections(listed, { query, category, sort }),
    [listed, query, category, sort],
  );

  useEffect(() => {
    if (openId === null && opener.current) {
      opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [openId]);

  const stateOf = (course: NativeStoreCourse): JoinState =>
    joining.has(course.id) ? 'joining' : 'idle';
  const openCourse = (course: NativeStoreCourse, button: HTMLButtonElement) => {
    opener.current = button;
    setOpenId(course.id);
  };

  const get = async (course: NativeStoreCourse, event: MouseEvent<HTMLButtonElement>) => {
    if (course.joined) {
      onOpenCourse(mockStoreEnabled ? await joinMockStoreCourse(course.id) : course.id);
      return;
    }
    if (joining.has(course.id) || course.applicationStatus === 'pending') return;
    if (course.admission?.mode === 'approval' && !mockStoreEnabled) {
      setApplying(course);
      return;
    }
    const eventTarget = event.currentTarget;
    const marble =
      eventTarget
        .closest('.st-tile, .st-row, .st-detail-head')
        ?.querySelector<HTMLElement>('[data-fly]') ?? null;
    setJoining((ids) => new Set(ids).add(course.id));
    setJoinError(null);
    try {
      const result = mockStoreEnabled
        ? { courseId: await joinMockStoreCourse(course.id), status: 'joined' }
        : await nativeStoreAction(course.id, 'join');
      if (result.status === 'pending') {
        setCourses((current) =>
          (current ?? []).map((item) =>
            item.id === course.id ? { ...item, applicationStatus: 'pending' } : item,
          ),
        );
        return;
      }
      const joinedId = result.courseId;
      if (course.id === PLATFORM_TUTORIAL_COURSE_ID) completeOnboardingStep('store');
      flyMarble(marble ?? eventTarget, marbleFor(course));
      setCourses((current) =>
        (current ?? []).map((item) => (item.id === course.id ? { ...item, joined: true } : item)),
      );
      await onJoined(joinedId);
    } catch (cause) {
      setJoinError({
        id: course.id,
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setJoining((ids) => {
        const next = new Set(ids);
        next.delete(course.id);
        return next;
      });
    }
  };

  const openCourseData = openId ? all.find((course) => course.id === openId) : null;

  return (
    <>
      <PhonePage title="课程商城" overlay largeTitle onBack={onBack} inert={!!openCourseData}>
        <div className="tp-page st-page">
          <header className="st-head">
            <div className="phone-large-head phone-large-head-aligned">
              <h1>课程商城</h1>
            </div>
            <div className="st-filters">
              <div className="phone-search st-search">
                <Search size={20} aria-hidden />
                <input
                  ref={searchInput}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索课程、课号或学校"
                  aria-label="搜索商城课程"
                  type="search"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => {
                      setQuery('');
                      searchInput.current?.focus();
                    }}
                  >
                    <X size={16} aria-hidden />
                  </button>
                )}
              </div>
              <div className="st-select st-campus">
                <select
                  value={campus}
                  aria-label="校区"
                  onChange={(event) => setCampus(event.target.value)}
                >
                  <option value="">全部校区</option>
                  {campuses.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
          </header>

          {categories.length > 0 && (
            <nav className="phone-segmented st-categories" aria-label="课程分类">
              <button
                type="button"
                className={category === null ? 'is-active' : undefined}
                aria-pressed={category === null}
                onClick={() => setCategory(null)}
              >
                全部课程
              </button>
              {categories.map((group) => (
                <button
                  type="button"
                  key={group.id}
                  className={category === group.id ? 'is-active' : undefined}
                  aria-pressed={category === group.id}
                  onClick={() => setCategory(group.id)}
                >
                  {group.label}
                </button>
              ))}
            </nav>
          )}

          {joinError && !openCourseData && (
            <div className="st-join-error" role="alert">
              {joinError.message}
              <button type="button" aria-label="关闭提示" onClick={() => setJoinError(null)}>
                <X size={18} aria-hidden />
              </button>
            </div>
          )}
          {error && (
            <p className="phone-page-error" role="alert">
              {error}{' '}
              <button type="button" onClick={() => setReload((value) => value + 1)}>
                重试
              </button>
            </p>
          )}
          {courses === null ? (
            !error && (
              <>
                <GlassSkeletonRows rows={1} height={300} />
                <GlassSkeletonRows rows={3} height={64} />
              </>
            )
          ) : !all.length ? (
            <PhoneEmpty title="商城里还没有课程" hint="机构上架课程后会出现在这里。" />
          ) : (
            <>
              {!filtering && (
                <StoreHighlights
                  featured={featured}
                  ranked={ranked}
                  stateOf={stateOf}
                  onOpen={openCourse}
                  onGet={get}
                />
              )}
              <div className="st-explore">
                {sections.map((group, index) => (
                  // 排序控件始终挂在第一组，切换排序时保留键盘焦点。
                  <section
                    key={index === 0 ? 'first' : group.id}
                    className="st-subject"
                    aria-label={group.label}
                  >
                    <header className="tp-courses-heading">
                      <h2>{group.label}</h2>
                      <span role={sections.length === 1 ? 'status' : undefined}>
                        {group.courses.length} 门
                      </span>
                      {index === 0 && (
                        <div className="st-select st-sort">
                          <select
                            value={sort}
                            aria-label="课程排序"
                            onChange={(event) => setSort(event.target.value as StoreSort)}
                          >
                            <option value="popular">默认排序</option>
                            <option value="recent">最近更新</option>
                            <option value="problems">题目最多</option>
                            <option value="learners">学习人数</option>
                          </select>
                          <ChevronDown aria-hidden />
                        </div>
                      )}
                    </header>
                    {group.courses.length > 0 && (
                      <div className="tp-course-grid">
                        {group.courses.map((course) => (
                          <CourseCard
                            key={course.id}
                            course={course}
                            showTerm={filtering}
                            state={stateOf(course)}
                            onOpen={openCourse}
                            onGet={get}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                ))}
                {!listed.length && (
                  <div className="st-no-results">
                    <PhoneEmpty title="没有匹配的课程" hint="换个关键词或调整筛选条件。" />
                    <button
                      type="button"
                      onClick={() => {
                        setCategory(null);
                        setCampus('');
                        setQuery('');
                      }}
                    >
                      清除筛选
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </PhonePage>

      {openCourseData ? (
        <StoreDetail
          course={openCourseData}
          joinError={joinError?.id === openCourseData.id ? joinError.message : undefined}
          state={stateOf(openCourseData)}
          onBack={() => setOpenId(null)}
          onGet={get}
        />
      ) : null}
      {applying ? (
        <CourseJoinDialog
          course={applying}
          onClose={() => setApplying(null)}
          onSubmitted={async (status) => {
            const courseId = applying.id;
            setCourses((current) =>
              (current ?? []).map((item) =>
                item.id === courseId
                  ? {
                      ...item,
                      applicationStatus: status === 'pending' ? 'pending' : 'approved',
                      joined: status === 'joined',
                    }
                  : item,
              ),
            );
            setApplying(null);
            if (status === 'joined') await onJoined(courseId);
          }}
        />
      ) : null}
    </>
  );
}
