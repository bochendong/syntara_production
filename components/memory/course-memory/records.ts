import type { StudyMemoryApiRecord } from '@/lib/utils/study-memory-api';
import type {
  NotebookMemorySourceReference,
  NotebookMemoryItem,
  WeakPointMemory,
} from '@/lib/learning/study-memory';
import type { StageListItem } from '@/lib/utils/stage-storage';
import type { CourseRecord } from '@/lib/utils/database';
import type {
  PublicMemoryView,
  PrivateMemoryView,
  CourseFactView,
  SourceReferenceView,
} from './types';
import { formatTime } from './format';

function sourceReferencesFromApi(record: StudyMemoryApiRecord): NotebookMemorySourceReference[] {
  if (!Array.isArray(record.sourceReferences)) return [];
  const references: NotebookMemorySourceReference[] = [];

  for (const source of record.sourceReferences) {
    if (!source || typeof source !== 'object') continue;
    const raw = source as Record<string, unknown>;
    const order = Number(raw.order);
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!Number.isFinite(order) || !title) continue;
    references.push({
      notebookId: typeof raw.notebookId === 'string' ? raw.notebookId : undefined,
      notebookName: typeof raw.notebookName === 'string' ? raw.notebookName : undefined,
      order,
      title,
      why: typeof raw.why === 'string' ? raw.why : undefined,
    });
  }

  return references;
}

function apiMemorySourceLabel(record: StudyMemoryApiRecord): string {
  if (record.source === 'notebook_generation') return '数据库生成记忆';
  if (record.source === 'manual_queue_rewrite') return '数据库课程重写';
  if (record.source === 'manual') return '数据库手动记忆';
  return '数据库记忆';
}

function memoryKindLabel(memory: NotebookMemoryItem): string {
  if (memory.kind === 'mistake') return '错题';
  if (memory.kind === 'preference') return '偏好';
  if (memory.kind === 'reflection') return '反思';
  if (memory.kind === 'manual') return '手动';
  return '知识缺口';
}

function apiMemoryKindLabel(record: StudyMemoryApiRecord): string {
  if (record.kind === 'mistake') return '错题';
  if (record.kind === 'preference') return '偏好';
  if (record.kind === 'reflection') return '反思';
  if (record.kind === 'manual') return '手动';
  return record.kind || '记忆';
}

function localPrivateSourceLabel(memory: NotebookMemoryItem): string {
  if (memory.source === 'notebook_generation') return '生成记忆';
  if (memory.source === 'manual') return '手动记忆';
  if (memory.source === 'quiz') return '题库记忆';
  return '聊天记忆';
}

export function apiPublicMemory(record: StudyMemoryApiRecord): PublicMemoryView {
  return {
    id: `db:${record.id}`,
    title: record.title,
    text: record.text,
    sourceLabel: apiMemorySourceLabel(record),
    sourceReferences: sourceReferencesFromApi(record),
    updatedAt: Date.parse(record.updatedAt),
  };
}

export function defaultPublicMemory(memory: NotebookMemoryItem): PublicMemoryView {
  return {
    id: `default:${memory.id}`,
    title: memory.title,
    text: memory.text,
    sourceLabel: '默认课程记忆',
    sourceReferences: memory.sourceReferences || [],
    updatedAt: memory.updatedAt,
  };
}

export function notebookPublicMemory(
  notebook: StageListItem,
  memory: NotebookMemoryItem,
): PublicMemoryView {
  return {
    id: `notebook:${notebook.id}:${memory.id}`,
    title: memory.title,
    text: memory.text,
    sourceLabel: '笔记本公共记忆',
    sourceReferences: (memory.sourceReferences || []).map((source) => ({
      ...source,
      notebookId: source.notebookId || notebook.id,
      notebookName: source.notebookName || notebook.name,
    })),
    notebookId: notebook.id,
    notebookName: notebook.name,
    updatedAt: memory.updatedAt,
  };
}

export function notebookApiPublicMemory(
  notebook: StageListItem,
  record: StudyMemoryApiRecord,
): PublicMemoryView {
  return {
    id: `db-notebook:${notebook.id}:${record.id}`,
    title: record.title,
    text: record.text,
    sourceLabel: apiMemorySourceLabel(record),
    sourceReferences: sourceReferencesFromApi(record).map((source) => ({
      ...source,
      notebookId: source.notebookId || notebook.id,
      notebookName: source.notebookName || notebook.name,
    })),
    notebookId: notebook.id,
    notebookName: notebook.name,
    updatedAt: Date.parse(record.updatedAt),
  };
}

export function apiPrivateMemory(record: StudyMemoryApiRecord): PrivateMemoryView {
  return {
    id: `db:${record.id}`,
    title: record.title,
    text: record.text,
    sourceLabel: '数据库课程私有记忆',
    kindLabel: apiMemoryKindLabel(record),
    sourceReferences: sourceReferencesFromApi(record),
    updatedAt: Date.parse(record.updatedAt),
  };
}

export function notebookApiPrivateMemory(
  notebook: StageListItem,
  record: StudyMemoryApiRecord,
): PrivateMemoryView {
  return {
    id: `db-notebook-private:${notebook.id}:${record.id}`,
    title: record.title,
    text: record.text,
    sourceLabel: '数据库笔记本私有记忆',
    kindLabel: apiMemoryKindLabel(record),
    sourceReferences: sourceReferencesFromApi(record),
    notebookId: notebook.id,
    notebookName: notebook.name,
    updatedAt: Date.parse(record.updatedAt),
  };
}

export function notebookPrivateMemory(
  notebook: StageListItem,
  memory: NotebookMemoryItem,
): PrivateMemoryView {
  return {
    id: `private:${notebook.id}:${memory.id}`,
    title: memory.title,
    text: memory.text,
    sourceLabel: localPrivateSourceLabel(memory),
    kindLabel: memoryKindLabel(memory),
    sourceReferences: memory.sourceReferences || [],
    notebookId: notebook.id,
    notebookName: notebook.name,
    updatedAt: memory.updatedAt,
  };
}

export function weakPointMemory(
  notebook: StageListItem,
  point: WeakPointMemory,
): PrivateMemoryView {
  return {
    id: `weak:${notebook.id}:${point.id}`,
    title: point.title,
    text: point.reason,
    sourceLabel: '待复习弱点',
    kindLabel: '弱点',
    sourceReferences: [],
    notebookId: notebook.id,
    notebookName: notebook.name,
    updatedAt: point.reviewedAt || point.createdAt,
  };
}

export function purposeLabel(purpose: CourseRecord['purpose']): string {
  if (purpose === 'research') return '科研';
  if (purpose === 'university') return '大学课程';
  return '日常使用';
}

function languageLabel(language: CourseRecord['language']): string {
  return language === 'zh-CN' ? '中文' : 'English';
}

export function buildCourseFacts(args: {
  course: CourseRecord;
  notebooks: StageListItem[];
  dbAvailable: boolean;
  publicMemoryCount: number;
  privateMemoryCount: number;
}): CourseFactView[] {
  return [
    {
      id: 'course:name',
      label: '课程名称',
      value: args.course.name,
      scope: 'course',
    },
    {
      id: 'course:language',
      label: '默认语言',
      value: languageLabel(args.course.language),
      scope: 'course',
    },
    {
      id: 'course:purpose',
      label: '使用场景',
      value: purposeLabel(args.course.purpose),
      scope: 'course',
    },
    {
      id: 'course:notebooks',
      label: '笔记本数量',
      value: String(args.notebooks.length),
      scope: 'course',
    },
    {
      id: 'course:problem-bank',
      label: '题库规模',
      value: String(args.course.problemCount || 0),
      scope: 'knowledge',
    },
    {
      id: 'course:memory-store',
      label: '记忆来源',
      value: args.dbAvailable ? '数据库 + 本地' : '本地默认',
      scope: 'storage',
    },
    {
      id: 'course:public-memory',
      label: '公共记忆',
      value: String(args.publicMemoryCount),
      scope: 'public',
    },
    {
      id: 'course:private-memory',
      label: '私有信号',
      value: String(args.privateMemoryCount),
      scope: 'private',
    },
  ].filter((fact) => fact.value.trim().length > 0);
}

export function buildCoursePublicMarkdown(args: {
  courseName: string;
  courseMemories: PublicMemoryView[];
  notebookMemories: PublicMemoryView[];
}): string {
  const lines = [`# ${args.courseName} 课程记忆`, '', '> 这是课程层面的公共知识地图。', ''];

  if (args.courseMemories.length > 0) {
    lines.push('## 课程公共记忆', '');
    for (const memory of args.courseMemories) {
      const meta = [memory.sourceLabel, formatTime(memory.updatedAt)].filter(Boolean);
      lines.push(`### ${memory.title}`, '');
      if (meta.length > 0) lines.push(`> ${meta.join(' · ')}`, '');
      lines.push(memory.text.trim(), '');
    }
  }

  if (args.courseMemories.length === 0 && args.notebookMemories.length > 0) {
    lines.push('## 暂无课程级公共记忆', '', '- 下方会以卡片形式显示各笔记本贡献的公共记忆入口。');
  }

  if (args.courseMemories.length === 0 && args.notebookMemories.length === 0) {
    lines.push('## 暂无公共记忆', '', '- 课程或笔记本写入公共记忆后，会在这里汇总。');
  }

  return lines.join('\n').trim();
}

export function collectKnowledgeSources(args: {
  course: CourseRecord;
  notebooks: StageListItem[];
  memories: PublicMemoryView[];
}): SourceReferenceView[] {
  const sourceMap = new Map<string, SourceReferenceView>();

  const addSource = (source: Omit<SourceReferenceView, 'count'>, increment = 1) => {
    const existing = sourceMap.get(source.id);
    sourceMap.set(source.id, {
      ...source,
      count: (existing?.count || 0) + increment,
      why: existing?.why || source.why,
    });
  };

  for (const memory of args.memories) {
    for (const source of memory.sourceReferences) {
      const notebookName = source.notebookName || memory.notebookName || '笔记本';
      const sourceTitle = source.order ? `第 ${source.order} 页 · ${source.title}` : source.title;
      addSource({
        id: `${source.notebookId || memory.notebookId || 'course'}:${source.order}:${source.title}`,
        title: sourceTitle,
        subtitle: notebookName,
        why: source.why,
      });
    }
  }

  const totalScenes = args.notebooks.reduce((sum, notebook) => sum + (notebook.sceneCount || 0), 0);
  if (totalScenes > 0) {
    addSource(
      {
        id: 'derived:notebook-scenes',
        title: '笔记本页面',
        subtitle: `${args.notebooks.length} 本笔记本 · ${totalScenes} 页`,
      },
      totalScenes,
    );
  }

  if ((args.course.problemCount || 0) > 0) {
    addSource(
      {
        id: 'derived:problem-bank',
        title: '课程题库',
        subtitle: `${args.course.publishedProblemCount || 0} 已发布 / ${args.course.problemCount || 0} 总题`,
      },
      args.course.problemCount || 1,
    );
  }

  return Array.from(sourceMap.values()).sort((a, b) => b.count - a.count);
}
