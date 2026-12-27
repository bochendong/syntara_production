import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindCodeBackspace,
  pythonNewlineEdit,
  pythonBackspaceStart,
} from '../../apps/native/src/components/problem-bank/python-editor-indentation.ts';

test('new Python blocks add one indent level, including trailing comments', () => {
  for (const line of ['def solve():', 'if ready: # start here', '    else:']) {
    const indent = line.startsWith('    ') ? '        ' : '    ';
    const edit = pythonNewlineEdit(line, line.length);
    assert.equal(edit.value, `${line}\n${indent}`);
    assert.equal(edit.caret, edit.value.length);
  }
});

test('ordinary lines retain their current indentation', () => {
  const line = '        result = compute()';
  assert.equal(pythonNewlineEdit(line, line.length).value, `${line}\n        `);
});

test('colons in comments and strings do not open blocks', () => {
  for (const line of ['    # example:', '    print("提示:")', "    text = 'it\\'s:'"]) {
    assert.equal(pythonNewlineEdit(line, line.length).value, `${line}\n    `);
  }
});

test('multiline docstrings do not treat their text as Python blocks', () => {
  const value = 'def solve():\n    """\n    Examples:';
  assert.equal(pythonNewlineEdit(value, value.length).value, `${value}\n    `);
});

test('existing tab indentation keeps its style', () => {
  const value = '\tif ready:';
  assert.equal(pythonNewlineEdit(value, value.length).value, `${value}\n\t\t`);
});

test('Enter replaces the selection without discarding following code', () => {
  const value = '    result = old_value + suffix';
  const start = value.indexOf('old_value');
  const edit = pythonNewlineEdit(value, start, start + 'old_value'.length);
  assert.equal(edit.value, '    result = \n     + suffix');
  assert.equal(edit.caret, start + 5);
});

test('empty documents, blank lines and Unicode retain correct caret offsets', () => {
  assert.deepEqual(pythonNewlineEdit('', 0), { value: '\n', caret: 1 });
  const value = '    提示 = "你好"';
  const edit = pythonNewlineEdit(value, value.length);
  assert.equal(edit.value, `${value}\n    `);
  assert.equal(edit.caret, edit.value.length);
  assert.equal(pythonNewlineEdit('    ', 4).value, '    \n    ');
});

test('Backspace reverses one automatic Python indent and preserves following code', () => {
  const prefix = '    if ready:';
  const { value, caret } = pythonNewlineEdit(prefix, prefix.length);
  const code = value + 'return 1';
  const from = pythonBackspaceStart(code, caret);
  assert.equal(code.slice(0, from) + code.slice(caret), prefix + '\n    return 1');
  assert.equal(pythonBackspaceStart(code, from), prefix.length + 1);
});
test('partial indents and pasted tabs use visual four-column stops', () => {
  for (const [before, after] of [
    ['        ', '    '],
    ['      ', '    '],
    ['   ', ''],
    ['\t   ', '\t'],
    ['  \t    ', '  \t'],
    ['  \t', ''],
    ['\t\t', '\t'],
  ]) {
    assert.equal(before.slice(0, pythonBackspaceStart(before, before.length)), after);
  }
});
test('ordinary text, selections and line boundaries keep native deletion', () => {
  for (const text of ['', '    # 注释    ', '    result = "    ', 'x\n', '    pass', '🙂'])
    assert.equal(pythonBackspaceStart(text, text.length), text.length);
  assert.equal(pythonBackspaceStart('        x', 4, 8), 4);
});

function editor(value, indent = 4, ranges) {
  const input = Object.assign(new EventTarget(), {
    value,
    setSelectionRange(start, end) {
      this.selectionStart = start;
      this.selectionEnd = end;
    },
  });
  const unbind = bindCodeBackspace(input, indent, ranges);
  function beforeDelete(start, end = start, options = {}) {
    input.setSelectionRange(start, end);
    const event = Object.assign(new Event('beforeinput', { cancelable: true }), {
      inputType: 'deleteContentBackward',
      ...options,
    });
    input.dispatchEvent(event);
    assert.equal(input.value, value);
    return event.defaultPrevented ? 'blocked' : [input.selectionStart, input.selectionEnd];
  }
  return { beforeDelete, unbind };
}

test('backspace extends only a native single-character deletion in leading whitespace', () => {
  const { beforeDelete, unbind } = editor('        x  ');
  assert.deepEqual(beforeDelete(8), [4, 8]);
  assert.deepEqual(beforeDelete(6), [4, 6]);
  assert.deepEqual(beforeDelete(6, 8), [6, 8]);
  assert.deepEqual(beforeDelete(11), [11, 11]);
  assert.deepEqual(beforeDelete(8, 8, { isComposing: true }), [8, 8]);
  assert.deepEqual(beforeDelete(8, 8, { inputType: 'deleteWordBackward' }), [8, 8]);
  assert.deepEqual(beforeDelete(8, 8, { inputType: 'deleteContentForward' }), [8, 8]);
  unbind();
  assert.deepEqual(beforeDelete(8), [8, 8]);
  assert.deepEqual(editor('        x', 2).beforeDelete(8), [6, 8]);
});

test('block slots guard the template boundary but allow joining two editable lines', () => {
  const prefix = 'def f():\n';
  const body = '    if x:\n        ';
  const start = prefix.length;
  const end = start + body.length;
  const { beforeDelete } = editor(prefix + body + '\n# given', 4, [{ start, end }]);
  assert.equal(beforeDelete(start), 'blocked');
  assert.equal(beforeDelete(start - 1, start + 2), 'blocked');
  assert.equal(beforeDelete(end + 1), 'blocked');
  assert.deepEqual(beforeDelete(start, end), [start, end]);
  assert.deepEqual(beforeDelete(end), [end - 4, end]);
  assert.deepEqual(beforeDelete(end - 8), [end - 8, end - 8]);
});
