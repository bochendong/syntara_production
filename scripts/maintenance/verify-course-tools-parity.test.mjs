import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const dataUrl = (value) => 'data:text/javascript;base64,' + Buffer.from(value).toString('base64');
async function loadComponent(name) {
  const file = new URL('../../apps/native/src/components/' + name + '.tsx', import.meta.url);
  let source = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  source = source.replace(/from ['"]([^'"]+)['"]/g, (_, name) => {
    if (name === 'react-dom')
      return `from '${dataUrl('export const createPortal=(children)=>children;')}'`;
    if (name.endsWith('use-back-dismiss'))
      return `from '${dataUrl('export const useBackDismiss=()=>{};')}'`;
    if (name.endsWith('LearningToolIcon'))
      return `from '${dataUrl('export const LearningToolIcon=()=>null;')}'`;
    return `from '${import.meta.resolve(name)}'`;
  });
  return import(dataUrl(source));
}

const { CourseToolsMenu } = await loadComponent('CourseToolsMenu');
const { LearningWorkspaceTabs } = await loadComponent('LearningWorkspaceTabs');

for (const width of [390, 834, 1440]) {
  test(`actual course menu exposes all six tools at ${width}px`, () => {
    const previous = globalThis.window;
    const previousDocument = globalThis.document;
    globalThis.document = { body: {} };
    globalThis.window = { innerWidth: width, innerHeight: 844 };
    try {
      const html = renderToStaticMarkup(
        React.createElement(CourseToolsMenu, {
          anchor: {
            getBoundingClientRect: () => ({
              left: 50,
              right: 180,
              top: 10,
              bottom: 44,
              width: 130,
            }),
          },
          courseName: 'Fixture',
          onSelect() {},
          onClose() {},
        }),
      );
      assert.equal((html.match(/role="menuitem"/g) ?? []).length, 6);
      const tools = {
        materials: '上传',
        notes: '笔记',
        progress: '学习进度',
        memory: '学习记忆',
        classroom: '课堂',
        problems: '题库',
      };
      const buttons = html.split('</button>');
      for (const [page, label] of Object.entries(tools)) {
        const item = buttons.find((button) => button.includes(`data-onboarding="tool-${page}"`));
        assert.ok(item?.includes(`>${label}<`), `Missing ${label} for ${page}`);
      }
    } finally {
      globalThis.window = previous;
      globalThis.document = previousDocument;
    }
  });
}

function renderWorkspace(activePage, compact) {
  return renderToStaticMarkup(
    React.createElement(LearningWorkspaceTabs, {
      activePage,
      compact,
      pages: ['notes', 'problems'],
      onBack() {},
      onOpenMenu() {},
      renderPage: (page) => page,
    }),
  );
}

test('switching learning pages keeps previous panels mounted and inert', () => {
  const notes = renderWorkspace('notes', false);
  assert.match(notes, /aria-label="返回聊天"/);
  assert.match(notes, /aria-haspopup="menu"[^>]*>.*?>笔记<\/span>/);
  assert.match(notes, /aria-label="笔记">notes<\/div>/);
  assert.match(notes, /aria-label="题库" hidden="" inert="">problems<\/div>/);
  const chat = renderWorkspace(null, false);
  assert.match(chat, /<aside [^>]* hidden=""/);
  assert.doesNotMatch(chat, /<button/);
  assert.equal((chat.match(/ inert=""/g) ?? []).length, 2);
});

test('only the compact problem bank needs the learning workspace header', () => {
  const compact = renderWorkspace('problems', true);
  assert.match(compact, /aria-label="返回聊天"/);
  assert.match(compact, /aria-haspopup="menu"[^>]*>.*?>题库<\/span>/);
  const wide = renderWorkspace('problems', false);
  assert.doesNotMatch(wide, /<button/);
  assert.match(wide, /aria-label="题库">problems<\/div>/);
});
