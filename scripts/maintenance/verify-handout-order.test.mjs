import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
import { compareHandouts, handoutBadge } from '../../lib/handout-order.ts';
import { projectDirectory, matchingDocuments } from '../../apps/native/src/lib/course-files.ts';

const jiti = createJiti(import.meta.url);
const { directoryEntries } = jiti('../../apps/native/src/ai/workspace-directory.ts');

function file(name, savedAt = 0) {
  return { id: 'handout:' + name, name, folder: '讲义', savedAt, kind: 'doc' };
}

test('the opening class precedes numbered lectures, including after editing a later class', () => {
  const titles = [
    'MAT102 公开课_课程导览与逻辑基础.docx',
    'MAT102 01_逻辑与集合.docx',
    'MAT102 2_全称命题与存在命题.docx',
    'MAT102 05_函数.docx',
    'MAT102 07_数论基础.docx',
    'MAT102 10_群论.docx',
    'MAT102 补充_关系的性质.docx',
    'MAT102 补充_集合的基数.docx',
    'MAT102 附录.docx',
  ];
  const sorted = titles.map(file).reverse().sort(compareHandouts);
  assert.deepEqual(
    sorted.map((item) => item.name),
    titles,
  );
  assert.deepEqual(titles.map(handoutBadge), [
    '公开课',
    '01',
    '02',
    '05',
    '07',
    '10',
    '补充',
    '补充',
    '附录',
  ]);
});

test('campus lectures retain their numbering ahead of the independent general series', () => {
  for (const campus of ['UTM', 'UTSG']) {
    const names = [
      'MAT135 通用 01_极限',
      'MAT135 ' + campus + ' 10_求导',
      'MAT135 ' + campus + ' 01_函数',
    ];
    assert.deepEqual(
      names
        .map(file)
        .sort(compareHandouts)
        .map((row) => row.name),
      names.reverse(),
    );
  }
  assert.equal(handoutBadge('CSC108 00_公开课.docx', 0), '00');
  assert.equal(handoutBadge('PHL245 11_逻辑.docx', 6), '11');
  assert.equal(handoutBadge('复习 2026', 2), '03');
});

test('student reviews stay between lectures and two sessions numbered 12 remain distinct', () => {
  const names = [
    'PHL245 02_符号化与真值表.docx',
    'PHL245 03_期中一复习.docx',
    'PHL245 04_命题逻辑推导.docx',
    'PHL245 06_TT2 复习.docx',
    'PHL245 09_TT3 复习.docx',
    'PHL245 11_多元谓词推导与同一性.docx',
    'PHL245 12a_TT4 复习.docx',
    'PHL245 12b_期末复习.docx',
    'PHL245 13_练习.docx',
  ];
  assert.deepEqual(
    names
      .map(file)
      .reverse()
      .sort(compareHandouts)
      .map((f) => f.name),
    names,
  );
  assert.deepEqual(names.map(handoutBadge), [
    '02',
    '03',
    '04',
    '06',
    '09',
    '11',
    '12a',
    '12b',
    '13',
  ]);
  assert.equal(handoutBadge('Week ２Ｂ exercises.pdf', 0), '02b');
  assert.equal(handoutBadge('2026 Fall', 1), '02');
  assert.equal(handoutBadge('10min introduction', 1), '02');
});

test('all formats use the visible lecture number, with a deterministic order for ties', () => {
  const files = [
    'Week 10.pdf',
    'Lecture ３.docx',
    '[EN] CSC108 01_Syntax',
    '第2讲.pptx',
    '附录.md',
  ].map(file);
  const duplicate = { ...files[2], id: 'a' };
  const input = [files[0], files[4], files[2], files[3], duplicate, files[1]];
  const expected = [duplicate, files[2], files[3], files[1], files[0], files[4]];
  assert.deepEqual(input.toSorted(compareHandouts), expected);
  assert.deepEqual(input.reverse().sort(compareHandouts), expected);
});

test('visible files, notebook lectures and agent directory agree across the 40-item boundary', () => {
  const rows = Array.from({ length: 41 }, (_, i) => file('Lecture ' + (i + 1) + '.docx', i));
  const notebook = { id: 'original', name: 'Lecture 2', updatedAt: 42 };
  rows.splice(1, 1, notebook);
  const docs = rows.filter((row) => row !== notebook).reverse();
  const directory = projectDirectory(
    [
      { ...file('Lecture 0'), draft: true },
      { ...file('Lecture 1'), teacherHandout: true },
      ...docs,
    ],
    '学生讲义',
    false,
    false,
  );
  const visible = matchingDocuments(directory, 'lecture', false);
  assert.deepEqual(visible, docs);
  const ordered = [...visible, notebook].sort(compareHandouts);
  assert.deepEqual(ordered.slice(0, 40), rows.slice(0, 40));
  assert.deepEqual(ordered.slice(40), [rows[40]]);
  const entries = directoryEntries('讲义', [notebook], [], { documents: visible, folders: [] }, []);
  assert.deepEqual(
    entries.map(({ row }) => row),
    rows,
  );
});
