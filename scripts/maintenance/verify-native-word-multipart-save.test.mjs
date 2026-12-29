import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, DOMParser, Element, XMLSerializer } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url);
const { createExamDrafts, useExamWord, visibleExamPart } = load(
  '../../apps/native/src/components/problem-bank/use-exam-word.ts',
);
const { practiceDocument } = load('../../apps/native/src/components/chat-rich/word-question.ts');

// Use the actual Word round-trip, replacing only the editor's export method.
Object.assign(globalThis, { DOMParser, XMLSerializer, window: { clearTimeout, setTimeout } });
Document.prototype.querySelector = function (name) {
  return this.getElementsByTagName(name)[0] ?? null;
};
Element.prototype.append = function (...nodes) {
  for (const node of nodes) this.appendChild(node);
};
Element.prototype.prepend = function (node) {
  this.insertBefore(node, this.firstChild);
};
Element.prototype.remove = function () {
  this.parentNode.removeChild(this);
};
const prompt = { course: 'MAT102', number: 7, title: 'Exam', question: 'Show your work.' };
const file = async (text, table) => (await practiceDocument({ text }, { ...prompt, table })).source;

function Practice({ onText, children, drafts }) {
  return children(useExamWord('question', onText, undefined, drafts));
}

function session(onText = () => assert.fail('unexpected single-page update'), drafts) {
  let word;
  renderToStaticMarkup(
    createElement(Practice, { onText, drafts }, (session) => {
      word = session;
      return null;
    }),
  );
  word.root.current = { isConnected: true, querySelector: () => null };
  return word;
}

test('history uses the sheet in view after scrolling past the active part', () => {
  const part = (label, top, bottom) => ({
    dataset: { part: label },
    getBoundingClientRect: () => ({ top, bottom }),
  });
  const flow = {
    getBoundingClientRect: () => ({ top: 100, bottom: 780 }),
    querySelectorAll: () => [part('a', -640, 172), part('b', 188, 1000)],
  };
  assert.equal(visibleExamPart({ querySelector: () => flow }), 'b');
  assert.equal(visibleExamPart({ querySelector: () => null }), undefined);
});

test('scratch work is scoped to each open part and stays outside answer exports', async () => {
  const word = session();
  word.scratch.set('a', 'rough calculation');
  word.scratch.set('b', 'check the proof');
  assert.ok(await word.flush());
  assert.equal(word.documents.size, 0);
  const updates = [];
  word.changedPart({ export: () => file('final') }, 'a', (text) => updates.push(text));
  assert.ok(await word.flush());
  assert.deepEqual(updates, ['final']);
  assert.equal(word.scratch.get('a'), 'rough calculation');
  assert.equal(word.scratch.get('b'), 'check the proof');
  assert.equal(session().scratch.size, 0);
});

test('returning to an open handout restores Word formatting and separate scratch work', async () => {
  const drafts = createExamDrafts();
  const word = session(undefined, drafts);
  word.scratch.set('a', 'notes');
  word.changedPart({ export: () => file('final') }, 'a', () => {});
  assert.ok(await word.flush());
  const reopened = session(undefined, drafts);
  assert.equal(reopened.scratch.get('a'), 'notes');
  assert.equal(reopened.documents.get('a').text, 'final');
  assert.ok(reopened.documents.get('a').word.size > 0);
  assert.equal(session(undefined, createExamDrafts()).documents.size, 0);
});

test('navigation joins a running autosave and exports the latest text and table independently', async () => {
  const word = session();
  const table = {
    type: 'table',
    columns: [{ id: 'answer', role: 'answer', cellKind: 'text', header: 'Answer' }],
    rows: [{ id: 'a', cells: {} }],
  };
  const cells = { 'a:answer': '42' };
  const first = Promise.withResolvers();
  const updates = [];
  word.changedPart({ export: () => first.promise }, 'a', () => updates.push('obsolete'));
  const saving = word.flush();
  word.changedPart(
    { export: () => file('', { content: table, cells }) },
    'b',
    (text, values) => updates.push(['b', text, values]),
    table,
  );
  word.changedPart({ export: () => file('new answer') }, 'a', (text) => updates.push(['a', text]));
  word.before(() => updates.push('submit'));
  word.before(() => updates.push('double submit'));
  assert.deepEqual(updates, []);
  first.resolve(await file('old answer'));
  assert.ok(await saving);
  assert.ok(await word.flush());
  assert.deepEqual(updates, [['b', '[["42"]]', cells], ['a', 'new answer'], 'submit']);
  assert.equal(word.documents.get('a').text, 'new answer');
  assert.equal(word.documents.get('b').text, '[["42"]]');
});

test('a failed part blocks navigation but another answer is saved and only the failed part retries', async () => {
  const word = session();
  const updates = [];
  let attempts = 0;
  word.changedPart({ export: () => (attempts++ ? file('a') : null) }, 'a', (text) =>
    updates.push(text),
  );
  word.changedPart({ export: () => file('b') }, 'b', (text) => updates.push(text));
  word.before(() => updates.push('must not leave'));
  assert.equal(await word.flush(), false);
  assert.deepEqual(updates, ['b']);
  word.before(() => updates.push('leave'));
  assert.ok(await word.flush());
  assert.deepEqual(updates, ['b', 'a', 'leave']);
});

test('reset detaches a stale export and its navigation even if the same draft key is reused', async () => {
  const word = session();
  const first = Promise.withResolvers();
  const updates = [];
  const save = (text) => updates.push(text);
  word.changedPart({ export: () => first.promise }, 'a', save);
  word.before(() => updates.push('old action'));
  const old = word.flush();
  word.clear();
  word.changedPart({ export: () => file('after reset') }, 'a', save);
  word.before(() => updates.push('new action'));
  assert.ok(await word.flush());
  first.resolve(await file('discarded'));
  assert.equal(await old, false);
  assert.deepEqual(updates, ['after reset', 'new action']);
  assert.equal(word.documents.get('a').text, 'after reset');
});

test('a single editor still saves with its question key and respects open equations', async () => {
  const updates = [];
  const word = session((text) => updates.push(text));
  word.changed({ export: () => file('answer') });
  word.root.current.querySelector = () => ({});
  word.before(() => updates.push('premature submission'));
  word.root.current.querySelector = () => null;
  word.before(() => updates.push('submit'));
  assert.ok(await word.flush());
  assert.deepEqual(updates, ['answer', 'submit']);
  assert.equal(word.documents.get('question').text, 'answer');
});

test('finishing a formula queues the first export before the bank switches questions', async () => {
  let latest;
  const word = session((text) => {
    latest = text;
  });
  const data = await file('committed formula');
  word.finishRef.current = async () => {
    word.changed({ export: async () => data });
    return true;
  };
  await new Promise((resolve) => word.before(resolve));
  assert.equal(latest, 'committed formula');
});
