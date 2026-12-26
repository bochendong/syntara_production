import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const {
  extractSyllabusSchedule,
  inferScheduleKind,
  isLocalCourseEventKind,
  mergeCourseEvents,
  newSyllabusEvents,
  parsedSyllabusMarkdown,
  parsedSyllabusSchedule,
  parseStoredSchedule,
  scheduleLabels,
  scheduleStorageKey,
} = await jiti.import('../../apps/native/src/lib/course-schedule.ts');
const { legacyProgressCount } = await jiti.import(
  '../../apps/native/src/lib/notebook-translations.ts',
);
const { calendarProposal, memoryProposal, isWorkspaceWrite } = await jiti.import(
  '../../apps/native/src/ai/learning-proposals.ts',
);

test('learning and research calendars use the same six stored kinds and editor order', () => {
  const kinds = ['assignment', 'exam', 'progress', 'tutorial', 'holiday', 'other'];
  for (const research of [false, true])
    assert.deepEqual(Object.keys(scheduleLabels(research)), kinds);
  assert.deepEqual(Object.values(scheduleLabels(true)), [
    'DDL',
    '会议',
    '进展',
    '论文阅读',
    '暂停',
    '事项',
  ]);
  assert.deepEqual(Object.values(scheduleLabels(false)), [
    '作业',
    '考试',
    '进度',
    'Tutorial',
    '假期',
    '事项',
  ]);
  assert.ok(kinds.every(isLocalCourseEventKind));
  assert.ok(!isLocalCourseEventKind('toString'));
  assert.deepEqual(
    ['论文截止', 'Final exam', 'Week 1', '辅导', 'no lecture', '其他'].map(inferScheduleKind),
    kinds,
  );
});

test('legacy schedules are scoped to the selected course and malformed entries are ignored', () => {
  assert.equal(scheduleStorageKey('math'), 'syntara.native.course.math.schedule');
  const raw = JSON.stringify([
    null,
    { id: 'bad' },
    {
      id: 'b',
      courseId: 'other',
      title: '期中考试',
      date: '2026-10-21',
      kind: 'invalid',
      createdAt: 7,
    },
    { id: 'a', title: '作业', date: '2026-10-01', source: 'syllabus', kind: 'other' },
  ]);
  const rows = parseStoredSchedule(raw, 'math');
  assert.deepEqual(
    rows.map((e) => [e.id, e.courseId, e.kind, e.source]),
    [
      ['a', 'math', 'other', 'syllabus'],
      ['b', 'math', 'exam', 'manual'],
    ],
  );
  assert.equal(rows[1].updatedAt, 7);
  for (const invalid of ['{', '{}', 'null'])
    assert.deepEqual(parseStoredSchedule(invalid, 'math'), []);
});

test('syllabus dates stay local, skip impossible dates, and deduplicate within or across files', () => {
  const events = extractSyllabusSchedule(
    '2028-02-29: Midterm\r\n2028/2/29 MIDTERM\n2027-02-29 Quiz\n12/31 论文截止',
    'math',
  );
  assert.deepEqual(
    events.map((e) => [e.date, e.kind]),
    [
      ['2028-02-29', 'exam'],
      [new Date().getFullYear() + '-12-31', 'assignment'],
    ],
  );
  assert.equal(events[0].title, 'Midterm');
  assert.deepEqual(
    newSyllabusEvents([{ ...events[0], title: 'MIDTERM' }], [...events, ...events]),
    [events[1]],
  );
  const many = Array.from({ length: 90 }, (_, i) => '2028-05-01 Quiz ' + i).join('\n');
  assert.equal(extractSyllabusSchedule(many, 'math').length, 80);
});

test('parsed syllabus keeps supplied Markdown, or escapes table cells and preserves evidence', () => {
  const parsed = {
    sourceMarkdown: '',
    events: [
      {
        title: 'A|B',
        date: '2027-01-02',
        kind: 'other',
        rawText: 'A',
        sourceColumn: 'B',
        confidence: 0.756,
      },
    ],
  };
  assert.ok(parsedSyllabusMarkdown('plan', parsed).includes('A\\|B'));
  assert.equal(
    parsedSyllabusMarkdown('plan', { ...parsed, sourceMarkdown: ' # original ' }),
    '# original',
  );
  const [item] = parsedSyllabusSchedule(parsed, 'math');
  assert.equal(item.note, '原文：A\n来源：B\n识别置信度：76%');
  assert.equal(item.courseId, 'math');
  assert.equal(item.source, 'syllabus');
});

test('schedule changes replace by ID, remove inactive entries and preserve deterministic order', () => {
  const item = { id: 'one', status: 'active', date: '2027-01-03', createdAt: 2 };
  const moved = { ...item, date: '2027-01-01' };
  const current = [item, { ...item, id: 'old' }];
  const result = mergeCourseEvents(current, [
    moved,
    { ...item, id: 'old', status: 'cancelled' },
    { ...moved, id: 'two' },
    { ...moved, id: 'first', createdAt: 1 },
  ]);
  assert.deepEqual(
    result.map((e) => e.id),
    ['first', 'one', 'two'],
  );
  assert.equal(current[0].date, '2027-01-03');
  assert.equal(current.length, 2);
});

test('legacy progress distinguishes indexes from percentages and handles empty courses', () => {
  assert.equal(legacyProgressCount('50', 0), 0);
  assert.equal(legacyProgressCount('2', 5), 3);
  assert.equal(legacyProgressCount('50', 5), 3);
  assert.equal(legacyProgressCount('101', 5), 5);
  assert.equal(legacyProgressCount('4', 5), 5);
  assert.equal(legacyProgressCount('invalid', 5), 1);
});

test('proposed writes and read-only actions stay distinct', () => {
  for (const kind of [
    'calendar.propose_add',
    'calendar.propose_update',
    'calendar.propose_delete',
    'memory.propose_write',
    'note.propose_write',
    'workspace.propose_edit',
    'workspace.propose_move',
  ])
    assert.equal(isWorkspaceWrite(kind), true, kind);
  for (const kind of [
    'memory.search',
    'calendar.search',
    'calendar.start_recent',
    'practice.propose_generation',
  ])
    assert.equal(isWorkspaceWrite(kind), false, kind);
});

test('calendar proposals support nested and legacy fields and never delete across courses', () => {
  const action = {
    kind: 'calendar.propose_add',
    id: 'p',
    label: '期中',
    payload: { event: { eventDate: '2027-03-05', eventId: 'one', kind: 'exam' } },
  };
  const { event } = calendarProposal('math', [], 'm', action);
  assert.equal(event.id, 'native-course-event:math:ai-proposal:one');
  assert.equal(event.title, '期中');
  assert.equal(event.date, '2027-03-05');
  const edit = {
    ...action,
    kind: 'calendar.propose_update',
    payload: { scheduledDate: '2027-03-12', id: 'one' },
  };
  const updated = calendarProposal('math', [event], 'm', edit).event;
  assert.equal(updated.id, event.id);
  assert.equal(updated.createdAt, event.createdAt);
  assert.equal(updated.date, '2027-03-12');
  const remove = { kind: 'calendar.propose_delete', payload: { id: 'one' } };
  assert.equal(calendarProposal('math', [event], 'm', remove).event, event);
  assert.throws(() => calendarProposal('physics', [event], 'm', remove), /找不到/);
  assert.throws(
    () => calendarProposal('math', [event], 'm', { ...action, payload: {} }),
    /缺少日期/,
  );
  assert.throws(
    () => calendarProposal('math', [event], 'm', { ...remove, payload: {} }),
    /缺少明确/,
  );
});

test('memory updates keep each chat separate, retain references and reject unavailable notebooks', () => {
  const workspace = { course: { id: 'math' }, notebooks: [{ id: 'note' }], memories: [] };
  const action = {
    kind: 'memory.propose_write',
    label: '集合',
    payload: {
      memory: {
        notebookId: 'note',
        content: ' 并集 ',
        sourceReferences: ['concept:sets', 'section:1'],
      },
    },
  };
  const initial = memoryProposal(workspace, 'chat1', action).memory;
  assert.equal(initial.text, '并集');
  workspace.memories.push(initial);
  const next = {
    ...action,
    payload: { ...action.payload.memory, sourceReferences: ['concept:sets', 'section:2'] },
  };
  const updated = memoryProposal(workspace, 'chat1', next);
  assert.equal(updated.existingId, initial.id);
  assert.deepEqual(updated.memory.sourceReferences, ['concept:sets', 'section:1', 'section:2']);
  const other = memoryProposal(workspace, 'chat2', {
    ...next,
    payload: { ...next.payload, id: initial.id },
  });
  assert.notEqual(other.memory.id, initial.id);
  assert.equal(other.memory.conversationId, 'chat2');
  assert.ok(other.memory.sourceReferences.includes('memory:' + initial.id));
  assert.throws(() => memoryProposal({ ...workspace, notebooks: [] }, 'chat1', action), /不可用/);
});
