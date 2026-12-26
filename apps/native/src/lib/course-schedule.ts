import type { ParsedSyllabusDocument } from '../data/ai-client';
import type { LocalCourseEvent, LocalCourseEventKind } from '../domain/learning-experiences';

const LEARNING_EVENT_LABELS: Record<LocalCourseEventKind, string> = {
  assignment: '作业',
  exam: '考试',
  progress: '进度',
  tutorial: 'Tutorial',
  holiday: '假期',
  other: '事项',
};

const RESEARCH_EVENT_LABELS: Record<LocalCourseEventKind, string> = {
  assignment: 'DDL',
  exam: '会议',
  progress: '进展',
  tutorial: '论文阅读',
  holiday: '暂停',
  other: '事项',
};

export function scheduleLabels(research: boolean): Readonly<Record<LocalCourseEventKind, string>> {
  return research ? RESEARCH_EVENT_LABELS : LEARNING_EVENT_LABELS;
}

export function isLocalCourseEventKind(value: unknown): value is LocalCourseEventKind {
  return typeof value === 'string' && Object.hasOwn(LEARNING_EVENT_LABELS, value);
}

export function inferScheduleKind(text: string): LocalCourseEventKind {
  if (/midterm|final|exam|test|quiz|考试|期中|期末|测验/i.test(text)) return 'exam';
  if (/tutorial|two-stage|workshop|activity|discussion|辅导|习题课/i.test(text)) return 'tutorial';
  if (/holiday|break|closed|no class|no lecture|假期|放假|停课/i.test(text)) return 'holiday';
  if (
    /assignment|homework|project|paper|essay|report|lab|problem set|pset|due|deadline|作业|项目|论文|报告|截止/i.test(
      text,
    )
  ) {
    return 'assignment';
  }
  if (
    /week|lecture|reading|chapter|module|unit|topic|第.+周|周进度|进度|阅读|章节|单元|主题/i.test(
      text,
    )
  ) {
    return 'progress';
  }
  return 'other';
}

function normalizeStoredScheduleItem(
  item: Record<string, unknown>,
  courseId: string,
): LocalCourseEvent | null {
  if (
    typeof item.id !== 'string' ||
    typeof item.title !== 'string' ||
    typeof item.date !== 'string'
  ) {
    return null;
  }
  const note = typeof item.note === 'string' ? item.note : '';
  const kind = isLocalCourseEventKind(item.kind)
    ? item.kind
    : inferScheduleKind(`${item.title}\n${note}`);
  const createdAt = typeof item.createdAt === 'number' ? item.createdAt : Date.now();
  return {
    id: item.id,
    courseId,
    title: item.title,
    date: item.date,
    note,
    kind,
    source: item.source === 'syllabus' ? 'syllabus' : 'manual',
    status: 'active',
    createdAt,
    updatedAt: createdAt,
  };
}

export function scheduleStorageKey(courseId: string): string {
  return `syntara.native.course.${courseId}.schedule`;
}

export function parseStoredSchedule(raw: string, courseId: string): LocalCourseEvent[] {
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const normalized = normalizeStoredScheduleItem(item as Record<string, unknown>, courseId);
        return normalized ? [normalized] : [];
      })
      .sort((left, right) => left.date.localeCompare(right.date));
  } catch {
    return [];
  }
}

export function mergeCourseEvents(
  current: LocalCourseEvent[],
  incoming: LocalCourseEvent[],
): LocalCourseEvent[] {
  const byId = new Map(current.map((event) => [event.id, event]));
  for (const event of incoming) {
    if (event.status === 'active') byId.set(event.id, event);
    else byId.delete(event.id);
  }
  return [...byId.values()].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      left.createdAt - right.createdAt ||
      left.id.localeCompare(right.id),
  );
}

function normalizeScheduleDate(year: number, month: number, day: number): string | null {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function scheduleTitleFromLine(line: string, matchedDate: string): string {
  const title = line
    .replace(matchedDate, ' ')
    .replace(/^[\s:：,，;；\-–—|]+|[\s:：,，;；\-–—|]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return title.slice(0, 80) || 'Syllabus 安排';
}

export function extractSyllabusSchedule(text: string, courseId: string): LocalCourseEvent[] {
  const currentYear = new Date().getFullYear();
  const items: LocalCourseEvent[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/).slice(0, 2500)) {
    const line = rawLine.trim();
    if (!line) continue;
    const fullDate = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
    const shortDate = fullDate ? null : line.match(/\b(\d{1,2})[-/.](\d{1,2})\b/);
    const matchedDate = fullDate?.[0] || shortDate?.[0];
    if (!matchedDate) continue;
    const date = fullDate
      ? normalizeScheduleDate(Number(fullDate[1]), Number(fullDate[2]), Number(fullDate[3]))
      : normalizeScheduleDate(currentYear, Number(shortDate![1]), Number(shortDate![2]));
    if (!date) continue;
    const title = scheduleTitleFromLine(line, matchedDate);
    const dedupeKey = `${date}:${title.toLocaleLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const createdAt = Date.now();
    items.push({
      id: crypto.randomUUID(),
      courseId,
      title,
      date,
      note: `从 syllabus 中识别：${line.slice(0, 180)}`,
      kind: inferScheduleKind(`${title}\n${line}`),
      source: 'syllabus',
      status: 'active',
      createdAt,
      updatedAt: createdAt,
    });
  }
  return items.slice(0, 80);
}

export function parsedSyllabusSchedule(
  parsed: ParsedSyllabusDocument,
  courseId: string,
): LocalCourseEvent[] {
  const createdAt = Date.now();
  return parsed.events.map((event) => ({
    id: crypto.randomUUID(),
    courseId,
    title: event.title,
    date: event.date,
    note: [
      event.rawText ? `原文：${event.rawText}` : '',
      event.sourceColumn ? `来源：${event.sourceColumn}` : '',
      typeof event.confidence === 'number'
        ? `识别置信度：${Math.round(event.confidence * 100)}%`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
    kind: event.kind,
    source: 'syllabus',
    status: 'active',
    createdAt,
    updatedAt: createdAt,
  }));
}

export function parsedSyllabusMarkdown(fileName: string, parsed: ParsedSyllabusDocument): string {
  if (parsed.sourceMarkdown.trim()) return parsed.sourceMarkdown.trim();
  const rows = parsed.events
    .map((event) => `| ${event.date} | ${event.kind} | ${event.title.replaceAll('|', '\\|')} |`)
    .join('\n');
  return [
    `# ${parsed.courseTitle || fileName}`,
    '',
    '## 日历事项',
    '',
    '| 日期 | 类型 | 安排 |',
    '| --- | --- | --- |',
    rows || '| — | — | 未识别到明确日期 |',
  ].join('\n');
}

export function newSyllabusEvents(stored: LocalCourseEvent[], incoming: LocalCourseEvent[]) {
  const key = (item: LocalCourseEvent) => item.date + ':' + item.title.toLocaleLowerCase();
  const seen = new Set(stored.map(key));
  return incoming.filter((item) => {
    const id = key(item);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
