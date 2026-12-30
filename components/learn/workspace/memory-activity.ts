import {
  addMemoryActivity,
  dismissMemoryActivity,
  updateMemoryActivity,
  type MemoryActivityRecord,
} from '@/lib/store/memory-activity';
import type { TaskHistoryRecord } from '@/lib/store/task-history';

export function formatMemoryActivityTime(value: number) {
  return new Date(value).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function memoryActivityStatusLabel(
  status: MemoryActivityRecord['status'] | TaskHistoryRecord['status'],
) {
  if (
    status === 'detecting' ||
    status === 'writing_fact' ||
    status === 'writing_study_memory' ||
    status === 'indexing_source' ||
    status === 'needs_confirmation' ||
    status === 'running' ||
    status === 'queued' ||
    status === 'needs_attention'
  ) {
    return '理解中';
  }
  if (status === 'completed') return '已记住';
  if (status === 'failed') return '没记成';
  return '已跳过';
}

const INTERNAL_MEMORY_PROCESS_PATTERN =
  /用户先看到|后台|处理判断|写入和索引|独立任务|独立判断|正在覆盖当前任务|当前任务、卡点|教学动作|currentTask|stuckPoint|nextTeachingMove/i;

export function memoryActivityStudentTitle(title: string, description: string) {
  const raw = [title, description].join(' ').trim();
  if (INTERNAL_MEMORY_PROCESS_PATTERN.test(raw)) {
    return '我记录了这次互动里有用的学习线索';
  }
  if (
    /(考试|测验|quiz|test|midterm|final|ddl|deadline|due|作业|assignment|日程|calendar|syllabus|上课|office hour)/i.test(
      raw,
    )
  ) {
    return '课程安排已更新';
  }
  if (/(课程要求|笔记本要求|要求|格式|模板|rubric|marking|评分|规则|contract)/i.test(raw)) {
    return '课程要求已更新';
  }
  if (/(个人背景|背景|目标|专业|年级|学校|profile)/i.test(raw)) {
    return '个人背景已更新';
  }
  if (/(重要信息|事实|current fact|fact|记住.*信息)/i.test(raw)) {
    return '重要信息已更新';
  }
  if (/(对话摘要|conversation summary|摘要|总结)/i.test(raw)) {
    return '对话摘要已更新';
  }
  if (/进度|范围|checkpoint|学到的位置/i.test(raw)) return '学习进度已更新';
  if (/薄弱|不稳|不会|卡点|weak|错|mistake|stuck/i.test(raw)) return '薄弱点已更新';
  if (/掌握|会了|已通过|mastered|passed/i.test(raw)) return '掌握情况已更新';
  if (/下一步|怎么帮|教学动作|next/i.test(raw)) return '下一步学习建议已更新';
  if (/资料|索引|入库|source/i.test(raw)) return '资料理解已更新';
  if (/偏好|preference|喜欢|希望|习惯/i.test(raw)) return '学习偏好已更新';
  return title || '我更新了一条学习记忆';
}

export function memoryActivityStudentDescription(record: {
  title: string;
  description: string;
  status: MemoryActivityRecord['status'] | TaskHistoryRecord['status'];
  error?: string;
}) {
  if (record.status === 'failed') {
    return record.error || record.description || '这次没有写入成功，我会保留当前对话继续帮你。';
  }
  if (INTERNAL_MEMORY_PROCESS_PATTERN.test(record.description)) {
    return '我会把这次对话里有用的学习状态整理出来，之后回答时更接得上你的进度和卡点。';
  }
  if (record.description) return record.description;
  if (record.status === 'completed')
    return '这条记忆已经更新。之后我会用它判断你的进度、薄弱点和下一步学习安排。';
  return '平台正在判断这条信息会不会帮助之后的学习。';
}

export function platformMemoryChipLabel(chip: string) {
  if (chip === 'conversation') return '对话';
  if (chip === 'course') return '课程';
  if (chip === 'notebook') return '笔记本';
  if (chip === 'private') return '私有';
  if (chip === 'public') return '共享';
  if (chip === 'study_memory') return '学习记忆';
  if (chip === 'knowledge_index') return '资料理解';
  if (chip === 'structured_fact') return '事实';
  return chip;
}

type PlatformMemoryVisualTone =
  | 'schedule'
  | 'preference'
  | 'progress'
  | 'weakness'
  | 'mastery'
  | 'source'
  | 'next'
  | 'writing';

export const PLATFORM_MEMORY_SPHERES: Array<{
  tone: PlatformMemoryVisualTone;
  label: string;
  className: string;
}> = [
  { tone: 'progress', label: '进度', className: 'learn-memory-sphere-xl sphere-progress' },
  { tone: 'weakness', label: '薄弱点', className: 'learn-memory-sphere-md sphere-weakness' },
  { tone: 'mastery', label: '掌握', className: 'learn-memory-sphere-lg sphere-mastery' },
  { tone: 'schedule', label: '安排', className: 'learn-memory-sphere-sm sphere-schedule' },
  { tone: 'preference', label: '偏好', className: 'learn-memory-sphere-sm sphere-preference' },
  { tone: 'next', label: '下一步', className: 'learn-memory-sphere-lg sphere-next' },
  { tone: 'writing', label: '写入中', className: 'learn-memory-sphere-xs sphere-writing' },
  { tone: 'mastery', label: '稳定', className: 'learn-memory-sphere-sm sphere-mastery-alt' },
];

export function platformMemoryVisualTone(record: {
  title: string;
  description: string;
  chips: string[];
}) {
  const raw = [record.title, record.description, ...record.chips].join(' ');
  if (
    /(考试|测验|quiz|test|midterm|final|ddl|deadline|due|作业|assignment|日程|calendar|syllabus|上课|office hour|课程安排)/i.test(
      raw,
    )
  ) {
    return 'schedule';
  }
  if (/偏好|preference|喜欢|希望|习惯|学习偏好/i.test(raw)) return 'preference';
  if (/进度|范围|checkpoint|学到的位置|学习进度/i.test(raw)) return 'progress';
  if (/薄弱|不稳|不会|卡点|weak|错|mistake|stuck|薄弱点/i.test(raw)) {
    return 'weakness';
  }
  if (/掌握|会了|已通过|mastered|passed|掌握情况/i.test(raw)) return 'mastery';
  if (/下一步|怎么帮|教学动作|next|学习建议/i.test(raw)) return 'next';
  if (/资料|索引|入库|source|题目|讲义|资料理解/i.test(raw)) return 'source';
  return 'writing';
}

export function shouldShowPlatformMemoryRecord(record: TaskHistoryRecord) {
  if (record.source !== 'memory_activity') return false;
  if (record.kind !== 'study_memory' && record.kind !== 'structured_fact') return false;
  if (INTERNAL_MEMORY_PROCESS_PATTERN.test([record.title, record.description].join(' '))) {
    return false;
  }
  return true;
}

export function taskHistoryBelongsToCourse(record: TaskHistoryRecord, courseId: string | null) {
  if (record.courseId) return record.courseId === courseId;
  if (!record.contextPath) return true;
  try {
    const contextCourseId = new URL(record.contextPath, 'https://openmaic.local').searchParams.get(
      'courseId',
    );
    return !contextCourseId || contextCourseId === courseId;
  } catch {
    return true;
  }
}

export function isPlatformMemoryStatusMockRecord(record: TaskHistoryRecord) {
  return (
    record.sourceId.startsWith('platform-memory-status-mock-') ||
    record.sourceId.startsWith('live2d-memory-status-mock-')
  );
}

export function shouldCountPlatformMemoryActivity(activity: MemoryActivityRecord) {
  if (activity.layer !== 'study_memory' && activity.layer !== 'structured_fact') return false;
  if (INTERNAL_MEMORY_PROCESS_PATTERN.test([activity.title, activity.description].join(' '))) {
    return false;
  }
  return true;
}

export type PlatformMemoryStatusMockMode = 'off' | 'running' | 'flow';
export const PLATFORM_MEMORY_STATUS_MOCK_QUERY_PARAM = 'memoryStatusMock';

const PLATFORM_MEMORY_STATUS_MOCK_ACTIVITY_IDS = [
  'platform-memory-status-mock-schedule',
  'platform-memory-status-mock-preference',
  'platform-memory-status-mock-progress',
  'platform-memory-status-mock-weakness',
  'platform-memory-status-mock-mastery',
  'platform-memory-status-mock-source',
  'platform-memory-status-mock-next-step',
] as const;

export function platformMemoryStatusMockModeFromValue(
  value: string | null | undefined,
): PlatformMemoryStatusMockMode {
  if (value === 'running' || value === 'flow') return value;
  return 'off';
}

export function dismissPlatformMemoryStatusMockActivities() {
  for (const id of PLATFORM_MEMORY_STATUS_MOCK_ACTIVITY_IDS) {
    dismissMemoryActivity(id);
  }
}

export function showRunningPlatformMemoryStatusMock() {
  dismissPlatformMemoryStatusMockActivities();

  addMemoryActivity({
    id: 'platform-memory-status-mock-schedule',
    title: '课程安排已更新',
    description:
      '课程安排：你说 CSC108 下周五有 midterm。之后安排复习、小测和提醒时，我会围绕这个时间倒排。',
    status: 'completed',
    layer: 'study_memory',
    chips: ['课程安排', '考试'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-preference',
    title: '学习偏好已更新',
    description:
      '学习偏好：你更希望先看一个具体例子，再回到定义和规则。之后讲新概念时我会按这个顺序来。',
    status: 'completed',
    layer: 'structured_fact',
    chips: ['学习偏好'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-progress',
    title: '学习进度写入中',
    description: '学习进度：正在学习 03 循环，重点是 range、for、while 和嵌套循环。',
    status: 'writing_study_memory',
    layer: 'study_memory',
    chips: ['学习进度', 'CSC108'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-weakness',
    title: '薄弱点写入中',
    description:
      '薄弱点：循环边界和 range 的停止位置还不稳，尤其容易把最后一次循环是否执行判断错。',
    status: 'writing_study_memory',
    layer: 'study_memory',
    chips: ['薄弱点', '循环'],
  });
}

export function replayPlatformMemoryStatusMock() {
  dismissPlatformMemoryStatusMockActivities();

  addMemoryActivity({
    id: 'platform-memory-status-mock-schedule',
    title: '课程安排写入中',
    description: '课程安排：你说 CSC108 下周五有 midterm，我正在把它放进之后的复习规划里。',
    status: 'writing_study_memory',
    layer: 'study_memory',
    chips: ['课程安排', '考试'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-preference',
    title: '学习偏好写入中',
    description: '学习偏好：你更喜欢先看例子，再看定义。之后我会按这个顺序组织讲解。',
    status: 'writing_fact',
    layer: 'structured_fact',
    chips: ['学习偏好'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-progress',
    title: '学习进度写入中',
    description: '学习进度：正在学习 03 循环，范围包括 range、for、while 和嵌套循环。',
    status: 'writing_study_memory',
    layer: 'study_memory',
    chips: ['学习进度', 'CSC108'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-weakness',
    title: '薄弱点写入中',
    description: '薄弱点：循环边界和 range 的停止位置还不稳，需要用小题继续确认。',
    status: 'writing_study_memory',
    layer: 'study_memory',
    chips: ['薄弱点', '循环'],
  });
  addMemoryActivity({
    id: 'platform-memory-status-mock-source',
    title: '资料理解写入中',
    description: '资料理解：我正在把循环讲义和刚才的小测题整理成之后可以检索的课程依据。',
    status: 'indexing_source',
    layer: 'knowledge_index',
    chips: ['资料理解', '题目'],
  });

  return [
    window.setTimeout(() => {
      updateMemoryActivity('platform-memory-status-mock-schedule', {
        title: '课程安排已更新',
        status: 'completed',
        description:
          '课程安排：CSC108 下周五有 midterm。之后安排复习、小测和提醒时，我会围绕这个时间倒排。',
      });
    }, 700),
    window.setTimeout(() => {
      updateMemoryActivity('platform-memory-status-mock-preference', {
        title: '学习偏好已更新',
        status: 'completed',
        description:
          '学习偏好：你更喜欢先看例子，再看定义。之后讲新概念时我会先给一个可运行的小例子。',
      });
    }, 1200),
    window.setTimeout(() => {
      updateMemoryActivity('platform-memory-status-mock-progress', {
        title: '学习进度已更新',
        status: 'completed',
        description:
          '学习进度：你现在定位在 03 循环。下一轮复习会从 range、for、while 和嵌套循环接上。',
      });
    }, 1700),
    window.setTimeout(() => {
      addMemoryActivity({
        id: 'platform-memory-status-mock-mastery',
        title: '掌握情况已更新',
        description: '掌握情况：你已经能读懂简单 for 循环，并能说出循环变量每轮怎样变化。',
        status: 'completed',
        layer: 'study_memory',
        chips: ['掌握情况', '循环'],
      });
    }, 2300),
    window.setTimeout(() => {
      updateMemoryActivity('platform-memory-status-mock-weakness', {
        title: '薄弱点已更新',
        status: 'completed',
        description:
          '薄弱点：range 的停止位置和 while 的终止条件还不稳。下一步要用 2-3 道边界小题来补。',
      });
    }, 2800),
    window.setTimeout(() => {
      addMemoryActivity({
        id: 'platform-memory-status-mock-next-step',
        title: '下一步学习建议已更新',
        description:
          '下一步：先做一组循环边界判断题，再让你自己写一个带 accumulator 的 while 循环。',
        status: 'completed',
        layer: 'study_memory',
        chips: ['下一步', '练习'],
      });
    }, 3400),
    window.setTimeout(() => {
      updateMemoryActivity('platform-memory-status-mock-source', {
        title: '资料理解已更新',
        status: 'completed',
        description:
          '资料理解：循环讲义和小测题已经整理好。之后问到 range/for/while，我可以回到这些材料里找依据。',
      });
    }, 4100),
  ];
}
