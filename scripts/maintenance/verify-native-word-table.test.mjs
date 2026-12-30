import { test } from 'node:test';
import {
  tableCatalogue,
  tablePreview,
} from '../../apps/native/src/components/word-table-preview.ts';
import assert from 'node:assert/strict';
import {
  currentTable,
  borderPlan,
  borderMarks,
  borderGroups,
  writeBorders,
  tableGridStep,
  tableStyles,
  tableGallery,
  tableLook,
  galleryStep,
  presets,
  focusCell,
  cellGroup,
  defaultTableFlag,
  cellEdits,
  splitBoundaries,
  cellWidths,
  resizedGrid,
  blocksPerColumn,
  tableChange,
  replaceCells,
  sharedEdges,
  deleteCells,
} from '../../apps/native/src/components/word-table.ts';

const start = { rowIndex: 0, columnIndex: 0 };
const end = { rowIndex: 0, columnIndex: 1 };
const here = { inTable: true, tableNodeId: 't', cellNodeId: 'a', ...start };
const selection = {
  tableId: 't',
  start,
  end,
  selectionMode: 'cells',
  isRectangular: true,
  cells: [
    { ...start, nodeId: 'a', colspan: 1, rowspan: 1 },
    { ...end, nodeId: 'b', colspan: 1, rowspan: 1 },
  ],
};
test('Word table picker stays inside the 10 by 8 grid and never wraps on an edge', () => {
  for (let i = 0; i < 80; i++) {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      const j = tableGridStep(i, key);
      assert.ok(j >= 0 && j < 80);
      if (key === 'ArrowDown' || key === 'ArrowUp') assert.equal(j % 10, i % 10);
      else assert.equal(Math.floor(i / 10), Math.floor(j / 10));
    }
  }
  assert.equal(['ArrowRight', 'ArrowRight', 'ArrowDown'].reduce(tableGridStep, 0), 12);
  assert.equal(tableGridStep(12, 'Escape'), undefined);
});
test('No controls outside a table or across a protected or mismatched selection', () => {
  for (const args of [
    [{ ...here, inTable: false }],
    [{ ...here, columnIndex: null }],
    [here, new Set(['t'])],
    [here, new Set(['a'])],
    [{ ...here, tableSelection: { ...selection, tableId: 'another' } }],
  ])
    assert.equal(currentTable(...args), undefined);
});
test('Whole contiguous cells can merge, text and disjoint cells cannot', () => {
  const target = (opts) => currentTable({ ...here, tableSelection: { ...selection, ...opts } });
  assert.equal(target({}).merge, true);
  assert.equal(target({ selectionMode: 'text' }).merge, false);
  assert.equal(target({ isRectangular: false }).merge, false);
  assert.equal(currentTable(here).merge, false);
  const joined = target({ cells: [{ ...selection.cells[0], colspan: 2 }] });
  assert.equal(joined.merge, false);
  assert.equal(joined.merged, true);
});
test('Inserted table focuses the first paragraph of the requested cell', async () => {
  let selection, scrolled;
  const doc = {
    tables: {
      getCells: async (query) => {
        assert.deepEqual(query, { nodeId: 't', rowIndex: 1, columnIndex: 2 });
        return { cells: [{ firstParagraphNodeId: 'p' }] };
      },
    },
  };
  await focusCell(
    {
      activeEditor: { doc },
      ui: {
        viewport: {
          scrollIntoView: async (input) => {
            scrolled = input;
          },
        },
        selection: {
          apply: (s) => {
            selection = s;
          },
        },
      },
    },
    't',
    1,
    2,
  );
  assert.deepEqual(selection.start, { kind: 'text', blockId: 'p', offset: 0 });
  assert.deepEqual(selection.start, selection.end);
  assert.deepEqual(scrolled, {
    target: { kind: 'text', blockId: 'p', range: { start: 0, end: 0 } },
    block: 'nearest',
    behavior: 'auto',
  });
});
test('A failed multi-cell operation rolls back its group only when a new undo entry exists', async () => {
  for (const change of [0, 1, 2]) {
    let depth = 8;
    const calls = [];
    const history = {
      get: () => ({ undoDepth: depth }),
      beginGroup: () => 1,
      endGroup: (id) => {
        calls.push(id);
        return { closed: true };
      },
      undo: () => calls.push('undo'),
    };
    await assert.rejects(
      cellGroup({ history }, async () => {
        depth += change;
        throw new Error('interrupted');
      }),
      /interrupted/,
    );
    assert.deepEqual(calls, change === 1 ? [1, 'undo'] : [1]);
  }
});
test('Absent tblLook enables both banding directions without header/first column', () => {
  assert.deepEqual(
    ['headerRow', 'lastRow', 'bandedRows', 'firstColumn', 'lastColumn', 'bandedColumns'].map(
      defaultTableFlag,
    ),
    [false, false, true, false, false, true],
  );
});

test('Table gallery maps 105 distinct styles to their DOCX theme and family', () => {
  const grid = tableStyles('grid');
  const list = tableStyles('list');
  assert.equal(
    new Set([...presets.map(([id]) => id), ...grid.map((t) => t.id), ...list.map((t) => t.id)])
      .size,
    105,
  );
  assert.equal(grid[22].id, 'word.grid-table-4-accent-1');
  assert.equal(grid[22].styleId, 'GridTable4-Accent1');
  assert.equal(list[48].id, 'word.list-table-7-colorful-accent-6');
  assert.equal(list[48].styleId, 'ListTable7Colorful-Accent6');
});

test('Border gallery orders the commands and checks a boxed single cell like Mac Word', () => {
  assert.deepEqual(
    borderGroups.map((group) => group.length),
    [4, 4, 2, 1, 3],
  );
  assert.deepEqual(
    borderGroups[0].map(([key]) => key),
    ['bottom', 'top', 'left', 'right'],
  );
  const plan = borderPlan([selection.cells[0]]);
  const marks = borderMarks(plan, (s) => !s.edge.startsWith('diagonal'));
  assert.deepEqual(marks, new Set(['top', 'bottom', 'left', 'right', 'outside']));
  assert.deepEqual(
    borderMarks(plan, () => false),
    new Set(['none']),
  );
});
test('diagonals in existing documents remain visible but are not editing commands', () => {
  assert.deepEqual(
    borderGroups.flat().map(([key]) => key),
    [
      'bottom',
      'top',
      'left',
      'right',
      'none',
      'all',
      'outside',
      'inside',
      'insideH',
      'insideV',
      'rule',
      'draw',
      'grid',
      'settings',
    ],
  );
  const plan = borderPlan([selection.cells[0]]);
  assert.deepEqual(
    borderMarks(plan, (stroke) => stroke.edge.startsWith('diagonal')),
    new Set(['diagonalDown', 'diagonalUp']),
  );
});
test('Row, column, merged and noncontiguous border actions stay on the selected owners', () => {
  const [a, b] = selection.cells;
  const c = { ...a, rowIndex: 1, nodeId: 'c' };
  const d = { ...b, rowIndex: 1, nodeId: 'd' };
  const column = borderPlan([a, c]);
  assert.equal(column.insideV.length, 0);
  assert.deepEqual(column.insideH, [
    { nodeId: 'a', edge: 'bottom' },
    { nodeId: 'c', edge: 'top' },
  ]);
  assert.equal(borderPlan([a, b]).insideV.length, 2);
  assert.equal(borderPlan([a, d]).inside.length, 0);
  const merged = borderPlan([{ ...a, colspan: 2 }, c, d]);
  assert.equal(merged.top.length, 1);
  assert.equal(merged.insideH.length, 3);
  assert.equal(merged.insideV.length, 2);
  assert.equal(merged.outside.length, 7);
  assert.ok(borderMarks(merged, () => true).has('all'));
});
test('Clearing all sides never sends an unsupported diagonal write to the editor', async () => {
  const edges = [];
  const doc = {
    tables: {
      setBorder: (input) => {
        edges.push(input);
        return { success: true };
      },
    },
  };
  await writeBorders(doc, borderPlan([selection.cells[0]]).none, null);
  assert.equal(edges.length, 4);
  assert.ok(
    edges.every((s) => s.nodeId === 'a' && s.lineStyle === 'nil' && !s.edge.startsWith('diagonal')),
  );
});

const grid = Array.from({ length: 9 }, (_, i) => ({
  nodeId: 'ABC'[i % 3] + (1 + Math.floor(i / 3)),
  rowIndex: Math.floor(i / 3),
  columnIndex: i % 3,
  colspan: 1,
  rowspan: 1,
}));
const rectangle = {
  id: 't',
  start,
  end: { rowIndex: 1, columnIndex: 1 },
  cells: grid.filter((c) => c.rowIndex < 2 && c.columnIndex < 2),
};
test('A rectangular overwrite writes only exact owners and a tabular paste uses relative row and column', () => {
  assert.deepEqual(
    cellEdits(rectangle, '7').map((c) => [c.nodeId, c.text]),
    [['A1', '7']],
  );
  assert.deepEqual(
    cellEdits(rectangle, '').map((c) => c.text),
    ['', '', '', ''],
  );
  assert.deepEqual(
    cellEdits(rectangle, '中文', true).map((c) => c.text),
    ['中文', '中文', '中文', '中文'],
  );
  assert.deepEqual(
    cellEdits(rectangle, '甲\t乙\r\n丙\t丁\r\n', true).map((c) => c.text),
    ['甲', '乙', '丙', '丁'],
  );
});
test('Column input is one undo group, preserves adjacent cells and places caret after the inserted text', async () => {
  const writes = [];
  const doc = {
    history: {
      get: () => ({ undoDepth: 1 }),
      beginGroup: () => writes.push('begin'),
      endGroup: () => writes.push('end'),
    },
    tables: {
      getCells: () => ({ cells: [{ firstParagraphNodeId: 'p' }] }),
      setCellText: ({ nodeId, text }) => {
        writes.push([nodeId, text]);
        return { success: true };
      },
    },
  };
  const instance = {
    activeEditor: { doc },
    ui: { selection: { apply: (s) => writes.push([s.start.blockId, s.end.offset]) } },
  };
  await replaceCells(
    instance,
    { ...rectangle, cells: grid.filter((c) => c.columnIndex === 0) },
    '中文',
  );
  assert.deepEqual(writes, ['begin', ['A1', '中文'], 'end', ['p', 2]]);
});
test('Shared borders mirror only matching neighbours, including merged owners', () => {
  const clear = sharedEdges(grid, borderPlan([grid[4]]).none);
  assert.deepEqual(
    clear.map((c) => c.nodeId + ':' + c.edge).sort(),
    [
      'B2:top',
      'B2:left',
      'B2:right',
      'B2:bottom',
      'A2:right',
      'B1:bottom',
      'C2:left',
      'B3:top',
    ].sort(),
  );
  const merged = [{ ...grid[0], colspan: 2 }, ...grid.slice(2)];
  assert.deepEqual(sharedEdges(merged, [{ nodeId: 'B2', edge: 'top' }]), [
    { nodeId: 'B2', edge: 'top' },
  ]);
  assert.equal(sharedEdges(merged, borderPlan(grid.slice(3, 5)).top).length, 3);
  assert.equal(sharedEdges(grid, borderPlan(grid).all).length, 36);
});
test('Deleting two rows or columns removes them bottom-up without shifting the other axis', async () => {
  for (const mode of ['row', 'column']) {
    const calls = [];
    const doc = {
      history: { get: () => ({}), beginGroup: () => 1, endGroup: () => ({ closed: true }) },
      tables: {
        getCells: () => ({ cells: grid }),
        [mode === 'row' ? 'deleteRow' : 'deleteColumn']: (input) => {
          calls.push(input[mode + 'Index']);
          return { success: true };
        },
      },
    };
    await deleteCells(doc, rectangle, mode);
    assert.deepEqual(calls, [1, 0]);
  }
});

test('Split a merged cell into even physical widths without moving boundaries in other rows', () => {
  assert.deepEqual(splitBoundaries([700, 1550, 700], 0, 2, 2), {
    widths: [700, 425, 1125, 700],
    old: [0, 1, 3, 4],
    cuts: [0, 2, 3],
  });
  assert.deepEqual(splitBoundaries([2710, 2710, 2710], 1, 2, 2), {
    widths: [2710, 2710, 2710],
    old: [0, 1, 2, 3],
    cuts: [1, 2, 3],
  });
  const source = [201, 913, 533, 88];
  for (let cols = 1; cols <= 10; cols++) {
    const { widths, old, cuts } = splitBoundaries(source, 1, 2, cols);
    const sum = (a, b) => widths.slice(a, b).reduce((acc, n) => acc + n, 0);
    assert.deepEqual(
      source.map((_, i) => sum(old[i], old[i + 1])),
      source,
    );
    const parts = cuts.slice(1).map((end, i) => sum(cuts[i], end));
    assert.ok(Math.max(...parts) - Math.min(...parts) <= 1);
  }
  assert.throws(() => splitBoundaries([700], 0, 2, 2));
  assert.throws(() => splitBoundaries([700], 0, 1, 0));
  assert.deepEqual(blocksPerColumn(4, 2), [2, 2]);
  assert.deepEqual(blocksPerColumn(1, 3), [1, 0, 0]);
  assert.deepEqual(blocksPerColumn(5, 2), [3, 2]);
});
test('Only reproject a nested table if the most recent group is exactly the one just written', async () => {
  const calls = [];
  let depth = 3,
    redo = 0,
    revision = 'r';
  const doc = {
    history: {
      get: () => ({ undoDepth: depth, redoDepth: redo }),
      undo: () => {
        calls.push('undo');
        return { noop: false };
      },
      redo: () => {
        calls.push('redo');
        return { noop: false };
      },
    },
    blocks: {
      list: ({ offset }) => ({
        revision,
        blocks: offset === 4 ? [{ nodeId: 't1', nodeType: 'table' }] : [],
      }),
    },
  };
  assert.equal(await tableChange(doc, async () => 't0'), 't0');
  const change = async () => {
    depth++;
    return { ordinal: 4, path: '/nested', revision: 'r' };
  };
  revision = 'stale';
  await assert.rejects(tableChange(doc, change), /table changed/);
  revision = 'r';
  redo = 1;
  await assert.rejects(tableChange(doc, change), /table changed/);
  redo = 0;
  await assert.rejects(
    tableChange(doc, async () => {
      depth++;
      return change();
    }),
    /table changed/,
  );
  assert.deepEqual(calls, []);
  assert.equal(await tableChange(doc, change), 't1/nested');
  assert.deepEqual(calls, ['undo', 'redo']);
});

test('Pasting two lines into an entire three-cell column cycles, typing one IME candidate does not', () => {
  const column = {
    ...rectangle,
    cells: grid.filter((c) => c.columnIndex === 0),
    end: { rowIndex: 2, columnIndex: 0 },
  };
  assert.deepEqual(cellEdits(column, '甲\n乙', true), [
    { nodeId: 'A1', text: '甲' },
    { nodeId: 'A2', text: '乙' },
    { nodeId: 'A3', text: '甲' },
  ]);
  assert.deepEqual(cellEdits(column, '中文'), [{ nodeId: 'A1', text: '中文' }]);
});

test('The ribbon measures the whole visible cell when a split preserves extra grid lines', () => {
  const cols = [700, 425, 1125, 700].map((twips, columnIndex) => ({
    columnIndex,
    widthPt: twips / 20,
  }));
  assert.equal(cellWidths(cols, 0, 2).total, cellWidths(cols, 2, 1).total);
  assert.equal(cellWidths(cols, 1, 2).total, 1550 / 20);
  assert.equal(cellWidths(cols, 3, 2), undefined);
});

test('Resizing across hidden column boundaries keeps a fixed table stable on export', () => {
  const widths = [700, 425, 1125, 700];
  const next = resizedGrid(widths, 0, 2, 1361);
  assert.deepEqual(
    next.map((n) => Math.round(n)),
    [847, 514, 889, 700],
  );
  assert.deepEqual(resizedGrid([10, 15, 20], 2, 1, 17), [10, 18, 17]);
  assert.deepEqual(resizedGrid([10, 10, 30], 0, 1, 30), [30, 5, 15]);
  assert.throws(() => resizedGrid(widths, 0, 2, 2950));
  assert.throws(() => resizedGrid(widths, 3, 2, 50));
});

test('Word table gallery keeps seven fixed plain styles and uses the exported IDs', () => {
  assert.deepEqual(
    tableGallery.map((g) => [g.label, g.items.length]),
    [
      ['普通表格', 7],
      ['网格表', 49],
      ['清单表', 49],
    ],
  );
  assert.deepEqual(
    tableGallery[0].items.map((t) => t.name),
    [
      '网格型',
      '网格型浅色',
      '无格式表格 1',
      '无格式表格 2',
      '无格式表格 3',
      '无格式表格 4',
      '无格式表格 5',
    ],
  );
  assert.equal(tableGallery[0].items[1].styleId, 'TableGridLight');
  assert.equal(tableGallery[1].items[22].name, '网格表 4 - 着色 1');
  assert.equal(tableGallery[2].items[48].name, '清单表 7 彩色 - 着色 6');
  assert.equal(new Set(tableGallery.flatMap((g) => g.items.map((t) => t.styleId))).size, 105);
  assert.equal(galleryStep(6, 'ArrowRight'), 6);
  assert.equal(galleryStep(6, 'ArrowDown'), 13);
  assert.equal(galleryStep(56, 'ArrowUp'), 49);
  assert.equal(galleryStep(104, 'ArrowDown'), 104);
  assert.equal(galleryStep(101, 'End'), 104);
  assert.equal(galleryStep(101, 'Home'), 98);
  assert.equal(galleryStep(0, 'Escape'), undefined);
});

test('Word catalogue uses the returned offset even on a short intermediate page', async () => {
  const calls = [];
  const all = tableGallery.flatMap((g) => g.items);
  const catalogue = await tableCatalogue({
    tables: {
      listPresets: ({ offset }) => {
        calls.push(offset);
        const end = offset + (offset === 25 ? 19 : 25);
        return { items: all.slice(offset, end), nextOffset: end < all.length ? end : null };
      },
    },
  });
  assert.deepEqual(calls, [0, 25, 44, 69, 94]);
  assert.equal(catalogue.items.size, 105);
});

test('Grid 4 preview matches Word header, band and foreground colors under different looks', () => {
  const preset = {
    ...tableGallery[1].items[22],
    group: 'grid',
    appearance: {
      header: {
        treatment: ['shading', 'bold', 'borders'],
        fill: { themeColor: 'accent1' },
        textColor: { themeColor: 'background1' },
      },
      bandedRows: { effect: 'shading', fill: { themeColor: 'accent1', tint: '33' } },
      borders: { layout: 'grid', color: { themeColor: 'accent1', tint: '99' } },
    },
  };
  const look = tableLook();
  assert.deepEqual(look, {
    headerRow: true,
    lastRow: false,
    bandedRows: true,
    firstColumn: true,
    lastColumn: false,
    bandedColumns: false,
  });
  const a = tablePreview(preset, look);
  assert.equal(a.cells.length, 25);
  assert.deepEqual(a.cells[0], { r: 0, c: 0, fill: '156082', fg: 'FFFFFF' });
  assert.equal(a.cells[5].fill, 'C1E4F5');
  assert.equal(a.cells[10].fill, 'FFFFFF');
  assert.ok(a.lines.some((l) => l.color === '45B0E1'));
  const b = tablePreview(
    preset,
    tableLook({ ...look, headerRow: false, lastRow: true, bandedColumns: true, lastColumn: true }),
  );
  assert.equal(b.cells[0].fill, 'C1E4F5');
  assert.equal(b.cells[0].fg, '000000');
  assert.equal(b.cells[20].fill, 'FFFFFF');
  assert.equal(b.cells[21].fill, 'C1E4F5');
  assert.equal(b.cells[24].fill, 'FFFFFF');
});

test('Plain table 3 and 5 previews have an interior first-column divider instead of an outside rule', () => {
  for (const i of [3, 5]) {
    const item = {
      ...tableGallery[0].items[i + 1],
      group: 'plain',
      appearance: {
        header: { treatment: ['borders'] },
        bandedRows: { fill: { themeColor: 'background1', shade: 'F2' } },
        borders: { layout: 'horizontal', color: { themeColor: 'text1', tint: '80' } },
      },
    };
    const a = tablePreview(item, tableLook());
    assert.ok(a.lines.some((l) => l.d === 'M11 8V40'));
    assert.equal(a.cells[6].fill, 'F2F2F2');
    const b = tablePreview(item, { ...tableLook(), firstColumn: false });
    assert.ok(!b.lines.some((l) => l.d.includes('V40')));
  }
});
