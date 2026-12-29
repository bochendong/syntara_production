import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, {
  alias: { '@': process.cwd() },
  jsx: { runtime: 'automatic' },
});
const { CodeBlock, InlineCode, Console } = load('../../lib/code/index.ts');
const { codeRows, wordExampleLines } = load('../../lib/code/format.ts');
const { renderCodeBlock, inlineCodeHtml } = load('../../lib/code/html.ts');
const { chatCodeLanguage } = load('../../lib/code/syntax.ts');
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const textOf = (html) =>
  new DOMParser().parseFromString(html, 'text/html').documentElement.textContent;

test('source survives numbered rows, empty lines, embedded markup and multiline strings', () => {
  const code = 'def f(x):\n    """首行\n    # <strong>"""\n\n    return x < 2  # &\n';
  const html = render(CodeBlock, {
    code,
    language: 'py',
    lineNumbers: true,
    activeLine: 5,
    highlightedLines: [1, 2],
  });
  assert.equal(textOf(html), code);
  assert.match(html, /aria-current="step"/);
  assert.equal(html.match(/data-highlighted="true"/g)?.length, 2);
  assert.equal(html.match(/data-line=/g).length, 6);
  assert.doesNotMatch(html, /<strong>/);
  const lines = code.split('\n');
  assert.equal(textOf(renderCodeBlock(lines, 'python')), code);
  const rows = codeRows(code);
  assert.equal(rows[2].find((run) => run.text.includes('#')).kind, 'string');
  assert.equal(rows[4].at(-1).kind, 'comment');
  assert.deepEqual(codeRows(code, 'python3'), rows);
  const expand = (row) =>
    row.flatMap(({ text, color, italic }) => Array.from(text, (ch) => [ch, color, italic]));
  assert.deepEqual(wordExampleLines(lines, 'py').map(expand), rows.map(expand));
});

test('inline, editable and printed examples use the same language palette', () => {
  for (const [code, language, alias] of [
    ['return len(xs) < 3', 'python', 'py'],
    ['(define n 2)', 'racket', 'rkt'],
    ['const a = 1', 'typescript', 'ts'],
  ]) {
    const rows = codeRows(code, language);
    assert.deepEqual(codeRows(code, alias), rows);
    const token = rows[0].find((t) => t.color !== '111111');
    assert.ok(token, language);
    for (const html of [
      render(InlineCode, { code, language }),
      render(CodeBlock, { code, language }),
      render(CodeBlock, { value: code, onChange: () => {}, locale: 'zh-CN', language }),
      renderCodeBlock([code], language),
    ]) {
      assert.ok(html.includes('color:#' + token.color), language);
    }
  }
  assert.equal(textOf(inlineCodeHtml('x < 12 && y')), 'x < 12 && y');
});

test('console output is literal and interactive Python transcripts never launch as scripts', () => {
  const code = '42\n<img src=x> & "ok"';
  for (const html of [
    render(Console, { children: code, error: true }),
    render(CodeBlock, { code, language: 'output' }),
    renderCodeBlock(code.split('\n'), 'console'),
  ]) {
    assert.match(html, /data-code="console"/);
    assert.equal(textOf(html), code);
    assert.doesNotMatch(html, /<img|code-token-/);
  }
  const transcript = '>>> print(2)\n2';
  const language = chatCodeLanguage(transcript, 'PyCon');
  assert.equal(language, 'pycon');
  const result = render(CodeBlock, { code: transcript, language });
  assert.match(result, /data-code="console"/);
  assert.match(result, /code-token-number/);
  assert.equal(textOf(result), transcript);
});

test('web chat routes Markdown spans, fences and results through the three shared renderers', async () => {
  const { MessageResponse } = await load.import('../../components/ai-elements/message.tsx');
  const html = render(MessageResponse, {
    mode: 'static',
    children: 'Use `len(xs)`\n\n~~~python\nprint(1)\n~~~\n\n~~~output\n1\n~~~',
  });
  for (const name of ['inline', 'block', 'console'])
    assert.equal(html.split('data-code="' + name + '"').length, 2);
  assert.match(html, /code-token-builtin/);
});
