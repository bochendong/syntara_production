import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createJiti } from 'jiti';
import { NextRequest } from 'next/server.js';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = path.resolve(import.meta.dirname, '../..');
const jiti = createJiti(import.meta.url, { alias: { '@': root }, jsx: { runtime: 'automatic' } });
const { middleware } = jiti('../../middleware.ts');

test('staging exposes its store and protected admin handlers while keeping unrelated routes closed', () => {
  const before = process.env.SYNTARA_APP_ENV;
  process.env.SYNTARA_APP_ENV = 'staging';
  try {
    for (const route of [
      '/download',
      '/download/',
      '/api/downloads/macos',
      '/store/courses',
      '/store/courses/course-one',
      '/api/courses/store',
      '/api/courses/store/course-one',
      '/api/courses/store/course-one/reviews',
      '/api/courses/clone',
      '/api/native/v1/onboarding',
      '/admin',
      '/admin/',
      '/admin?section=llm',
      '/admin/courses/course-one',
      '/api/admin/session',
      '/api/admin/llm-config',
      '/api/admin/courses',
      '/api/admin/courses/course-one/export',
    ])
      assert.equal(
        middleware(new NextRequest(`https://fixture.invalid${route}`)).status,
        200,
        route,
      );
    for (const route of [
      '/download/private',
      '/api/downloads/private',
      '/admin/mock',
      '/administer',
      '/api/administrator',
      '/api/courses',
      '/learn',
      '/student?preview=1',
      '/chat',
      '/api/courses/private-course/materials',
    ])
      assert.equal(
        middleware(new NextRequest(`https://fixture.invalid${route}`)).status,
        404,
        route,
      );
    const app = middleware(new NextRequest('https://fixture.invalid/test/app'));
    assert.equal(
      new URL(app.headers.get('x-middleware-rewrite')).pathname,
      '/native-web/index.html',
    );
  } finally {
    if (before === undefined) delete process.env.SYNTARA_APP_ENV;
    else process.env.SYNTARA_APP_ENV = before;
  }
});

test('student preview is hidden only on staging and leaves role management available', (t) => {
  const { AdminStudentsSection } = jiti('../../components/admin/admin-students-section.tsx');
  const learner = { id: 'student', name: 'Fixture', isActive: true, courses: [] };
  const rows = [
    { ...learner, role: 'STUDENT' },
    { ...learner, id: 'assistant', role: 'TEACHING_ASSISTANT' },
  ];
  // Server rendering skips the fetch effect. Supply the roster through its initial state.
  let seedRoster;
  const useState = React.useState;
  t.mock.method(React, 'useState', (initial) => {
    if (seedRoster && Array.isArray(initial)) {
      seedRoster = false;
      return useState(rows);
    }
    return useState(initial);
  });
  for (const staging of [true, false]) {
    seedRoster = true;
    const html = renderToStaticMarkup(
      React.createElement(AdminStudentsSection, { staging, refreshKey: 0 }),
    );
    assert.equal(html.match(/进入学生页面/g)?.length ?? 0, staging ? 0 : 1);
    assert.match(html, />设为助教</);
    assert.match(html, />改为学生</);
    assert.match(html, />添加课程</);
  }
});
