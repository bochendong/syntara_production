import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bankFolders,
  bankGroupFolder,
  bankLocation,
  visibleBankFolders,
  courseQuestions,
  projectDirectory,
  matchingDocuments,
  courseRootFolders,
  uploadDestination,
  copyFilename,
  documentFilename,
  folderTrail,
  handoutFolder,
  handoutCreationTargets,
  visibleHandoutFolders,
  courseSharingHint,
  saveLocations,
  wordSaveLocations,
  courseChats,
  workspaceFolders,
  wordFilename,
  folders,
  visitFolder,
  moveFolder,
  sessionProgress,
  studentSessions,
  personalFolder,
  isNoteFolder,
  studentAnswers,
  splitCourseNotebooks,
} from '../../apps/native/src/lib/course-files.ts';

test('new Word handouts target their folder and never grant write access to readers', () => {
  const all = ['学生讲义', '老师讲义', '草稿'];
  assert.deepEqual(handoutCreationTargets('讲义', true), ['学生讲义']);
  for (const folder of all) {
    assert.deepEqual(handoutCreationTargets(folder, true), [folder]);
    assert.deepEqual(handoutCreationTargets(folder, false), []);
  }
  assert.deepEqual(handoutCreationTargets('讲义', false), []);
  for (const folder of [null, '笔记', '聊天', '题库草稿'])
    assert.deepEqual(handoutCreationTargets(folder, true), []);
});

test('only joined sessions of this course, newest first, with the latest live record', () => {
  const older = { id: 'last', courseId: 'a', joined: true, startedAt: 1 };
  const live = { ...older, id: 'live', startedAt: 4 };
  const state = {
    sessions: [live, { ...live, id: 'unjoined', joined: false }],
    past: [older, { ...older, id: 'other', courseId: 'b' }, { ...live, startedAt: 2 }],
  };
  assert.deepEqual(studentSessions('a', state), [live, older]);
  assert.deepEqual(studentSessions('a', undefined), []);
  assert.deepEqual(
    studentSessions('b', state).map((row) => row.id),
    ['other'],
  );
  assert.equal(state.past.length, 3);
});

test('classroom summaries count submitted questions once and keep pending work separate from correct answers', () => {
  assert.equal(sessionProgress({ items: [] }), '暂无课堂练习');
  assert.equal(
    sessionProgress({
      items: [
        { myStatus: 'passed', myAttempts: 3 },
        { myStatus: 'partial', myAttempts: 1 },
        { myStatus: 'pending', myAttempts: 1 },
        { myStatus: null, myAttempts: 0 },
      ],
    }),
    '已作答 3/4 · 答对 1 题',
  );
});

test('course bank includes unreferenced problems, deduplicates chat cards and respects visibility', () => {
  const bank = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B' },
  ];
  const card = { id: 'b', title: 'Week 1 · B' };
  assert.deepEqual(courseQuestions(bank, [card, card, { id: 'hidden', title: 'X' }]), [
    card,
    bank[0],
  ]);
  assert.equal(bank[0].id, 'a');
  assert.deepEqual(courseQuestions([], [card]), []);
});

test('only course managers see the drafts folder and all bank folders have independent history', () => {
  assert.deepEqual(visibleBankFolders(), ['题目', '错题本']);
  assert.deepEqual(visibleBankFolders(true), ['题目', '错题本', '题库草稿']);
  const bank = visitFolder({ entries: [null], index: 0 }, '题库');
  for (const page of bankFolders) {
    assert.equal(workspaceFolders.includes(page), false);
    assert.equal(isNoteFolder(page), false);
    assert.deepEqual(
      folderTrail(page, []).map((part) => part.id),
      ['题库', page],
    );
    const opened = visitFolder(bank, page);
    const back = moveFolder(opened, -1);
    assert.equal(back.entries[back.index], '题库');
    assert.deepEqual(moveFolder(back, 1), opened);
  }
});

test('bank chapters and papers use the shared history without becoming writable folders', () => {
  const questions = { entries: [null, '题库', '题目'], index: 2 };
  for (const key of ['course-chapter:123', 'paper-set:UTSG 2026W TT1 V1', 'tag:函数 / 方法']) {
    const folder = bankGroupFolder(key);
    const opened = visitFolder(questions, folder);
    assert.deepEqual(bankLocation(folder), { bankPage: '题目', bankGroupKey: key });
    assert.deepEqual(folderTrail(folder, [], '试题'), [
      { id: '题库', name: '题库' },
      { id: '题目', name: '题目' },
      { id: folder, name: '试题' },
    ]);
    assert.equal(uploadDestination(folder, true), null);
    assert.equal(isNoteFolder(folder), false);
    const back = moveFolder(opened, -1);
    assert.deepEqual(bankLocation(back.entries[back.index]), {
      bankPage: '题目',
      bankGroupKey: null,
    });
    assert.deepEqual(moveFolder(back, 1), opened);
    assert.deepEqual(visitFolder(back, '错题本').entries, [...questions.entries, '错题本']);
  }
  assert.equal(bankLocation('题库').bankPage, undefined);
  assert.equal(bankLocation('错题本').bankPage, '错题本');
  assert.equal(bankLocation('local:bank:123').bankGroupKey, null);
});

test('course settings is a root destination for both roles and never accepts files', () => {
  for (const canBrowseStudents of [true, false]) {
    assert.equal(courseRootFolders(canBrowseStudents).filter((name) => name === '设置').length, 1);
  }
  assert.equal(isNoteFolder('设置'), false);
  assert.equal(uploadDestination('设置'), null);
  assert.ok(!saveLocations([]).some(({ id }) => id === '设置'));
  const opened = visitFolder({ entries: [null], index: 0 }, '设置');
  const back = moveFolder(opened, -1);
  assert.equal(back.entries[back.index], null);
  assert.deepEqual(moveFolder(back, 1), opened);
});

test('back and forward keep the root and stop at either end', () => {
  const start = { entries: [null], index: 0 };
  const notes = visitFolder(start, '讲义');
  assert.equal(moveFolder(start, -1), start);
  assert.equal(visitFolder(notes, '讲义'), notes);
  const back = moveFolder(notes, -1);
  assert.equal(back.entries[back.index], null);
  assert.deepEqual(moveFolder(back, 1), notes);
  assert.equal(moveFolder(notes, 1), notes);
  assert.deepEqual(start, { entries: [null], index: 0 });
});

test('navigating after going back drops the old forward path', () => {
  const root = visitFolder({ entries: [null, '课堂'], index: 1 }, null);
  const next = visitFolder(moveFolder(visitFolder(root, '记忆'), -1), '题库');
  assert.deepEqual(next, { entries: [null, '课堂', null, '题库'], index: 3 });
  assert.equal(moveFolder(next, 1), next);
});

test('workspace save names share the DOCX export rules', () => {
  assert.equal(wordFilename(' 笔记/周一.DOCX '), '笔记-周一.docx');
  assert.equal(wordFilename('  '), '未命名文档.docx');
  assert.equal(wordFilename('第 2 周'), '第 2 周.docx');
});

test('notes is a workspace destination with independent navigation history', () => {
  assert.deepEqual(folders, ['讲义', '笔记', '题库', '记忆', '课堂']);
  const history = visitFolder({ entries: ['讲义'], index: 0 }, '笔记');
  assert.equal(history.entries[history.index], '笔记');
  assert.equal(moveFolder(history, -1).index, 0);
});

test('chat history is navigable and is not a document save destination', () => {
  assert.deepEqual(workspaceFolders, [...folders, '聊天']);
  assert.ok(!folders.includes('聊天'));
  const history = visitFolder({ entries: [null], index: 0 }, '聊天');
  assert.equal(history.entries[history.index], '聊天');
  assert.equal(moveFolder(history, -1).index, 0);
});

test('course chat history keeps distinct conversations and filters by course and normalized title', () => {
  const first = { id: 'a', courseId: '108', title: 'CSV 入门', updatedAt: 1, createdAt: 1 };
  const chats = [
    first,
    { ...first, id: 'other', courseId: '103', updatedAt: 5 },
    { ...first, id: 'b', updatedAt: 2 },
    { ...first, id: 'c', title: '', updatedAt: 3 },
  ];
  const ids = (query) => courseChats('108', chats, query).map((item) => item.id);
  assert.deepEqual(ids(''), ['c', 'b', 'a']);
  assert.deepEqual(ids(' ｃｓｖ '), ['b', 'a']);
  assert.deepEqual(ids('未命名'), ['c']);
  assert.deepEqual(ids('Python'), []);
  assert.equal(chats[0], first);
});

test('custom folders have stable IDs and unambiguous save paths, including nested folders', () => {
  const parent = { id: 'local:p', name: '复习', parent: '笔记' };
  const child = { id: 'local:c', name: '第一周', parent: parent.id };
  const rows = [child, parent];
  assert.deepEqual(
    folderTrail(child.id, rows).map((entry) => entry.name),
    ['笔记', '复习', '第一周'],
  );
  assert.equal(
    saveLocations(rows).find((entry) => entry.id === child.id).name,
    '笔记 / 复习 / 第一周',
  );
  assert.ok(!saveLocations(rows).some((entry) => entry.id === '聊天'));
  assert.equal(folderTrail(child.id, [child, { ...parent, name: '考试' }])[1].name, '考试');
  assert.deepEqual(folderTrail(null, rows), []);
});

test('making a local Word copy keeps the extension and avoids existing copy names', () => {
  assert.equal(copyFilename('复习.docx', []), '复习 副本.docx');
  assert.equal(
    copyFilename('复习.docx', ['复习 副本.DOCX', '复习 副本 2.docx']),
    '复习 副本 3.docx',
  );
});

test('workspace notebook names stay distinct from DOCX names on create, rename and copy', () => {
  assert.equal(documentFilename('   ', 'ink'), '未命名手写笔记');
  assert.equal(documentFilename('  课堂/推导 ', 'ink'), '课堂-推导');
  assert.equal(documentFilename('课堂', 'doc'), '课堂.docx');
  assert.equal(copyFilename('推导', ['推导 副本'], 'ink'), '推导 副本 2');
});

test('editable handwriting survives more than four pages, including active page and pen pressure', async () => {
  const { addNotebookPage, encodeNotebook, decodeNotebook } =
    await import('../../apps/native/src/lib/ink-notebook.ts');
  let note = { key: 'source', pages: [], activePageId: '' };
  for (let i = 0; i < 6; i++) note = addNotebookPage(note);
  note.pages[5].strokes.push({
    tool: 'pen',
    width: 3,
    color: '#172b4d',
    points: [{ x: 10, y: 20, pressure: 0.75 }],
  });
  const copied = await decodeNotebook('copy', encodeNotebook(note));
  assert.deepEqual(copied, { ...note, key: 'copy' });
  assert.equal(new Set(copied.pages.map((page) => page.imageId)).size, 6);
  const broken = [
    { pages: [] },
    { pages: [note.pages[0], note.pages[0]] },
    { pages: [{ imageId: 'bad', strokes: [{ tool: 'highlighter', width: 3, points: [] }] }] },
  ];
  for (const value of broken) await assert.rejects(decodeNotebook('bad', encodeNotebook(value)));
});

test('only personal notes and subfolders can hold files, including legacy local items', () => {
  for (const id of [undefined, null, '讲义', '题库', '记忆', '课堂', '聊天']) {
    assert.equal(isNoteFolder(id), false);
    assert.equal(personalFolder(id), '笔记');
  }
  assert.equal(personalFolder('local:child'), 'local:child');
  assert.deepEqual(saveLocations([{ id: 'local:x', name: '禁止', parent: '讲义' }]), [
    { id: '笔记', name: '笔记' },
  ]);
});

test('handouts and private notebooks stay separate for the current course', () => {
  const handout = { id: 'a', courseId: '108' },
    mine = { id: 'b', courseId: '108' };
  assert.deepEqual(
    splitCourseNotebooks('108', [handout, mine, { id: 'c', courseId: '103' }], ['b', 'c']),
    { handouts: [handout], notes: [mine] },
  );
});

test('only submissions for the current question after the reset, newest first', () => {
  const first = { problemId: 'q', id: 'a', kind: 'answer', createdAt: 2 };
  const last = { ...first, id: 'b', kind: 'submit', createdAt: 3 };
  const rows = [
    first,
    { ...first, kind: 'run' },
    last,
    { ...last, result: { event: 'answer_reset' } },
    { ...first, problemId: 'another' },
    { ...last, createdAt: 1 },
  ];
  assert.deepEqual(studentAnswers('q', rows, 1), [last, first]);
});

test('handout folders respect course visibility, legacy publications and draft precedence', () => {
  const folders = ['学生讲义', '老师讲义', '草稿'];
  assert.deepEqual(visibleHandoutFolders(true, false), folders);
  assert.deepEqual(visibleHandoutFolders(false, false), ['学生讲义']);
  assert.deepEqual(visibleHandoutFolders(false, true), folders.slice(0, 2));
  assert.equal(handoutFolder({}), '学生讲义');
  assert.equal(handoutFolder({ teacherHandout: true }), '老师讲义');
  assert.equal(handoutFolder({ draft: true, teacherHandout: true }), '草稿');
  for (const folder of folders) {
    assert.deepEqual(
      folderTrail(folder, []).map((part) => part.id),
      folder === '草稿' ? ['讲义', folder] : ['讲义'],
    );
  }
});

test('only student-facing folders carry sharing badges and mixed parents are distinguished', () => {
  for (const folder of ['讲义', '题库'])
    assert.equal(courseSharingHint(folder, true), '含共享内容');
  for (const folder of ['学生讲义', '题目'])
    assert.equal(courseSharingHint(folder, false), '课程共享');
  assert.equal(courseSharingHint('老师讲义', false), undefined);
  assert.equal(courseSharingHint('老师讲义', true), '课程共享');
  for (const folder of [
    '草稿',
    '笔记',
    '错题本',
    '记忆',
    '聊天',
    '课堂',
    '学生',
    '临时文件',
    'local:1',
  ])
    assert.equal(courseSharingHint(folder, true), undefined);
});

test('only notes accept folders and handouts accept individual imports', async () => {
  const { uploadDestination, fileLocations, noteDirectoryPath } =
    await import('../../apps/native/src/lib/course-files.ts');
  for (const target of [null, '记忆', '聊天', '题库', '课堂', '题目', '错题本']) {
    assert.equal(uploadDestination(target), null);
    assert.equal(isNoteFolder(target), false);
  }
  assert.equal(uploadDestination('讲义', true), '学生讲义');
  for (const target of ['学生讲义', '老师讲义', '草稿']) {
    assert.equal(uploadDestination(target, true), target);
    assert.equal(uploadDestination(target, false), null);
  }
  for (const target of ['笔记', 'local:123']) assert.equal(uploadDestination(target), target);
  assert.equal(isNoteFolder('讲义'), false);
  assert.deepEqual(
    fileLocations([]).map((row) => row.id),
    ['笔记'],
  );
  assert.deepEqual(
    fileLocations([], '讲义').map((row) => row.id),
    ['笔记', '讲义'],
  );
  assert.deepEqual(noteDirectoryPath('课件/第一周/笔记.md'), ['课件', '第一周']);
  for (const path of ['a.txt', '/folder/file', 'x/../a.md', 'x//b.md', 'x/ ./q.md'])
    assert.throws(() => noteDirectoryPath(path));
});

test('office file copies retain their extensions', () => {
  assert.equal(documentFilename('week 1.PPTX', 'slides'), 'week 1.pptx');
  assert.equal(copyFilename('week 1.pptx', ['week 1 副本.pptx'], 'slides'), 'week 1 副本 2.pptx');
});
test('clipboard prefers files, falls back to items and leaves text alone', async () => {
  const { clipboardFiles } = await import('../../apps/native/src/lib/clipboard-files.ts');
  const file = new File(['hello'], 'example.txt');
  const item = { kind: 'file', getAsFile: () => file };
  assert.deepEqual(clipboardFiles({ files: [file], items: [item] }), [file]);
  assert.deepEqual(clipboardFiles({ files: [], items: [{ kind: 'string' }, item] }), [file]);
  assert.deepEqual(clipboardFiles({ files: [], items: [{ kind: 'string' }] }), []);
});

test('attachment identity ignores name and timestamp but distinguishes same-size changes', async () => {
  const { fileDigest } = await import('../../apps/native/src/lib/file-digest.ts');
  const digest = async (text, name, lastModified) =>
    fileDigest(await new File([text], name, { lastModified }).arrayBuffer());
  const first = await digest('abc', 'notes.txt', 1);
  assert.equal(first, await digest('abc', 'copy.txt', 2));
  assert.notEqual(first, await digest('abd', 'notes.txt', 1));
});

test('Word save destinations respect handout permissions and nested personal folders', () => {
  const folders = [
    { id: 'local:a', name: '课堂', parent: '笔记' },
    { id: 'local:b', name: '练习', parent: 'local:a' },
  ];
  const personal = wordSaveLocations(folders, false);
  assert.deepEqual(
    personal.map((x) => x.name),
    ['笔记', '笔记 / 课堂', '笔记 / 课堂 / 练习'],
  );
  assert.deepEqual(
    wordSaveLocations(folders, true).map((x) => x.id),
    ['学生讲义', '草稿', '笔记', 'local:a', 'local:b'],
  );
});

test('Split workspace only lists file locations without changing the full course workspace', () => {
  for (const canBrowseStudents of [false, true]) {
    assert.deepEqual(courseRootFolders(canBrowseStudents, true), ['讲义', '笔记', '临时文件']);
    assert.ok(courseRootFolders(canBrowseStudents).includes('聊天'));
    assert.ok(courseRootFolders(canBrowseStudents).includes('记忆'));
  }
});

test('a stale directory snapshot immediately loses drafts and closed teacher files on role changes', () => {
  const rows = [
    { name: 'Week 1', folder: '讲义' },
    { name: 'Week 2', folder: '讲义', teacherHandout: true },
    { name: 'Week 3', folder: '讲义', draft: true },
    { name: 'Week 4', folder: '讲义', draft: true, teacherHandout: true },
    { name: 'Week 5', folder: '笔记' },
  ];
  const manager = projectDirectory(rows, '草稿', true, false);
  assert.equal(manager.managing, true);
  const owner = projectDirectory(rows, '讲义', true, false);
  assert.deepEqual(owner.handoutDirectories, ['草稿']);
  assert.deepEqual(matchingDocuments(owner, '', false), rows.slice(0, 2));
  assert.deepEqual(
    matchingDocuments(projectDirectory(rows, '学生讲义', false, true), '', false),
    rows.slice(0, 2),
  );
  assert.deepEqual(
    wordSaveLocations([], true).map((entry) => entry.name),
    ['讲义', '草稿', '笔记'],
  );
  assert.deepEqual(matchingDocuments(manager, '', false), rows.slice(2, 4));
  const reader = projectDirectory(rows, '草稿', false, true);
  assert.equal(reader.folder, '讲义');
  assert.equal(reader.managing, false);
  assert.deepEqual(matchingDocuments(reader, 'week', false), rows.slice(0, 2));
  const hidden = projectDirectory(rows, '老师讲义', false, false);
  assert.equal(hidden.folder, '讲义');
  assert.deepEqual(hidden.handoutDirectories, []);
  assert.deepEqual(hidden.saved, [rows[0], rows[4]]);
  assert.deepEqual(matchingDocuments(hidden, '', false), [rows[0]]);
  assert.deepEqual(matchingDocuments(hidden, 'week', false), [rows[0]]);
  const root = projectDirectory(rows, null, false, false);
  assert.deepEqual(matchingDocuments(root, 'week', false), hidden.saved);
  assert.deepEqual(matchingDocuments(root, 'week', true), hidden.saved);
});

test('file picker searches nested notes and shared handouts without exposing unrelated categories', () => {
  const rows = ['笔记', 'local:child', '讲义', '题库'].map((folder) => ({ name: 'ABC', folder }));
  const root = projectDirectory(rows, null, false, true);
  assert.deepEqual(matchingDocuments(root, '', false), []);
  assert.deepEqual(matchingDocuments(root, 'abc', false), rows);
  assert.deepEqual(matchingDocuments(root, 'abc', true), rows.slice(0, 3));
  assert.deepEqual(
    matchingDocuments(projectDirectory(rows, 'local:child', false, true), '', true),
    [rows[1]],
  );
});
