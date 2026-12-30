import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const repositoryRoot = process.cwd();
const read = (path) => readFileSync(resolve(repositoryRoot, path), 'utf8');

const types = read('lib/types/chat.ts');
const loop = read('lib/chat/run-course-side-chat-loop.ts');
const agent = read('features/chat/server/teacher-course-agent.ts');
const learn = read('components/learn/learn-page-client.tsx');
const header = read('components/learn/workspace/course-chat-header.tsx');
const activities = read('components/learn/workspace/use-calendar-activities.ts');
const send = read('components/learn/workspace/use-send-message.ts');
const actions = read('components/learn/workspace/use-learning-actions.ts');
const calendar = read('components/learn/workspace/calendar.ts');
const context = read('features/chat/server/course-context-compression.ts');
const toolSchemas = read('lib/orchestration/tool-schemas.ts');
const semanticRouter = read('features/learn-core/server/schemas.ts');
const statelessChat = read('features/chat/server/stateless-chat.ts');
const clientCalendarActions = read('features/learn-core/client-calendar-actions.ts');

const courseChatActions = toolSchemas.match(
  /COURSE_CHAT_LEARNING_ACTIONS\s*=\s*\[([\s\S]*?)\]\s*as const/,
)?.[1];
const generatedLearnActions = semanticRouter.match(
  /generatedLearnActionKindSchema\s*=\s*z\.enum\(\[([\s\S]*?)\]\)/,
)?.[1];

assert.ok(courseChatActions, 'missing course-chat action registry');
assert.ok(generatedLearnActions, 'missing generated /learn action registry');
for (const activeActions of [courseChatActions, generatedLearnActions]) {
  assert.doesNotMatch(activeActions, /'web\.search'/);
  assert.doesNotMatch(activeActions, /'learner_progress\.request_confirmation'/);
  assert.doesNotMatch(activeActions, /'practice\.propose_generation'/);
  assert.doesNotMatch(activeActions, /'image\.propose_generation'/);
}

const calendarReadToolBlock = agent.match(
  /const calendarReadTools = \{([\s\S]*?)\n  \};\n  const calendarMutationTools/,
)?.[1];
const calendarMutationToolBlock = agent.match(
  /const calendarMutationTools = \{([\s\S]*?)\n  \};\n  const learningReadTools/,
)?.[1];
assert.ok(calendarReadToolBlock, 'missing shared calendar read tool registry');
assert.ok(calendarMutationToolBlock, 'missing student calendar mutation proposal registry');
assert.deepEqual(
  [calendarReadToolBlock, calendarMutationToolBlock].flatMap((block) =>
    [...block.matchAll(/^    ([a-z_]+): tool\(/gm)].map((match) => match[1]),
  ),
  ['list_calendar_events', 'propose_calendar_change'],
);

assert.match(types, /CourseChatTeachingMode = 'reply' \| 'guided'/);
assert.match(types, /type: 'context_usage'/);
assert.match(loop, /teachingMode: teachingMode === 'guided' \? 'guided' : 'reply'/);
assert.match(loop, /case 'context_usage'/);

assert.match(agent, /本轮教学方式：引导模式/);
assert.match(agent, /不要在第一步直接给出完整答案/);
assert.match(agent, /一次只给一个关键提示/);
assert.match(agent, /本轮教学方式：回复模式/);
assert.match(agent, /type: 'context_usage'/);
assert.match(agent, /openai\.tools\.webSearch\(/);
assert.match(agent, /externalWebAccess: true/);
assert.match(agent, /await result\.sources/);
assert.match(agent, /list_calendar_events: tool\(/);
assert.match(agent, /propose_calendar_change: tool\(/);
assert.doesNotMatch(agent, /create_calendar_event: tool\(/);
assert.doesNotMatch(agent, /update_calendar_event: tool\(/);
assert.doesNotMatch(agent, /delete_calendar_event: tool\(/);
assert.match(agent, /calendarProposalActionName\(proposal\.operation\)/);
assert.match(agent, /type: 'action'/);
assert.match(agent, /totalActions: calendarProposalEmitted \? 1 : 0/);
assert.match(statelessChat, /usesNativeCourseAgent\(parsedBody\)/);
assert.match(clientCalendarActions, /kind: validEventKind\(item\.kind\) \|\| 'progress'/);
assert.match(clientCalendarActions, /const hasStartUpdate =/);
assert.match(
  calendar,
  /if \(before\.start !== after\.start\) patch\.start = after\.start \?\? null/,
);
assert.match(context, /contextTokenBudget: COURSE_CONTEXT_TOKEN_BUDGET/);

assert.match(header, /data-testid="learn-context-window-usage"/);
assert.match(header, /data-testid="learn-teaching-mode-trigger"/);
assert.match(header, /data-testid="learn-teaching-mode-reply"/);
assert.match(header, /data-testid="learn-teaching-mode-guided"/);
assert.match(header, /data-testid="learn-response-strength-trigger"/);
assert.doesNotMatch(
  header,
  /\{isStudentCourseChat \? \(\s*<DropdownMenu>[\s\S]{0,1600}data-testid="learn-response-strength-trigger"/,
);
assert.match(activities, /teachingMode: chatTeachingMode/);
assert.match(send, /teachingMode: chatProblem[\s\S]{0,150}: chatTeachingMode,/);
assert.match(send, /responseStrength: chatResponseStrength/);
assert.match(send, /setChatContextUsageState\(\{ key: turnStoreKey, usage \}\)/);
for (const source of [learn, header, activities, actions, send]) {
  assert.doesNotMatch(source, /if \(action\.kind === 'web\.search'\)/);
  assert.doesNotMatch(source, /'\/api\/web-search'/);
}

console.log('course chat teaching-mode contracts: ok');
