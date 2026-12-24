import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tab,
  enterCourse,
  activateDeskTab,
  courseToolFolders,
  remove,
  move,
  navigationSide,
  single,
  needsInstance,
  recentWordPane,
  updateTab,
  workspaceForChat,
} from '../../apps/native/src/lib/chat-desk-layout.ts';

function fixture() {
  const math = tab(0, 'left', 'MAT102', 'logic');
  const workspace = tab(2, 'right', 'MAT102', null, true);
  return { left: 0, right: 2, focus: 'right', tabs: [math, workspace] };
}
function active(s, side) {
  return s.tabs.find((t) => t.key === s[side]);
}
function check(desk) {
  const keys = desk.flatMap((s) => s.tabs.map((t) => t.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(new Set(desk.map((s) => s.tabs[0].courseId)).size, desk.length);
  for (const s of desk) {
    assert.ok(s.tabs.every((t) => t.courseId === s.tabs[0].courseId));
    assert.equal(active(s, 'left').side, 'left');
    if (s.right !== null) assert.equal(active(s, 'right').side, 'right');
    else assert.ok(s.tabs.every((t) => t.side === 'left'));
    assert.ok(active(s, s.focus));
  }
}

test('course switches restore both tab strips, order, focus and the original document', () => {
  const s = fixture();
  const files = active(s, 'right');
  files.keep = true;
  files.unsaved = true;
  files.title = 'Logic.docx';
  s.tabs.push(tab(3, 'left', 'MAT102', 'proofs'), tab(4, 'right', 'MAT102', 'sets'));
  assert.equal(navigationSide(s), 'left');
  const other = enterCourse([s], 'MAT136', 5, 6, { split: true });
  check(other);
  assert.deepEqual(
    other[0].tabs.map((t) => t.key),
    [5, 6],
  );
  assert.equal(active(other[0], 'right').title, '工作空间');
  const back = enterCourse(other, 'MAT102', 7, 8, { split: true });
  assert.equal(back[0], s);
  assert.equal(active(back[0], 'right'), files);
  assert.equal(enterCourse(back, 'MAT102', 9, 10, { split: true }), back);
  assert.equal(enterCourse(back, 'MAT136', 11, 12)[0], other[0]);
});

test('closing a side never reveals another course and single pane stays single', () => {
  const s = fixture();
  const other = enterCourse([s], 'MAT136', 3, 4, { split: true });
  const closed = remove(other[0], 3);
  const back = enterCourse([closed, s], 'MAT102', 5, 6);
  const again = enterCourse(back, 'MAT136', 7, 8, { split: true });
  check(again);
  assert.equal(again[0].right, null);
  assert.equal(again[0].left, 4);
  assert.equal(remove(again[0], 4), again[0]);
  assert.equal(again[1], s);
});

test('independent chats and pickers stay with their original course, including general chat', () => {
  for (const choosing of [true, false]) {
    const s = fixture();
    s.tabs[1] = { ...tab(2, 'right', 'MAT102', choosing ? null : 'sets'), choosing };
    const general = enterCourse([s], null, 3, 4, { split: true });
    const next = enterCourse(general, 'MAT136', 5, 6, { split: true });
    check(next);
    assert.ok(next[0].tabs.some((t) => t.choosing));
    assert.equal(enterCourse(next, null, 7, 8)[0], general[0]);
    assert.equal(enterCourse(next, 'MAT102', 9, 10)[0], s);
  }
});

test('folder and attachment opens reject stale callbacks and preserve background requests', () => {
  const s = workspaceForChat(fixture(), 0, 'MAT102', 3, { folder: '笔记' });
  const source = { id: 'same-name', name: 'practice.docx', kind: 'doc' };
  const other = enterCourse([s], 'MAT136', 4, 5, { split: true });
  const next = other[0];
  assert.equal(workspaceForChat(next, 0, 'MAT102', 6, { source }), next);
  assert.equal(workspaceForChat(next, 4, 'MAT102', 7, { source }), next);
  const opened = workspaceForChat(next, 4, 'MAT136', 8, { source });
  assert.equal(opened.right, 5);
  assert.equal(active(opened, 'right').request.source, source);
  assert.equal(active(other[1], 'right').request.folder, '笔记');
});

test('a moved workspace stays on the left with its matching course', () => {
  const s = move(fixture(), 2, 'left');
  const next = enterCourse([s], 'MAT136', 3, 4, { split: true });
  assert.equal(active(next[0], 'left').workspace, true);
  assert.equal(enterCourse(next, 'MAT102', 5, 6)[0], s);
  assert.equal(move(next[0], 2, 'right'), next[0]);
});

test('recent chats select a matching tab by course even with identical conversation IDs', () => {
  const s = fixture();
  const next = enterCourse([s], 'MAT136', 3, 4, {
    chat: tab(3, 'left', 'MAT136', 'logic'),
    split: true,
  });
  const more = enterCourse(next, 'MAT136', 5, 6, { chat: tab(5, 'left', 'MAT136', 'integrals') });
  const back = enterCourse(more, 'MAT102', 7, 8, { chat: tab(7, 'left', 'MAT102', 'logic') });
  check(back);
  assert.equal(back[0].left, 0);
  assert.equal(back[1].left, 5);
  assert.equal(back[1].tabs.length, 3);
});

test('course menu opens the requested folder in the target course only', () => {
  for (const [page, folder] of Object.entries({
    notes: '笔记',
    problems: '题库',
    memory: '记忆',
    classroom: '课堂',
  })) {
    const s = fixture();
    const next = enterCourse([s], 'MAT136', 3, 4, { split: true, folder: courseToolFolders[page] });
    check(next);
    assert.equal(active(next[0], 'right').request.folder, folder);
    assert.equal(active(s, 'right').request, undefined);
  }
});

test('100 courses retain tab records without keeping ordinary background panes mounted', () => {
  let desk = [single(tab(0, 'left', null))];
  for (let n = 1; n <= 100; n++)
    desk = enterCourse(desk, 'course' + n, n * 2, n * 2 + 1, { split: true });
  for (let n = 1; n <= 100; n++)
    desk = enterCourse(desk, 'course' + n, 300 + n * 2, 301 + n * 2, { split: true });
  check(desk);
  assert.equal(desk.length, 101);
  const retained = (d) =>
    d
      .slice(1)
      .flatMap((s) => s.tabs.filter(needsInstance).map((t) => t.key))
      .sort();
  assert.deepEqual(retained(desk), [0]);
  const original = desk[0];
  for (const [key, field] of [
    [2, 'busy'],
    [3, 'unsaved'],
    [5, 'keep'],
  ]) {
    desk = updateTab(desk, key, (t) => ({ ...t, [field]: true }));
  }
  assert.deepEqual(retained(desk), [0, 2, 3, 5]);
  assert.equal(desk[0], original);
  assert.equal(
    updateTab(desk, 999, (t) => t),
    desk,
  );
  assert.deepEqual(retained(updateTab(desk, 2, (t) => ({ ...t, busy: false }))), [0, 3, 5]);
});

test('clean folder history survives suspension without retaining a course component', () => {
  const history = { entries: [null, '笔记', 'local:subfolder'], index: 1 };
  const initial = updateTab([fixture()], 2, (t) => ({ ...t, history }));
  const second = enterCourse(initial, 'MAT136', 3, 4, { split: true });
  assert.equal(needsInstance(active(second[1], 'right')), false);
  assert.equal(active(second[0], 'right').history, undefined);
  const back = enterCourse(second, 'MAT102', 5, 6);
  assert.equal(active(back[0], 'right').history, history);
});

test('only the last course can defer a clean Word eviction and two foreground words take priority', () => {
  const first = fixture();
  Object.assign(active(first, 'right'), { wordCount: 1, keep: true });
  const other = enterCourse([first], 'MAT136', 3, 4, { split: true });
  const second = active(other[0], 'right');
  second.wordCount = 1;
  assert.equal(recentWordPane(other), 2);
  second.wordCount = 2;
  assert.equal(recentWordPane(other), undefined);
  const next = enterCourse(other, 'CSC148', 5, 6, { split: true });
  assert.equal(recentWordPane(next), 4);
  second.unsaved = true;
  assert.equal(recentWordPane(next), undefined);
});

test('file selection resumes its owner without browsing, workspace selection keeps its folder', () => {
  const split = fixture();
  const history = { entries: [null, '笔记'], index: 1 };
  Object.assign(active(split, 'right'), {
    history,
    title: 'Logic.docx',
    previewTab: 'document',
    keep: true,
    unsaved: true,
  });
  split.tabs.push(tab(3, 'right', 'MAT102', 'other'));
  for (const layout of [split, remove(split, 0)]) {
    const chat = activateDeskTab(layout, 3);
    const side = layout.right === null ? 'left' : 'right';
    const file = activateDeskTab(chat, 2);
    assert.equal(file.focus, side);
    assert.equal(active(file, side).request, undefined);
    const folder = activateDeskTab(chat, 2, true);
    assert.deepEqual(active(folder, side).request, { browse: true });
    assert.equal(active(folder, side).history, history);
    assert.equal(active(folder, side).unsaved, true);
    assert.equal(active(file, side).request, undefined);
    check([folder]);
  }
});

test('identical document names do not let stale file or workspace clicks change another course', () => {
  const math = fixture();
  Object.assign(active(math, 'right'), { title: 'lecture.docx', keep: true });
  const other = enterCourse([math], 'MAT136', 3, 4, { split: true });
  Object.assign(active(other[0], 'right'), { title: 'lecture.docx', keep: true });
  for (const browse of [true, false]) {
    assert.equal(activateDeskTab(other[0], 2, browse), other[0]);
    assert.equal(activateDeskTab(math, 4, browse), math);
  }
  const back = enterCourse(other, 'MAT102', 5, 6);
  assert.equal(back[0], math);
  const folder = enterCourse(back, 'MAT136', 7, 8, { files: true });
  assert.deepEqual(active(folder[0], 'right').request, { browse: true });
  assert.equal(active(folder[1], 'right').request, undefined);
  check(folder);
});
