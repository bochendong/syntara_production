import { storeCourseCode } from '../../../../lib/course-space/course-display-name';
import type { NativeStoreCourse } from '../data/platform-api-contracts';
import { groupStoreCoursesByCategory, storeCourseCategory } from './store-course-categories';

export type StoreSort = 'popular' | 'recent' | 'problems' | 'learners';

type StoreFilters = {
  query: string;
  category: string | null;
  campus: string;
  sort: StoreSort;
};

// Use the published campus first. Older imports carry the campus in their code
// or university. Never use an organization name as a campus fallback.
export function storeCampus(course: NativeStoreCourse): string {
  const explicit = course.campus?.trim();
  if (explicit) {
    const campus = explicit.match(/^(UTM|UTSG|UTSC|UBC)(?=$|大[一二三四]|年级)/i)?.[1];
    if (campus) return campus.toUpperCase();
    if (
      !/大[一二三四]|年级/.test(explicit) &&
      explicit.toLowerCase() !== course.organization?.name.toLowerCase()
    ) {
      return /^[a-z]{2,6}$/i.test(explicit) ? explicit.toUpperCase() : explicit;
    }
  }
  const prefix = storeCourseCode(course)?.match(/^([a-z]+)-[a-z]{2,}\s*\d/i)?.[1];
  if (!prefix) return '';
  return prefix.toLowerCase() === 'uoft' ? 'UofT' : prefix.toUpperCase();
}

export function storeTitle(course: NativeStoreCourse): string {
  const code = storeCourseCode(course);
  const campus = storeCampus(course);
  if (code && campus && /^[a-z]{2,6}$/i.test(campus) && /^[a-z]+\s*\d/i.test(code)) {
    return `${campus}-${code}`;
  }
  return code || course.name;
}

export function storeCampuses(courses: readonly NativeStoreCourse[]): string[] {
  return [...new Set(courses.map(storeCampus).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN'),
  );
}

const seasons: Record<string, string> = {
  spring: '春',
  summer: '夏',
  fall: '秋',
  autumn: '秋',
  winter: '冬',
};

// Speedup stores the term as the leading description segment and as a tag.
// Only accept a whole term label, never infer a term from the update date.
export function storeTerm(course: NativeStoreCourse): string {
  for (const label of [course.description?.split('·', 1)[0], ...course.tags]) {
    const match = label
      ?.trim()
      .match(/^(20\d{2})\s*年?\s*(spring|summer|fall|autumn|winter|[春夏秋冬])季?$/i);
    if (match) return `${match[1]} ${seasons[match[2].toLowerCase()] ?? match[2]}季`;
  }
  return '';
}

function popularity(course: NativeStoreCourse): number {
  return (
    course.averageRating * Math.min(course.reviewCount, 20) * 2 +
    course.learnerCount * 3 +
    course.notebookCount +
    course.problemCount * 0.05
  );
}

function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_·–—-]/g, '');
}

export function selectStoreCourses(
  courses: readonly NativeStoreCourse[],
  { query, category, campus, sort }: StoreFilters,
): NativeStoreCourse[] {
  const terms = query.split(/\s+/).map(normalize).filter(Boolean);
  return courses
    .filter((course) => {
      if (campus && storeCampus(course) !== campus) return false;
      const subject = storeCourseCategory(course);
      if (category && subject.id !== category) return false;
      if (!terms.length) return true;
      const haystack = [
        course.name,
        course.courseCode,
        storeTitle(course),
        storeCampus(course) + (storeCourseCode(course, { withPrefix: false }) ?? ''),
        course.organization?.name,
        course.university,
        course.campus,
        subject.label,
        storeTerm(course),
        ...course.tags,
      ]
        .map((value) => normalize(value ?? ''))
        .join(' ');
      return terms.every((term) => haystack.includes(term));
    })
    .sort((a, b) => {
      if (sort === 'recent') return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      if (sort === 'problems') return b.problemCount - a.problemCount;
      if (sort === 'learners') return b.learnerCount - a.learnerCount;
      return popularity(b) - popularity(a);
    });
}

/** 默认浏览按学科排列。搜索和跨学科排序保留筛选后的整体顺序。 */
export function storeCatalogSections(
  listed: NativeStoreCourse[],
  { query, sort, category }: Pick<StoreFilters, 'query' | 'sort' | 'category'>,
) {
  if (listed.length && !query.trim() && (sort === 'popular' || category)) {
    return groupStoreCoursesByCategory(listed);
  }
  return [{ id: 'results', label: query.trim() ? '搜索结果' : '探索课程', courses: listed }];
}
