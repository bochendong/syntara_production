import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyWordStyle, styleGallery } from '../../apps/native/src/components/word-styles.ts';

function style(id, name, props = {}) {
  return {
    id,
    name,
    type: 'paragraph',
    aliases: [],
    custom: false,
    qFormat: false,
    visibility: { effectivelyHidden: false },
    ...props,
  };
}

function editor(styles = []) {
  const calls = [];
  return {
    calls,
    activeEditor: {
      doc: {
        styles: {
          getCatalog: async () => ({ styles, defaults: { paragraphStyleId: 'Normal' } }),
          create: async (input) => {
            calls.push(input);
            return { success: true };
          },
        },
      },
    },
    ui: {
      toolbar: {
        executeAsync: async (command, id) => {
          calls.push({ command, id });
          return true;
        },
      },
    },
    focus() {},
  };
}

test('Word teaching gallery prioritizes the template and preserves other visible paragraph styles', () => {
  const { quick, rest } = styleGallery([
    style('Normal', 'Normal'),
    style('A', '速成定义'),
    style('B', '链接样式', { type: 'linked', custom: true }),
    style('C', '字体', { type: 'character' }),
    style('D', '隐藏', { visibility: { effectivelyHidden: true } }),
  ]);
  assert.deepEqual(
    quick.map((s) => s.name),
    ['速成大标题', '速成定义', '速成小标题', '速成正文', '速成知识点标题', '要点', '速成列表段落'],
  );
  assert.equal(quick[1].id, 'A');
  assert.deepEqual(
    rest.map((s) => s.id),
    ['B', 'Normal'],
  );
});

test('Applying a fallback creates just the chosen named style, including its paragraph decoration', async () => {
  const stub = editor();
  const [title] = styleGallery([]).quick;
  await applyWordStyle(stub, title);
  const [create, apply] = stub.calls;
  assert.equal(stub.calls.length, 2);
  assert.equal(create.name, '速成大标题');
  assert.equal(create.qFormat, true);
  assert.equal(create.type, 'paragraph');
  assert.equal(create.paragraph.shading.fill, '0872B8');
  assert.equal(create.paragraph.borders.left.color, 'FFBD00');
  assert.equal(create.run.color.val, 'FFFFFF');
  assert.equal(create.run.fontFamily.ascii, 'Microsoft YaHei');
  assert.equal(create.run.fontFamily.eastAsia, 'Microsoft YaHei');
  assert.equal(create.next, 'Normal');
  assert.deepEqual(apply, { command: 'linked-style', id: title.id });
});

test('Applying an existing school style by name or alias does not rewrite the style', async () => {
  const stub = editor([style('CustomDefinition', 'Definition', { aliases: ['速成定义'] })]);
  await applyWordStyle(stub, styleGallery([]).quick[1]);
  assert.deepEqual(stub.calls, [{ command: 'linked-style', id: 'CustomDefinition' }]);
});

test('A conflicting document ID cannot be replaced by a teaching preset', async () => {
  const [title] = styleGallery([]).quick;
  const stub = editor([style(title.id, 'Existing title')]);
  await assert.rejects(applyWordStyle(stub, title));
  assert.deepEqual(stub.calls, []);
});
