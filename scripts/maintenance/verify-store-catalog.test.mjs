import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const { selectStoreCourses, storeCampuses, storeCatalogSections, storeTerm, storeTitle } = jiti(
  '../../apps/native/src/lib/store-catalog.ts',
);

function course(id, fields = {}) {
  return {
    id,
    name: id,
    courseCode: id,
    organization: { name: 'Speedup' },
    university: null,
    tags: [],
    description: null,
    averageRating: 0,
    reviewCount: 0,
    learnerCount: 0,
    notebookCount: 0,
    problemCount: 0,
    updatedAt: '2026-01-01T00:00:00Z',
    ...fields,
  };
}

function results(courses, filters) {
  return selectStoreCourses(courses, {
    query: '',
    category: null,
    campus: '',
    sort: 'popular',
    ...filters,
  }).map((item) => item.id);
}

const summer = course('UTSG-CSC108Y', {
  description: '2026 Summer · UTSG · Speedup AI 课程',
  tags: ['Python'],
});
const fall = course('UTM-CSC108', {
  campus: 'utm',
  description: '2026 Fall · UTM · Speedup AI 课程',
});

test('campus choices respect published campuses and exclude grade labels and organizations', () => {
  const catalog = [
    summer,
    fall,
    course('MAT102', { university: 'UTM大一/UTM大二至大四' }),
    course('UBC-CPSC103', { campus: ' Okanagan ' }),
    course('入门教程', { courseCode: null, organization: { name: 'SCHOOL' } }),
    course('PHL245', { campus: '大一', university: 'St. George' }),
  ];
  assert.deepEqual(storeCampuses(catalog), ['Okanagan', 'UTM', 'UTSG']);
  assert.deepEqual(results(catalog, { campus: 'UTM' }), [fall.id, 'MAT102']);
  assert.deepEqual(results(catalog, { campus: 'Okanagan' }), ['UBC-CPSC103']);
});

test('term metadata is localized without guessing from prose or the course update date', () => {
  assert.equal(storeTerm(summer), '2026 夏季');
  assert.equal(storeTerm(fall), '2026 秋季');
  assert.equal(storeTerm(course('A', { tags: ['2025 Winter'] })), '2025 冬季');
  assert.equal(storeTerm(course('B', { description: '2026年春季 · UTM' })), '2026 春季');
  assert.equal(storeTerm(course('C', { description: '含 2026 Summer 样卷' })), '');
  assert.equal(storeTerm(course('D')), '');
});

test('visible code variants, tags, campus and category can be searched together', () => {
  const catalog = [summer, fall, course('UTM-MAT102')];
  for (const query of ['CSC 108', 'csc108', 'ＣＳＣ－１０８']) {
    assert.deepEqual(results(catalog, { query }), [summer.id, fall.id]);
  }
  assert.deepEqual(results(catalog, { query: 'utsg·csc108 夏季 python' }), [summer.id]);
  assert.deepEqual(results([course('MAT102', { campus: 'UTM' })], { query: 'UTM-MAT102' }), [
    'MAT102',
  ]);
  assert.deepEqual(results(catalog, { query: 'speedup', campus: 'UTM', category: 'computing' }), [
    fall.id,
  ]);
  assert.deepEqual(results(catalog, { query: 'CSC 108', category: 'mathematics' }), []);
  assert.deepEqual(results([], { query: 'CSC 108' }), []);
});

test('subject groups keep sorted campus variants and omit empty subjects after filtering', () => {
  const catalog = [
    course('入门教程', { courseCode: null }),
    course('UTM-MAT102', { problemCount: 20 }),
    course('UTM-CSC148', { courseCode: 'CSC148', campus: 'UTM', problemCount: 5 }),
    course('UTSG-CSC148', { courseCode: 'CSC148', campus: 'UTSG', problemCount: 10 }),
  ];
  function sections(filters = {}) {
    const options = { query: '', category: null, campus: '', sort: 'popular', ...filters };
    const listed = selectStoreCourses(catalog, options);
    return storeCatalogSections(listed, options).map(({ label, courses }) => [
      label,
      courses.map((item) => item.id),
    ]);
  }
  assert.deepEqual(sections(), [
    ['计算机与数据科学', ['UTSG-CSC148', 'UTM-CSC148']],
    ['数学与统计', ['UTM-MAT102']],
    ['其他课程', ['入门教程']],
  ]);
  assert.deepEqual(sections({ campus: 'UTSG' }), [['计算机与数据科学', ['UTSG-CSC148']]]);
  assert.deepEqual(sections({ campus: 'UTSC' }), [['探索课程', []]]);
  assert.deepEqual(sections({ query: 'CSC 148' }), [['搜索结果', ['UTSG-CSC148', 'UTM-CSC148']]]);
  assert.deepEqual(sections({ sort: 'problems' }), [
    ['探索课程', ['UTM-MAT102', 'UTSG-CSC148', 'UTM-CSC148', '入门教程']],
  ]);
  assert.deepEqual(sections({ category: 'computing', sort: 'problems' }), [
    ['计算机与数据科学', ['UTSG-CSC148', 'UTM-CSC148']],
  ]);
});

test('ranking retains the capped rating boost and alternative sorts leave source order intact', () => {
  const catalog = [
    course('A', { averageRating: 5, reviewCount: 200, notebookCount: 3 }),
    course('B', { learnerCount: 67, problemCount: 60 }),
    course('C', { problemCount: 1000, updatedAt: '2026-03-04T15:00:00Z' }),
  ];
  assert.deepEqual(results(catalog), ['B', 'A', 'C']);
  assert.deepEqual(results(catalog, { sort: 'recent' }), ['C', 'A', 'B']);
  assert.deepEqual(results(catalog, { sort: 'problems' }), ['C', 'B', 'A']);
  assert.deepEqual(results(catalog, { sort: 'learners' }), ['B', 'A', 'C']);
  assert.deepEqual(
    catalog.map((item) => item.id),
    ['A', 'B', 'C'],
  );
});

test('cards show a campus for unqualified codes and preserve existing identifiers', () => {
  assert.equal(storeTitle(course('MAT102', { campus: 'UTM' })), 'UTM-MAT 102');
  assert.equal(storeTitle(course('UTSG-MAT102', { campus: 'UTM' })), 'UTSG-MAT 102');
  assert.equal(storeTitle(course('课程说明', { courseCode: null })), '课程说明');
});
