'use client';

import { type ReactNode, useState, useEffect, useCallback, useMemo } from 'react';
import {
  Brain,
  Loader2,
  BookOpen,
  Workflow,
  Database,
  Layers3,
  Share2,
  Lock,
  Search,
  FileText,
  Target,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CourseRecord } from '@/lib/utils/database';
import { type StageListItem, listStagesByCourse } from '@/lib/utils/stage-storage';
import {
  type CourseProblemClientSummary,
  listCourseProblemSummaries,
} from '@/lib/utils/notebook-problem-api';
import { type StudyMemoryApiRecord, listStudyMemoryRecords } from '@/lib/utils/study-memory-api';
import { getCourse } from '@/lib/utils/course-storage';
import { backendJson } from '@/lib/utils/backend-api';
import { getLocalStudyMemoryUserId, loadStudyMemory } from '@/lib/learning/study-memory';
import { getDefaultCoursePublicMemories } from '@/lib/learning/default-public-memories';
import { MemoryPageHeader } from '@/components/memory/memory-page-header';
import Link from 'next/link';
import type {
  NotebookMemoryRecordBundle,
  MemorySearchRunState,
  MemorySearchResponse,
  NotebookIndexView,
  RecallPreviewSection,
} from './course-memory/types';
import { isActive, compactText, formatTime } from './course-memory/format';
import {
  notebookApiPublicMemory,
  apiPublicMemory,
  defaultPublicMemory,
  notebookPublicMemory,
  apiPrivateMemory,
  notebookApiPrivateMemory,
  notebookPrivateMemory,
  weakPointMemory,
  collectKnowledgeSources,
  buildCourseFacts,
  buildCoursePublicMarkdown,
  purposeLabel,
} from './course-memory/records';
import { mergeDuplicateCourseTemplates, collectCourseTemplates } from './course-memory/templates';
import { manualCpscGraphTemplates } from './course-memory/graph-templates';
import { shuffledProblemSuggestionTitles, CourseMemorySearchPanel } from './course-memory/search';
import {
  MetricStrip,
  CourseFactsPanel,
  RecallPreviewPanel,
  TemplateRegistryPanel,
  Panel,
  PublicMemoryList,
  NotebookIndexPanel,
  KnowledgeSourcesPanel,
  PrivateMemoryPanel,
  MarkdownDocument,
  NotebookMemoryAgentDirectory,
  EmptyState,
} from './course-memory/panels';

type CourseMemoryPageClientProps = {
  courseId: string;
  initialTab?: CourseMemoryTab;
  pageTitle?: string;
  pageEyebrow?: string;
};

type CourseMemoryTab = 'overview' | 'templates' | 'public' | 'private' | 'search';

function TabButton({
  active,
  children,
  icon: Icon,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  icon: typeof Brain;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors',
        active
          ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
          : 'border-slate-200/85 bg-white/86 text-slate-700 hover:border-blue-200 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]',
      )}
    >
      <Icon className="size-3.5" strokeWidth={1.9} />
      {children}
    </button>
  );
}

export function CourseMemoryPageClient({
  courseId,
  initialTab = 'overview',
  pageTitle = '课程记忆',
  pageEyebrow = '课程记忆',
}: CourseMemoryPageClientProps) {
  const [course, setCourse] = useState<CourseRecord | null | undefined>(undefined);
  const [notebooks, setNotebooks] = useState<StageListItem[]>([]);
  const [courseProblemSummaries, setCourseProblemSummaries] = useState<
    CourseProblemClientSummary[]
  >([]);
  const [dbMemories, setDbMemories] = useState<StudyMemoryApiRecord[]>([]);
  const [dbNotebookMemories, setDbNotebookMemories] = useState<NotebookMemoryRecordBundle[]>([]);
  const [dbAvailable, setDbAvailable] = useState(false);
  const [activeTab, setActiveTab] = useState<CourseMemoryTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestionBatchSeed] = useState(() => Date.now());
  const [searchRun, setSearchRun] = useState<MemorySearchRunState>({
    status: 'idle',
    query: '',
  });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [loadedCourse, loadedNotebooks, loadedProblemSummaries, loadedMemories] =
        await Promise.all([
          getCourse(courseId),
          listStagesByCourse(courseId).catch(() => []),
          listCourseProblemSummaries(courseId).catch(() => []),
          listStudyMemoryRecords({ targetType: 'course', targetId: courseId })
            .then((memories) => ({ ok: true, memories }))
            .catch(() => ({ ok: false, memories: [] as StudyMemoryApiRecord[] })),
        ]);
      const loadedNotebookMemories =
        loadedMemories.ok && loadedNotebooks.length > 0
          ? await Promise.all(
              loadedNotebooks.map((notebook) =>
                listStudyMemoryRecords({ targetType: 'notebook', targetId: notebook.id })
                  .then((memories) => ({ notebookId: notebook.id, memories }))
                  .catch(() => ({ notebookId: notebook.id, memories: [] })),
              ),
            )
          : [];
      if (!alive) return;
      setCourse(loadedCourse ?? null);
      setNotebooks(loadedNotebooks);
      setCourseProblemSummaries(loadedProblemSummaries);
      setDbMemories(loadedMemories.memories);
      setDbNotebookMemories(loadedNotebookMemories);
      setDbAvailable(loadedMemories.ok);
    })();
    return () => {
      alive = false;
    };
  }, [courseId]);

  const runMemorySearch = useCallback(
    async (nextQuery?: string) => {
      const query = (nextQuery ?? searchQuery).trim();
      if (!query) return;
      setSearchQuery(query);
      setSearchRun((current) => ({
        status: 'loading',
        query,
        data: current.query === query ? current.data : undefined,
      }));

      try {
        const data = await backendJson<MemorySearchResponse>('/api/memory/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetType: 'course',
            targetId: courseId,
            query,
          }),
        });
        setSearchRun({ status: 'success', query, data });
      } catch (error) {
        setSearchRun({
          status: 'error',
          query,
          error: error instanceof Error ? error.message : '搜索失败，请稍后再试。',
        });
      }
    },
    [courseId, searchQuery],
  );

  const userId = getLocalStudyMemoryUserId();
  const notebookProfiles = useMemo(
    () =>
      notebooks.map((notebook) => ({
        notebook,
        profile: loadStudyMemory(userId, notebook.id),
      })),
    [notebooks, userId],
  );

  const notebooksById = useMemo(
    () => new Map(notebooks.map((notebook) => [notebook.id, notebook] as const)),
    [notebooks],
  );
  const dbPublicMemories = useMemo(
    () => dbMemories.filter((memory) => memory.scope === 'public' && isActive(memory)),
    [dbMemories],
  );
  const dbNotebookPublicMemories = useMemo(
    () =>
      dbNotebookMemories.flatMap(({ notebookId, memories }) => {
        const notebook = notebooksById.get(notebookId);
        if (!notebook) return [];
        return memories
          .filter((memory) => memory.scope === 'public' && isActive(memory))
          .map((memory) => notebookApiPublicMemory(notebook, memory));
      }),
    [dbNotebookMemories, notebooksById],
  );
  const coursePublicMemories = useMemo(() => {
    if (!course) return [];
    if (dbPublicMemories.length > 0) return dbPublicMemories.map(apiPublicMemory);
    return getDefaultCoursePublicMemories(course).map(defaultPublicMemory);
  }, [course, dbPublicMemories]);
  const notebookPublicMemories = useMemo(
    () =>
      [
        ...dbNotebookPublicMemories,
        ...notebookProfiles.flatMap(({ notebook, profile }) =>
          profile.publicMemories
            .filter(isActive)
            .map((memory) => notebookPublicMemory(notebook, memory)),
        ),
      ].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    [dbNotebookPublicMemories, notebookProfiles],
  );
  const courseTemplates = useMemo(
    () =>
      mergeDuplicateCourseTemplates([
        ...manualCpscGraphTemplates(course, notebooks),
        ...collectCourseTemplates([...coursePublicMemories, ...notebookPublicMemories]),
      ]),
    [course, coursePublicMemories, notebookPublicMemories, notebooks],
  );
  const privateMemories = useMemo(() => {
    const dbPrivate = dbMemories
      .filter((memory) => memory.scope === 'private' && isActive(memory))
      .map(apiPrivateMemory);
    const dbNotebookPrivate = dbNotebookMemories.flatMap(({ notebookId, memories }) => {
      const notebook = notebooksById.get(notebookId);
      if (!notebook) return [];
      return memories
        .filter((memory) => memory.scope === 'private' && isActive(memory))
        .map((memory) => notebookApiPrivateMemory(notebook, memory));
    });
    const notebookPrivate = notebookProfiles.flatMap(({ notebook, profile }) => [
      ...profile.privateMemories
        .filter(isActive)
        .map((memory) => notebookPrivateMemory(notebook, memory)),
      ...profile.weakPoints
        .filter((point) => point.status === 'open')
        .map((point) => weakPointMemory(notebook, point)),
    ]);
    return [...dbPrivate, ...dbNotebookPrivate, ...notebookPrivate].sort(
      (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
    );
  }, [dbMemories, dbNotebookMemories, notebookProfiles, notebooksById]);

  const notebookIndex = useMemo<NotebookIndexView[]>(
    () =>
      notebooks
        .map((notebook) => {
          const dbBundle = dbNotebookMemories.find((bundle) => bundle.notebookId === notebook.id);
          const dbNotebookPublic = (dbBundle?.memories || []).filter(
            (memory) => memory.scope === 'public' && isActive(memory),
          );
          const dbNotebookPrivate = (dbBundle?.memories || []).filter(
            (memory) => memory.scope === 'private' && isActive(memory),
          );
          const localProfile = notebookProfiles.find((item) => item.notebook.id === notebook.id);
          const localPublic = localProfile?.profile.publicMemories.filter(isActive) || [];
          const localPrivate = localProfile?.profile.privateMemories.filter(isActive) || [];
          const localWeak =
            localProfile?.profile.weakPoints.filter((point) => point.status === 'open') || [];
          const relatedPublic = notebookPublicMemories.filter(
            (memory) => memory.notebookId === notebook.id,
          );
          const latest = [...relatedPublic].sort(
            (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
          )[0];

          return {
            notebook,
            publicCount: dbNotebookPublic.length + localPublic.length,
            privateCount: dbNotebookPrivate.length + localPrivate.length,
            weakCount: localWeak.length,
            sourceCount: relatedPublic.reduce(
              (sum, memory) => sum + memory.sourceReferences.length,
              0,
            ),
            latestTitle: latest?.title,
            updatedAt: Math.max(notebook.updatedAt || 0, latest?.updatedAt || 0),
          };
        })
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    [dbNotebookMemories, notebookProfiles, notebookPublicMemories, notebooks],
  );

  const knowledgeSources = useMemo(
    () =>
      course
        ? collectKnowledgeSources({
            course,
            notebooks,
            memories: [...coursePublicMemories, ...notebookPublicMemories],
          })
        : [],
    [course, coursePublicMemories, notebookPublicMemories, notebooks],
  );
  const courseFacts = useMemo(
    () =>
      course
        ? buildCourseFacts({
            course,
            notebooks,
            dbAvailable,
            publicMemoryCount: coursePublicMemories.length + notebookPublicMemories.length,
            privateMemoryCount: privateMemories.length,
          })
        : [],
    [
      course,
      coursePublicMemories.length,
      dbAvailable,
      notebookPublicMemories.length,
      notebooks,
      privateMemories.length,
    ],
  );
  const publicMarkdown = useMemo(
    () =>
      buildCoursePublicMarkdown({
        courseName: course?.name || '课程',
        courseMemories: coursePublicMemories,
        notebookMemories: notebookPublicMemories,
      }),
    [course?.name, coursePublicMemories, notebookPublicMemories],
  );
  const recallPreviewSections = useMemo<RecallPreviewSection[]>(
    () => [
      {
        id: 'facts',
        title: '静态事实',
        subtitle: '课程级当前值',
        items: courseFacts.slice(0, 4).map((fact) => ({
          id: fact.id,
          title: fact.label,
          text: fact.value,
        })),
      },
      {
        id: 'direct',
        title: '解题模板',
        subtitle: '公共记忆抽取',
        items: courseTemplates.slice(0, 3).map((template) => ({
          id: template.id,
          title: template.title,
          text: compactText(template.summary, 120),
        })),
      },
      {
        id: 'semantic',
        title: '笔记本发现',
        subtitle: '公共记忆索引',
        items: notebookPublicMemories.slice(0, 3).map((memory) => ({
          id: memory.id,
          title: memory.notebookName ? `${memory.notebookName}：${memory.title}` : memory.title,
          text: compactText(memory.text, 120),
        })),
      },
      {
        id: 'private',
        title: '私有信号',
        subtitle: '学习状态',
        items: privateMemories.slice(0, 3).map((memory) => ({
          id: memory.id,
          title: memory.title,
          text: compactText(memory.text, 120),
        })),
      },
    ],
    [courseFacts, courseTemplates, notebookPublicMemories, privateMemories],
  );
  const fixedSearchSuggestions = useMemo(() => {
    const firstNotebook = notebookIndex[0]?.notebook.name;
    const firstPublicTitle = coursePublicMemories[0]?.title;
    const weakTitle = privateMemories.find((memory) => memory.kindLabel === '弱点')?.title;
    const suggestions = [
      'Riemann sum 是什么',
      'FTC I 和 FTC II 的区别',
      'u-substitution 的核心想法',
      '幂级数收敛半径怎么判断',
      '分部积分选 u 的原文在哪里',
      '分部积分选 u 学生掌握得怎么样',
      '积分换元的薄弱点在哪里',
      '这周学生的学习情况怎么样',
      '整学期学生问过什么问题',
      '最近学生主要卡在哪些知识点',
      '这门课有哪些解题模板',
      '证明题应该套哪个模板',
      '计算题应该按什么步骤写',
      '本月错题集中在哪些标签',
      '做错的题',
      '做错的积分题目',
      '没做的黎曼积分题目',
      '找一道关于极限定义的题目',
      course?.name ? `${course.name} 里最重要的课程要求是什么` : '',
      firstPublicTitle ? `${firstPublicTitle} 这个规则会影响哪些回答` : '',
      firstNotebook ? `${firstNotebook} 里的核心概念` : '',
      weakTitle ? `${weakTitle} 相关的错题和复习建议` : '',
    ];
    return Array.from(new Set(suggestions.filter(Boolean)));
  }, [course, coursePublicMemories, notebookIndex, privateMemories]);
  const problemSearchSuggestions = useMemo(
    () => shuffledProblemSuggestionTitles(courseProblemSummaries, suggestionBatchSeed),
    [courseProblemSummaries, suggestionBatchSeed],
  );

  if (course === undefined) {
    return (
      <main className="min-h-full bg-[#f3f6fb] text-slate-950 dark:bg-[#0e1117] dark:text-white">
        <div className="mx-auto flex w-full max-w-[92rem] flex-col gap-4 px-3 py-4 md:px-5 lg:px-6">
          <MemoryPageHeader
            title={pageTitle}
            subtitle="正在读取课程公共记忆、笔记本索引和私有学习状态。"
            eyebrow={pageEyebrow}
            backHref="/my-courses"
            backLabel="返回我的课程"
            icon={Brain}
          />
          <div className="flex min-h-[20rem] items-center justify-center">
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-5 py-4 text-sm font-medium text-slate-500 shadow-sm dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300">
              <Loader2 className="size-4 animate-spin text-[#007AFF]" />
              正在读取课程记忆…
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!course) {
    return (
      <main className="min-h-full bg-[#f3f6fb] text-slate-950 dark:bg-[#0e1117] dark:text-white">
        <div className="mx-auto flex w-full max-w-[86rem] flex-col gap-4 px-3 py-4 md:px-5 lg:px-6">
          <MemoryPageHeader
            title={pageTitle}
            subtitle="该课程可能已删除，或当前环境暂时无法加载它。"
            eyebrow={pageEyebrow}
            backHref="/my-courses"
            backLabel="返回我的课程"
            icon={Brain}
          />
          <div className="flex min-h-[20rem] items-center justify-center">
            <div className="max-w-md rounded-3xl border border-slate-200/80 bg-white/86 p-7 text-center shadow-[0_24px_80px_rgba(15,23,42,0.08)] dark:border-white/10 dark:bg-white/[0.06]">
              <BookOpen className="mx-auto size-10 text-slate-400" strokeWidth={1.5} />
              <h2 className="mt-4 text-lg font-semibold text-slate-950 dark:text-white">
                未找到课程
              </h2>
              <Link
                href="/my-courses"
                className="mt-5 inline-flex h-9 items-center justify-center rounded-xl bg-[#007AFF] px-4 text-sm font-semibold text-white"
              >
                返回我的课程
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const weakPointCount = privateMemories.filter((memory) => memory.kindLabel === '弱点').length;
  const latestMemoryAt = Math.max(
    course.updatedAt || 0,
    ...coursePublicMemories.map((memory) => memory.updatedAt || 0),
    ...notebookPublicMemories.map((memory) => memory.updatedAt || 0),
    ...privateMemories.map((memory) => memory.updatedAt || 0),
  );
  const metrics = [
    { label: '结构事实', value: courseFacts.length, hint: 'current' },
    { label: '解题模板', value: courseTemplates.length, hint: 'templates' },
    { label: '课程公共', value: coursePublicMemories.length, hint: 'course' },
    { label: '笔记本索引', value: notebookIndex.length, hint: 'notebooks' },
    { label: '知识来源', value: knowledgeSources.length, hint: 'sources' },
    { label: '我的弱点', value: weakPointCount, hint: 'private' },
    { label: '最近更新', value: formatTime(latestMemoryAt) || '暂无', hint: 'memory' },
  ];

  return (
    <main className="min-h-full bg-[#f3f6fb] text-slate-950 dark:bg-[#0e1117] dark:text-white">
      <div className="mx-auto flex w-full max-w-[92rem] flex-col gap-4 px-3 py-4 md:px-5 lg:px-6">
        <MemoryPageHeader
          title={pageTitle}
          subtitle={[course.name, course.courseCode].filter(Boolean).join(' · ')}
          eyebrow={pageEyebrow}
          backHref={`/course/${encodeURIComponent(course.id)}`}
          backLabel="返回课程"
          icon={Brain}
          actions={
            <>
              <Link
                href={
                  pageTitle === '模版库'
                    ? `/course/${encodeURIComponent(course.id)}/memory`
                    : `/course/${encodeURIComponent(course.id)}/memory/templates`
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/85 bg-white/82 px-3 text-xs font-semibold text-slate-600 shadow-sm transition-colors hover:border-blue-200 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]"
              >
                <Workflow className="size-3.5" strokeWidth={1.8} />
                {pageTitle === '模版库' ? '课程记忆' : '模版库'}
              </Link>
              <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/85 bg-white/82 px-3 text-xs font-semibold text-slate-600 shadow-sm dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200">
                <Database className="size-3.5" strokeWidth={1.8} />
                {dbAvailable ? '数据库已连接' : '本地默认记忆'}
              </span>
            </>
          }
        />

        <section className="rounded-[24px] border border-white/80 bg-white/90 p-4 shadow-[0_24px_80px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.03] dark:border-white/10 dark:bg-white/[0.065] md:p-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(34rem,0.9fr)]">
            <div className="flex min-w-0 gap-4">
              <div className="flex size-20 shrink-0 items-center justify-center rounded-3xl border border-blue-200/80 bg-blue-50 text-blue-600 shadow-sm dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-200">
                <Brain className="size-8" strokeWidth={1.6} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span>当前课程</span>
                  {course.courseCode ? <span>{course.courseCode}</span> : null}
                  <span>{purposeLabel(course.purpose)}</span>
                </div>
                <h1 className="mt-2 line-clamp-2 text-2xl font-semibold leading-tight tracking-normal text-slate-950 dark:text-white md:text-3xl">
                  {pageTitle === '模版库' ? `${course.name} 模版库` : `${course.name} 记忆控制台`}
                </h1>
                {course.description ? (
                  <p className="mt-2 line-clamp-2 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">
                    {course.description}
                  </p>
                ) : null}
              </div>
            </div>
            <MetricStrip metrics={metrics} />
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <TabButton
            active={activeTab === 'overview'}
            icon={Layers3}
            onClick={() => setActiveTab('overview')}
          >
            总览
          </TabButton>
          <TabButton
            active={activeTab === 'public'}
            icon={Share2}
            onClick={() => setActiveTab('public')}
          >
            公共记忆
          </TabButton>
          <TabButton
            active={activeTab === 'templates'}
            icon={Workflow}
            onClick={() => setActiveTab('templates')}
          >
            模版库
          </TabButton>
          <TabButton
            active={activeTab === 'private'}
            icon={Lock}
            onClick={() => setActiveTab('private')}
          >
            我的学习状态
          </TabButton>
          <TabButton
            active={activeTab === 'search'}
            icon={Search}
            onClick={() => setActiveTab('search')}
          >
            搜索
          </TabButton>
        </div>

        {activeTab === 'overview' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.24fr)_minmax(24rem,0.76fr)]">
            <div className="grid content-start gap-4">
              <CourseFactsPanel facts={courseFacts} />
              <RecallPreviewPanel sections={recallPreviewSections} />
              <TemplateRegistryPanel templates={courseTemplates} />
              <Panel icon={Share2} subtitle="课程层公共知识与老师约束。" title="课程公共记忆">
                <PublicMemoryList memories={coursePublicMemories} />
              </Panel>
            </div>
            <div className="grid content-start gap-4">
              <NotebookIndexPanel items={notebookIndex} />
              <KnowledgeSourcesPanel sources={knowledgeSources} />
              <PrivateMemoryPanel memories={privateMemories} />
            </div>
          </div>
        ) : null}

        {activeTab === 'templates' ? <TemplateRegistryPanel templates={courseTemplates} /> : null}

        {activeTab === 'public' ? (
          <div className="grid gap-4">
            <Panel icon={FileText} subtitle="课程层公共记忆与笔记本入口。" title="课程公共描述">
              <div className="space-y-4">
                <MarkdownDocument markdown={publicMarkdown} />
                <NotebookMemoryAgentDirectory memories={notebookPublicMemories} />
              </div>
            </Panel>
            <Panel icon={Share2} subtitle="课程级稳定公共记忆。" title="课程公共记忆">
              <PublicMemoryList memories={coursePublicMemories} />
            </Panel>
            <KnowledgeSourcesPanel sources={knowledgeSources} />
          </div>
        ) : null}

        {activeTab === 'private' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <PrivateMemoryPanel memories={privateMemories} />
            <div className="grid content-start gap-4">
              <Panel icon={Target} subtitle="按课程聚合的复习压力点。" title="待复习弱点">
                {privateMemories.some((memory) => memory.kindLabel === '弱点') ? (
                  <div className="grid gap-2.5">
                    {privateMemories
                      .filter((memory) => memory.kindLabel === '弱点')
                      .slice(0, 12)
                      .map((memory) => (
                        <article
                          key={memory.id}
                          className="rounded-2xl border border-amber-100 bg-amber-50/70 p-3 dark:border-amber-300/14 dark:bg-amber-400/8"
                        >
                          <p className="text-sm font-semibold text-slate-950 dark:text-white">
                            {memory.title}
                          </p>
                          <p className="mt-1 line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
                            {memory.text}
                          </p>
                          {memory.notebookName ? (
                            <p className="mt-2 text-[10px] font-bold text-amber-700 dark:text-amber-100">
                              {memory.notebookName}
                            </p>
                          ) : null}
                        </article>
                      ))}
                  </div>
                ) : (
                  <EmptyState>暂无待复习弱点。</EmptyState>
                )}
              </Panel>
              <RecallPreviewPanel sections={recallPreviewSections} />
            </div>
          </div>
        ) : null}

        {activeTab === 'search' ? (
          <CourseMemorySearchPanel
            fixedSuggestions={fixedSearchSuggestions}
            problemSuggestions={problemSearchSuggestions}
            query={searchQuery}
            searchRun={searchRun}
            onQueryChange={setSearchQuery}
            onSearch={runMemorySearch}
          />
        ) : null}
      </div>
    </main>
  );
}
