import assert from 'node:assert/strict';
import test from 'node:test';
import {
  courseSettingsRole,
  readCoursePreferences,
  saveCoursePreferences,
} from '../../apps/native/src/lib/course-preferences.ts';

test('teaching controls require both a teaching role and access to the current course', () => {
  const owner = { accessRole: 'owner' };
  const enrolled = { accessRole: 'enrolled' };
  for (const role of ['ADMIN', 'TEACHER']) {
    assert.equal(courseSettingsRole(role, owner), 'teacher');
    assert.equal(courseSettingsRole(role, enrolled), 'student');
    assert.equal(courseSettingsRole(role), 'student');
  }
  for (const role of ['USER', 'STUDENT', null]) {
    assert.equal(courseSettingsRole(role, owner), 'student');
    assert.equal(courseSettingsRole(role, enrolled), 'student');
  }
});

test('an assistant gets teaching settings only for assigned courses', () => {
  const course = { accessRole: 'enrolled', assistant: true };
  assert.equal(courseSettingsRole('TEACHING_ASSISTANT', course), 'assistant');
  assert.equal(
    courseSettingsRole('TEACHING_ASSISTANT', { ...course, assistant: false }),
    'student',
  );
  assert.equal(courseSettingsRole('STUDENT', course), 'student');
});

test('language and chat strength stay separate per account and course', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const settings = { language: 'zh-CN', strength: 'low' };
  saveCoursePreferences('student', 'a', settings);
  assert.deepEqual(readCoursePreferences('student', 'a'), settings);
  assert.equal(readCoursePreferences('student', 'b').language, undefined);
  assert.equal(readCoursePreferences('other', 'a').strength, undefined);
  const key = [...data.keys()][0];
  data.set(key, '{');
  assert.deepEqual(readCoursePreferences('student', 'a'), {});
  data.set(key, JSON.stringify({ language: 'bad', strength: 'bad' }));
  assert.equal(readCoursePreferences('student', 'a').language, undefined);
  assert.equal(readCoursePreferences('student', 'a').strength, undefined);
});
