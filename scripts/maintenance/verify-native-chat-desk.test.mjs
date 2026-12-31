import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quotePrefix } from '../../apps/native/src/lib/chat-quote.ts';
import {
  tab,
  enterCourse,
  activateDeskTab,
  closeFolder,
  askFromPractice,
  quoteFromHandout,
  courseToolFolders,
  remove,
  move,
  syncDocuments,
  mergePanes,
  splitPanes,
  navigationSide,
  preparingChatTabs,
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

test('a handout quote reaches the visible course chat and keeps its unsent draft', () => {
  const s = fixture();
  const chat = active(s, 'left');
  chat.unsaved = true;
  const quote = {
    id: 'q1',
    name: '第一讲',
    text: '二分查找\n时间复杂度',
    origin: { x: 10, y: 20 },
  };
  const next = quoteFromHandout(s, 2, 7, quote);
  check([next]);
  assert.deepEqual(active(next, 'left'), { ...chat, quote });
  assert.equal(active(next, 'right'), active(s, 'right'));
  assert.equal(next.focus, 'left');
  assert.equal(needsInstance(active(next, 'left')), true);
  assert.equal(
    quotePrefix([quote, { id: 'q2', name: '笔记', text: '定义' }]),
    '《第一讲》\n> 二分查找\n> 时间复杂度\n\n《笔记》\n> 定义\n\n',
  );
  assert.equal(quoteFromHandout(s, 6, 7, quote), s);
  const singlePane = mergePanes(s);
  assert.equal(active(quoteFromHandout(singlePane, 2, 7, quote), 'left').conversationId, 'logic');
});

test('quoting never replaces a busy chat or delivers from a hidden document', () => {
  const s = fixture();
  const quote = { id: 'q', name: '讲义', text: '这段话' };
  const chat = active(s, 'left');
  chat.busy = true;
  const next = quoteFromHandout(s, 2, 7, quote);
  check([next]);
  assert.equal(next.tabs[0], chat);
  assert.equal(active(next, 'left').key, 7);
  assert.equal(active(next, 'left').courseId, 'MAT102');
  assert.equal(active(next, 'left').quote, quote);
  assert.equal(quoteFromHandout(next, 0, 8, quote), next);
});

test('preparing another conversation leaves its current sibling alone', () => {
  const source = fixture();
  const target = enterCourse([source], 'MAT102', 7, 8, {
    chat: tab(7, 'left', 'MAT102', 'sets'),
    split: true,
  })[0];
  assert.deepEqual(
    preparingChatTabs(source, target, false).map((t) => t.key),
    [7],
  );
  assert.deepEqual(preparingChatTabs(target, target, false), []);
  assert.equal(active(source, 'left').conversationId, 'logic');
});

test('a cross-course switch prepares the correct chat and the owner of the selected document', () => {
  const source = fixture();
  const destination = enterCourse([source], 'CPSC', 8, 9, {
    chat: tab(8, 'left', 'CPSC', 'lists'),
    split: true,
  });
  const [next] = syncDocuments(destination, 9, ['notes'], 11, { id: 'notes' });
  const target = activateDeskTab(next, 8);
  assert.deepEqual(
    preparingChatTabs(source, target, false).map((t) => t.key),
    [8, 9],
  );
  assert.deepEqual(
    preparingChatTabs(source, target, true).map((t) => t.key),
    [8],
  );
  assert.equal(active(target, 'right').document.id, 'notes');
});

test('asking about a bank question keeps the document and avoids replacing another chat', () => {
  const s = fixture();
  const request = { id: 14, attachment: { courseId: 'MAT102' }, move: 'ask' };
  const next = askFromPractice(s, 2, request);
  check([next]);
  assert.equal(active(next, 'right'), active(s, 'right'));
  assert.equal(next.tabs[0], s.tabs[0]);
  assert.equal(active(next, 'left').problemChat, request);
  assert.equal(needsInstance(active(next, 'left')), true);
  assert.equal(askFromPractice(s, 2, { ...request, attachment: { courseId: 'other' } }), s);
  assert.equal(askFromPractice(s, 345, request), s);
  const blank = { ...s, tabs: [tab(0, 'left', 'MAT102'), s.tabs[1]] };
  const reused = askFromPractice(blank, 2, request);
  assert.equal(reused.tabs.length, 2);
  assert.equal(active(reused, 'left').problemChat, request);
  const lone = single(tab(5, 'left', 'MAT102', null, true));
  const added = askFromPractice(lone, 5, request);
  check([added]);
  assert.equal(added.tabs[0], lone.tabs[0]);
  assert.equal(active(added, 'left').problemChat, request);
});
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
  const initial = fixture();
  initial.tabs.push(tab(12, 'right', 'MAT102', 'notes'));
  const s = move(initial, 2, 'left');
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

test('new course chats keep existing drafts and the companion workspace on return', () => {
  const s = fixture();
  const original = active(s, 'left');
  Object.assign(original, { draft: 'unfinished', unsaved: true });
  const start = (desk, id, key) =>
    enterCourse(desk, id, key, key + 1, { chat: tab(key, 'left', id), split: true });
  const current = start([s], 'MAT102', 3);
  const another = start(current, 'MAT136', 5);
  const back = start(another, 'MAT102', 7);
  for (const [desk, id, key] of [
    [current, 'MAT102', 3],
    [another, 'MAT136', 5],
    [back, 'MAT102', 7],
  ]) {
    check(desk);
    assert.equal(desk[0].focus, 'left');
    assert.deepEqual(active(desk[0], 'left'), tab(key, 'left', id));
    assert.equal(active(desk[0], 'right').workspace, true);
  }
  assert.equal(active(back[0], 'right'), active(s, 'right'));
  assert.equal(back[0].tabs.find((item) => item.key === original.key).draft, 'unfinished');
  assert.ok(back[0].tabs.some((item) => item.key === 3));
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

test('expanding the right pane keeps the right document even with the chat focused', () => {
  const [s] = syncDocuments([fixture()], 2, ['notes', 'slides'], 3, { id: 'slides' });
  s.focus = 'left';
  const expanded = mergePanes(s, 'right');
  check([expanded]);
  assert.equal(expanded.left, s.right);
  assert.equal(expanded.right, null);
  assert.equal(active(expanded, 'left').document.id, 'slides');
  assert.deepEqual(splitPanes(expanded, 8), s);
});

test('an expanded right picker can open a chat in its original slot before restoring', () => {
  const s = splitPanes(single(tab(0, 'left', 'MAT102', 'logic')), 2);
  const expanded = mergePanes(s, 'right');
  check([expanded]);
  assert.equal(active(expanded, 'left').choosing, true);
  assert.deepEqual(splitPanes(expanded, 3), s);
  const [chosen] = updateTab([expanded], 2, (t) => tab(t.key, t.side, t.courseId, 'sets'));
  const restored = splitPanes(chosen, 4);
  check([restored]);
  assert.equal(active(restored, 'right').conversationId, 'sets');
  assert.equal(active(restored, 'left').conversationId, 'logic');
});

test('merge both tab strips without closing documents or busy conversations', () => {
  const s = fixture();
  s.tabs[0].busy = true;
  s.tabs[1].unsaved = true;
  s.tabs[1].previewTab = 'document';
  s.tabs.push(tab(3, 'left', 'MAT102', 'proof'), tab(4, 'right', 'MAT102', 'sets'));
  for (const focus of ['left', 'right']) {
    const merged = mergePanes({ ...s, focus });
    check([merged]);
    assert.equal(merged.right, null);
    assert.equal(merged.left, s[focus]);
    assert.deepEqual(
      merged.tabs.map((t) => t.key),
      [0, 3, 2, 4],
    );
    assert.equal(merged.tabs[0].busy, true);
    assert.equal(merged.tabs[2].unsaved, true);
    assert.equal(merged.tabs[2].previewTab, 'document');
    assert.equal(mergePanes(merged), merged);
  }
});
test('immediately reversing a split does not accumulate empty picker tabs', () => {
  const s = fixture();
  s.tabs[1] = { ...tab(2, 'right', 'MAT102'), choosing: true };
  const merged = mergePanes(s);
  check([merged]);
  assert.deepEqual(merged, single(s.tabs[0]));
});

test('split again restores both selections, strip order and focus while keeping live edits', () => {
  for (const focus of ['left', 'right']) {
    const s = fixture();
    s.tabs.push(tab(3, 'left', 'MAT102', 'proof'), tab(4, 'right', 'MAT102', 'sets'));
    s.left = 3;
    s.focus = focus;
    const merged = mergePanes(s);
    const [edited] = updateTab([merged], 2, (t) => ({
      ...t,
      title: 'Revised.docx',
      unsaved: true,
    }));
    const restored = splitPanes(activateDeskTab(edited, 4), 5);
    check([restored]);
    assert.equal(restored.left, 3);
    assert.equal(restored.right, 2);
    assert.equal(restored.focus, focus);
    assert.equal(active(restored, 'right').title, 'Revised.docx');
    assert.equal(active(restored, 'right').unsaved, true);
    assert.deepEqual(
      restored.tabs.map((t) => [t.key, t.side]),
      [
        [0, 'left'],
        [3, 'left'],
        [2, 'right'],
        [4, 'right'],
      ],
    );
    assert.deepEqual(splitPanes(mergePanes(restored), 6), restored);
  }
});
test('split respects new and closed tabs without resurrecting a closed pane', () => {
  const s = fixture();
  s.tabs.push(tab(3, 'right', 'MAT102', 'proof'));
  const merged = remove(mergePanes(s), 2);
  merged.tabs.push(tab(5, 'left', 'MAT102', 'sets'));
  const restored = splitPanes(merged, 6);
  check([restored]);
  assert.equal(restored.right, 3);
  assert.deepEqual(
    restored.tabs.filter((t) => t.side === 'left').map((t) => t.key),
    [0, 5],
  );
  const empty = splitPanes(remove(merged, 3), 7);
  check([empty]);
  assert.equal(active(empty, 'right').choosing, true);
  assert.equal(empty.right, 7);
  assert.equal(
    empty.tabs.some((t) => t.key === 2 || t.key === 3),
    false,
  );
});
test('restoring after a course switch or opening an attachment reuses the original workspace', () => {
  const merged = mergePanes(fixture());
  const other = enterCourse([merged], 'MAT136', 3, 4, { split: true });
  const back = enterCourse(other, 'MAT102', 5, 6);
  const reopened = workspaceForChat(activateDeskTab(back[0], 0), 0, 'MAT102', 7, {
    folder: '笔记',
  });
  check([reopened, ...back.slice(1)]);
  assert.equal(reopened.tabs.length, 2);
  assert.equal(reopened.right, 2);
  assert.deepEqual(active(reopened, 'right').request, { folder: '笔记' });
});

test('an empty left pane does not move the workspace to the wrong side on a second toggle', () => {
  const merged = remove(mergePanes(fixture()), 0);
  const restored = splitPanes(mergePanes(splitPanes(merged, 8)), 9);
  check([restored]);
  assert.equal(active(restored, 'left').choosing, true);
  assert.equal(restored.right, 2);
});

function strip(s, side) {
  return s.tabs.filter((t) => t.side === side).map((t) => t.key);
}

test('a drop respects its position, preserves drafts and reveals the nearest neighbour', () => {
  const s = fixture();
  const chat = { ...tab(5, 'left', 'MAT102'), unsaved: true, draft: 'unfinished' };
  s.tabs.push(tab(4, 'left', 'MAT102'), chat, tab(6, 'left', 'MAT102'), tab(7, 'right', 'MAT102'));
  s.left = chat.key;
  const moved = move(s, 5, 'right', 7);
  check([moved]);
  assert.deepEqual(strip(moved, 'right'), [2, 5, 7]);
  assert.equal(moved.left, 6);
  assert.equal(moved.left, remove(s, 5).left);
  assert.equal(moved.right, 5);
  assert.equal(moved.focus, 'right');
  assert.equal(active(moved, 'right').draft, 'unfinished');
  const back = move(moved, 5, 'left');
  check([back]);
  assert.deepEqual(strip(back, 'left'), [0, 4, 6, 5]);
  assert.equal(back.right, 7);
  assert.equal(move(back, 5, 'right').left, 6);
  assert.equal(move(back, 0, 'right').left, 5);
  assert.equal(move(s, 5, 'right', 999), s);
});

test('moving the last left tab into the right strip collapses it in drop order', () => {
  const s = fixture();
  s.tabs.push(tab(3, 'right', 'MAT102'), tab(4, 'right', 'MAT102'));
  s.right = 3;
  Object.assign(s.tabs[0], { draft: 'unfinished', unsaved: true });
  const moved = move(s, 0, 'right', 3);
  check([moved]);
  assert.equal(moved.right, null);
  assert.equal(moved.focus, 'left');
  assert.equal(moved.left, 0);
  assert.deepEqual(strip(moved, 'left'), [2, 0, 3, 4]);
  assert.equal(active(moved, 'left').draft, 'unfinished');
  assert.equal(
    moved.tabs.some((t) => t.choosing),
    false,
  );
  assert.equal(moved.previousSplit, undefined);
  const restored = splitPanes(moved, 7);
  check([restored]);
  assert.equal(restored.left, 0);
  assert.deepEqual(strip(restored, 'right'), [7]);
  assert.equal(active(restored, 'right').choosing, true);
  const back = move(restored, 0, 'right', 7);
  check([back]);
  assert.deepEqual(strip(back, 'left'), [2, 3, 4]);
  assert.deepEqual(strip(back, 'right'), [0]);
});

test('moving the last right document to the left keeps its original editor and closes the split', () => {
  const [s] = syncDocuments([fixture()], 2, ['q1', 'word'], 3, { id: 'q1' });
  const folder = move(s, 2, 'left');
  const word = move(folder, 4, 'left');
  assert.deepEqual(strip(word, 'right'), [3]);
  const moved = move(word, 3, 'left');
  check([moved]);
  assert.equal(moved.right, null);
  assert.equal(moved.left, 3);
  assert.equal(moved.focus, 'left');
  assert.deepEqual(strip(moved, 'left'), [0, 2, 4, 3]);
  assert.equal(active(moved, 'left').document, active(word, 'right').document);
  assert.equal(
    moved.tabs.some((t) => t.choosing),
    false,
  );
  assert.equal(moved.previousSplit, undefined);
});

test('moving the only chat onto a fresh split picker leaves just that chat', () => {
  const chat = single(tab(0, 'left', 'MAT102', 'conversation'));
  const fresh = splitPanes(chat, 1);
  assert.deepEqual(move(fresh, 0, 'right', 1), chat);
});

test('sorting in either layout preserves the other strip and rejects stale destinations', () => {
  const s = fixture();
  s.tabs.push(tab(3, 'left', 'MAT102'), tab(4, 'right', 'MAT102'));
  const reordered = move(s, 3, 'left', 0);
  assert.deepEqual(strip(reordered, 'left'), [3, 0]);
  assert.deepEqual(strip(reordered, 'right'), [2, 4]);
  const merged = mergePanes(reordered);
  const again = move(merged, 4, 'left', 2);
  check([again]);
  assert.deepEqual(strip(again, 'left'), [3, 0, 4, 2]);
  assert.equal(move(merged, 3, 'right'), merged);
  assert.equal(move(merged, 999, 'left', 2), merged);
  const restored = splitPanes(again, 9);
  check([restored]);
  assert.deepEqual(strip(restored, 'right'), [4, 2]);
  assert.equal(restored.left, 3);
  assert.equal(restored.right, 2);
});

test('two empty pickers merge into just the focused picker', () => {
  const s = fixture();
  s.tabs = s.tabs.map((t) => ({ ...tab(t.key, t.side, t.courseId), choosing: true }));
  const merged = mergePanes(s);
  check([merged]);
  assert.equal(merged.left, 2);
  assert.equal(merged.tabs.length, 1);
  assert.equal(merged.previousSplit, undefined);
});

test('closing the workspace keeps the active editor, its draft and neighbouring questions', () => {
  const [s] = syncDocuments([fixture()], 2, ['word', 'q1'], 3, { id: 'word' });
  Object.assign(s.tabs[1], { unsaved: true, previewTab: 'folder' });
  const merged = mergePanes(s);
  const closed = closeFolder(merged, 2);
  check([closed]);
  assert.equal(active(closed, 'left'), active(merged, 'left'));
  assert.equal(closed.tabs[1].folderClosed, true);
  assert.equal(closed.tabs[1].unsaved, true);
  const [next] = syncDocuments([closed], 2, ['q1'], 5);
  assert.equal(active(next, 'left').document.id, 'q1');
  const reopened = activateDeskTab(next, 2, true);
  assert.equal(active(reopened, 'left').folderClosed, false);
  assert.deepEqual(active(reopened, 'left').request, { browse: true });
  assert.equal(reopened.tabs.length, 3);
});

test('closing a selected workspace follows the remaining pages and returns to chat', () => {
  const [s] = syncDocuments([fixture()], 2, ['word'], 3);
  const closed = closeFolder(s, 2);
  assert.equal(closed.right, 3);
  const restored = splitPanes(mergePanes(closed), 4);
  assert.equal(restored.right, 3);
  const [chat] = syncDocuments([restored], 2, [], 5);
  check([chat]);
  assert.deepEqual(
    chat.tabs.map((t) => t.key),
    [0],
  );
  const [alone] = syncDocuments([remove(closed, 0)], 2, [], 5);
  check([alone]);
  assert.equal(alone.left, 2);
  assert.equal(active(alone, 'left').folderClosed, false);
});

test('dragging one question, a Word tab, or the folder moves only that tab', () => {
  const [s] = syncDocuments([fixture()], 2, ['word', 'q1', 'q2'], 3, { id: 'q2' });
  check([s]);
  assert.deepEqual(strip(s, 'right'), [2, 3, 4, 5]);
  assert.equal(s.right, 5);
  const first = move(s, 4, 'left', 0);
  assert.deepEqual(strip(first, 'left'), [4, 0]);
  assert.deepEqual(strip(first, 'right'), [2, 3, 5]);
  assert.equal(first.right, 5);
  const word = move(first, 3, 'left');
  assert.deepEqual(strip(word, 'left'), [4, 0, 3]);
  assert.deepEqual(strip(word, 'right'), [2, 5]);
  const folder = move(word, 2, 'left', 4);
  assert.deepEqual(strip(folder, 'left'), [2, 4, 0, 3]);
  assert.deepEqual(strip(folder, 'right'), [5]);
  assert.equal(active(folder, 'right').document.id, 'q2');
  const again = splitPanes(mergePanes(folder), 9);
  check([again]);
  assert.deepEqual(strip(again, 'left'), [2, 4, 0, 3]);
  assert.deepEqual(strip(again, 'right'), [5]);
  assert.equal(remove(again, 2), again);
  const [opened] = syncDocuments([again], 2, ['word', 'q1', 'q2'], 10, { id: 'q2' });
  assert.equal(opened.focus, 'right');
  assert.equal(opened.left, 2);
  assert.equal(opened.tabs.length, 5);
  const [replaced] = syncDocuments([opened], 2, ['saved', 'q1', 'q2'], 13, {
    id: 'saved',
    replaces: 'word',
  });
  assert.equal(replaced.left, 3);
  assert.equal(active(replaced, 'left').document.id, 'saved');
  const [closed] = syncDocuments([replaced], 2, ['saved', 'q2'], 16);
  check([closed]);
  assert.deepEqual(strip(closed, 'left'), [2, 0, 3]);
  assert.equal(closed.right, 5);
});

test('moved questions retain their course, focus, and chat destination', () => {
  const [s] = syncDocuments([fixture()], 2, ['q1', 'word'], 3, { id: 'q1' });
  const moved = move(s, 3, 'left');
  assert.equal(moved.right, 4);
  const request = { id: 6, attachment: { courseId: 'MAT102' }, move: 'ask' };
  const asked = askFromPractice(moved, 3, request);
  assert.equal(asked.left, 3);
  assert.equal(asked.right, 6);
  assert.equal(active(asked, 'right').problemChat, request);
  const other = enterCourse([asked], 'MAT136', 7, 8, { split: true });
  const updated = syncDocuments(other, 2, ['q1', 'word'], 9, { id: 'word' });
  assert.equal(updated[0], other[0]);
  const [back] = enterCourse(updated, 'MAT102', 11, 12);
  check([back]);
  assert.equal(back.left, 3);
  assert.equal(back.right, 6);
  assert.equal(back.tabs.find((t) => t.key === 4).document.id, 'word');
});
