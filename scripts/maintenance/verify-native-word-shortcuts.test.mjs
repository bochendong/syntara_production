import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordShortcut, wordKeyLabel } from '../../apps/native/src/components/word-shortcuts.ts';
import {
  insertedLength,
  observeWordScript,
  resizeWordCaret,
  scriptFit,
  toggleWordScript,
  restoreDeletedScript,
  readWordScript,
} from '../../apps/native/src/components/word-script.ts';
import { paragraphStyles, ribbonStyles } from '../../apps/native/src/components/word-styles.ts';

const cmd = { metaKey: true };
const ctrl = { ctrlKey: true };
function key(code, flags, mac = true, scope = 'document') {
  return wordShortcut({ key: code.replace(/^Key/, '').toLowerCase(), code, ...flags }, scope, mac);
}

test('Word paragraph commands and font sizes work on both platforms', () => {
  for (const mac of [true, false]) {
    const mod = mac ? cmd : ctrl;
    assert.deepEqual(key('KeyE', mod, mac), ['text-align', 'center']);
    assert.deepEqual(key('Digit5', mod, mac), ['line-height', 1.5]);
    assert.deepEqual(key('KeyL', { ...mod, shiftKey: true }, mac), ['bullet-list']);
    assert.deepEqual(key('BracketRight', mod, mac), ['point', 1]);
    assert.deepEqual(key('Comma', { ...mod, shiftKey: true, key: '<' }, mac), ['shrink-font']);
    assert.deepEqual(key('Digit3', { ...mod, altKey: true, key: '£' }, mac), ['style', 3]);
    assert.deepEqual(key('KeyM', { ...mod, shiftKey: true }, mac), ['indent-decrease']);
  }
  assert.deepEqual(key('KeyM', { ...ctrl, shiftKey: true }), ['indent-increase']);
  assert.deepEqual(key('KeyM', ctrl, false), ['indent-increase']);
  assert.match(wordKeyLabel('居中', 'text-align', 'center'), /E/);
  assert.equal(wordKeyLabel('表格', 'table'), '表格');
});

test('Word uses the correct insert and conversion shortcuts for each equation context', () => {
  for (const mac of [true, false]) {
    const mod = mac ? cmd : ctrl;
    const insert = mac ? ctrl : { altKey: true };
    for (const scope of ['document', 'equation']) {
      assert.deepEqual(key('Equal', insert, mac, scope), ['formula']);
    }
    const shift = { ...mod, shiftKey: true, key: '+' };
    assert.deepEqual(key('Equal', shift, mac), ['superscript']);
    assert.deepEqual(key('Equal', shift, mac, 'equation'), ['linear']);
    assert.deepEqual(key('Equal', mod, mac, 'equation'), ['professional']);
    assert.equal(key('KeyE', mod, mac, 'equation'), undefined);
    assert.equal(key('KeyK', mod, mac, 'equation'), undefined);
  }
  assert.deepEqual(key('Equal', ctrl, false), ['subscript']);
  assert.deepEqual(key('Equal', cmd), ['superscript']);
  assert.deepEqual(key('Minus', { ...cmd, shiftKey: true }), ['subscript']);
  assert.equal(key('Equal', { altKey: true }), undefined);
});

test('IME, AltGraph, native commands and other apps keep their shortcuts', () => {
  for (const flags of [
    { defaultPrevented: true },
    { isComposing: true },
    { keyCode: 229 },
    { key: 'Dead' },
    { key: 'Process' },
    { ctrlKey: true },
    { shiftKey: true },
  ])
    assert.equal(key('KeyE', { ...cmd, ...flags }), undefined);
  assert.equal(
    key(
      'Digit2',
      { ...ctrl, altKey: true, getModifierState: (name) => name === 'AltGraph' },
      false,
    ),
    undefined,
  );
  for (const letter of 'abciuvxz') assert.equal(key('Key' + letter.toUpperCase(), cmd), undefined);
  assert.equal(key('KeyH', cmd), undefined);
  assert.equal(key('Space', ctrl), undefined);
  assert.deepEqual(key('KeyH', ctrl), ['replace']);
  assert.deepEqual(key('KeyG', { ...cmd, shiftKey: true }), ['previous']);
});

test('Heading 3 reuses localized styles without changing the ribbon layout', () => {
  const entries = [{ id: 'school3', name: '标题3', type: 'paragraph', aliases: [] }];
  assert.equal(paragraphStyles(entries)[3].id, 'school3');
  assert.equal(paragraphStyles([])[3].preset.paragraph.outlineLvl, 2);
  assert.equal(ribbonStyles(entries).length, 3);
});

test('Copying text formatting is separate from the system clipboard and plain paste', () => {
  for (const mac of [true, false]) {
    const mod = mac ? cmd : ctrl;
    assert.deepEqual(key('KeyC', { ...mod, altKey: true, key: 'ç' }, mac), ['copy-inline']);
    assert.deepEqual(key('KeyV', { ...mod, altKey: true, key: '√' }, mac), ['paste-inline']);
    assert.equal(key('KeyV', { ...mod, shiftKey: true }, mac), undefined);
    assert.equal(key('KeyC', mod, mac), undefined);
    assert.equal(key('KeyV', mod, mac), undefined);
  }
});

function scriptEditor(offset = 2, end = offset) {
  const writes = [];
  const target = {
    kind: 'selection',
    start: { kind: 'text', blockId: 'answer', offset },
    end: { kind: 'text', blockId: 'answer', offset: end },
  };
  const empty = offset === end;
  let alignment = empty ? { state: 'unset' } : { state: 'mixed' };
  const doc = {
    selection: { current: async () => ({ empty, selectionTarget: target }) },
    format: {
      async readSelection(input) {
        assert.deepEqual(input, { selection: 'current', keys: ['vertAlign', 'fontSize'] });
        return { properties: { vertAlign: alignment }, collapsed: empty };
      },
      async apply(input, options) {
        assert.deepEqual(options, { changeMode: 'direct' });
        assert.equal(input.target, target);
        writes.push(input.inline);
        alignment = { state: 'uniform', value: input.inline.vertAlign };
        return { success: true };
      },
    },
  };
  return { instance: { activeEditor: { doc } }, doc, writes };
}

test('pending script at an empty caret switches mutually, toggles off and never rewrites font size', async () => {
  const { instance, doc, writes } = scriptEditor(0);
  for (const action of ['superscript', 'subscript', 'subscript'])
    assert.equal(await toggleWordScript(instance, action), true);
  assert.deepEqual(writes, [
    { vertAlign: 'superscript' },
    { vertAlign: 'subscript' },
    { vertAlign: 'baseline' },
  ]);
  assert.equal((await readWordScript(doc.format)).script, undefined);
});

test('mixed ranges apply once, toggle back to baseline and protect the question', async () => {
  const { instance, doc, writes } = scriptEditor(1, 4);
  assert.deepEqual(await readWordScript(doc.format), {
    script: undefined,
    collapsed: false,
    points: undefined,
  });
  assert.equal(await toggleWordScript(instance, 'superscript', new Set(['answer'])), false);
  await toggleWordScript(instance, 'superscript');
  await toggleWordScript(instance, 'superscript');
  assert.deepEqual(writes, [{ vertAlign: 'superscript' }, { vertAlign: 'baseline' }]);
});

test('Backspace restores only a single deleted script at the original live caret', async () => {
  const { doc, writes } = scriptEditor(1);
  await restoreDeletedScript(doc, 'answer', 2, 'subscript', () => false);
  await restoreDeletedScript(doc, 'other', 2, 'subscript', () => true);
  await restoreDeletedScript(doc, 'answer', 3, 'subscript', () => true);
  assert.deepEqual(writes, []);
  await restoreDeletedScript(doc, 'answer', 2, 'subscript', () => true);
  await restoreDeletedScript(doc, 'answer', 2, 'subscript', () => true);
  assert.deepEqual(writes, [{ vertAlign: 'subscript' }]);
  const range = scriptEditor(1, 2);
  await restoreDeletedScript(range.doc, 'answer', 2, 'superscript', () => true);
  assert.deepEqual(range.writes, []);
});

test('script geometry stays within its own line, including a 24 pt exponent after 12 pt text', () => {
  assert.equal(scriptFit(20, 2, 10.4), 0);
  assert.equal(scriptFit(20, 9, 10.4), 0);
  assert.equal(scriptFit(26, -10, 20.8), 10);
  assert.equal(scriptFit(13, 4, 11), -2);
  assert.equal(scriptFit(13, -5, 11), 5);
});

test('insertion font uses live points, respects the prompt and leaves ranges alone', async () => {
  const { instance, doc, writes } = scriptEditor(0);
  doc.format.readSelection = async () => ({
    collapsed: true,
    properties: { fontSize: { state: 'uniform', value: 12 } },
  });
  assert.equal(await resizeWordCaret(instance, (pt) => pt + 2), true);
  await resizeWordCaret(instance, () => 24, new Set(['answer']));
  assert.deepEqual(writes, [{ fontSize: 14 }]);
  const range = scriptEditor(1, 4);
  assert.equal(await resizeWordCaret(range.instance, () => 18), false);
  assert.deepEqual(range.writes, []);
});

test('deferred input only formats a verified insertion between intact neighbors', () => {
  assert.equal(insertedLength('1234', '12354', 3), 1);
  assert.equal(insertedLength('ab', 'a中文b', 1), 2);
  assert.equal(insertedLength('ab', 'a😀b', 1), 2);
  for (const s of ['ab', 'a', 'ax', 'aXB', 'Xab', 'abX'])
    assert.equal(insertedLength('ab', s, 1), 0);
});

test('midword first character uses one history group, leaves both neighbors intact and cancels on movement', async (t) => {
  const { instance, doc } = scriptEditor(3);
  const snapshot = await doc.selection.current();
  const calls = [];
  const observe = () => () => {};
  const selection = {
    observe,
    getSnapshot: () => snapshot,
    apply: (target) => calls.push(['caret', target.start.offset, target.end.offset]),
  };
  instance.ui = { selection, toolbar: { observe } };
  doc.getNode = async () => ({
    node: { kind: 'paragraph', paragraph: { inlines: [{ kind: 'run', run: { text: '1234' } }] } },
  });
  doc.history = {
    beginGroup: () => {
      calls.push('begin');
      return { groupId: 'input' };
    },
    endGroup: ({ groupId }) => calls.push(['end', groupId]),
  };
  doc.insert = async ({ target, value }) => {
    calls.push(['insert', target.start.offset, value]);
    return { success: true };
  };
  doc.format.apply = async ({ target, inline }) => {
    calls.push(['format', target.start.offset, target.end.offset, inline]);
    return { success: true };
  };
  const canvas = Object.assign(new EventTarget(), { dataset: {} });
  const oldFrame = globalThis.requestAnimationFrame,
    oldCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    if (oldFrame) globalThis.requestAnimationFrame = oldFrame;
    else delete globalThis.requestAnimationFrame;
    if (oldCancel) globalThis.cancelAnimationFrame = oldCancel;
    else delete globalThis.cancelAnimationFrame;
  });
  const stop = observeWordScript(instance, canvas, () => {});
  const press = (key) =>
    canvas.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
  await resizeWordCaret(instance, () => 24);
  press('ArrowLeft');
  assert.equal(press('5'), true);
  assert.deepEqual(calls, []);
  await resizeWordCaret(instance, () => 20);
  await toggleWordScript(instance, 'superscript');
  assert.deepEqual(calls, []);
  assert.equal(press('5'), false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [
    'begin',
    ['insert', 3, '5'],
    ['format', 3, 4, { fontSize: 20, vertAlign: 'superscript' }],
    ['caret', 4, 4],
    ['end', 'input'],
  ]);
  calls.length = 0;
  const compose = (type, data) => canvas.dispatchEvent(Object.assign(new Event(type), { data }));
  await resizeWordCaret(instance, () => 24);
  compose('compositionstart', '');
  compose('compositionend', '');
  assert.deepEqual(calls, []);
  compose('compositionstart', '');
  compose('compositionupdate', 'zhong');
  press('Enter');
  compose('compositionend', '中文');
  const duplicate = Object.assign(new Event('beforeinput', { cancelable: true }), {
    inputType: 'insertText',
    data: '中文',
  });
  assert.equal(canvas.dispatchEvent(duplicate), false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [
    'begin',
    ['insert', 3, '中文'],
    ['format', 3, 5, { fontSize: 24 }],
    ['caret', 5, 5],
    ['end', 'input'],
  ]);
  stop();
});
