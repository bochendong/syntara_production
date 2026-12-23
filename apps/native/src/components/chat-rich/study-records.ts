import { readActivity } from './activity-data';
import { parseQuiz, quizQuestionText } from './chat-quiz';
import type { splitSegments } from './chat-segments';

type Segment = ReturnType<typeof splitSegments>[number];
export type StudyInfo = {
  title: string;
  category: string;
  content: string;
  paper?: boolean;
  points?: number;
};

// Export readable questions rather than the model's raw activity schema or hidden keys.
export function describeStudy(segment: Segment): StudyInfo | null {
  switch (segment.kind) {
    case 'activity': {
      const activity = readActivity(segment.body);
      if (!activity) return null;
      const { kind, title, category } = activity;
      try {
        const data = JSON.parse(segment.body);
        if (kind === 'ink')
          return {
            category,
            title,
            paper: true,
            content: data.question.trim(),
            points:
              Number.isInteger(data.points) && data.points > 0 && data.points <= 100
                ? data.points
                : undefined,
          };
        const lines = [data.question, data.problem, data.code, data.text, data.expression].filter(
          (s) => typeof s === 'string',
        );
        if (kind === 'flashcards' || kind === 'match')
          for (const pair of data.cards ?? data.pairs ?? []) lines.push(pair.join(' — '));
        if (kind === 'order') lines.push('参考顺序', ...data.steps);
        if (kind === 'table')
          lines.push(data.headers.join('  '), ...data.rows.map((row: number[]) => row.join('  ')));
        if (kind === 'map')
          for (const node of data.nodes) lines.push(node.label + ' · ' + node.detail);
        if (kind === 'experiment')
          lines.push(data.mode === 'coin' ? '硬币正面概率 ' + data.p : '公平骰子');
        if (kind === 'structure')
          lines.push(data.mode + ' [' + data.values.join(', ') + ']', data.ops.join(' → '));
        if (kind === 'plot')
          lines.push(
            data.fn +
              ' · a = ' +
              data.a +
              '，b = ' +
              data.b +
              (data.c == null ? '' : '，c = ' + data.c),
          );
        return { category, title, content: lines.join('\n').slice(0, 14000) };
      } catch {
        return null;
      }
    }
    case 'quiz': {
      const questions = parseQuiz(segment.body);
      return questions
        ? {
            category: '小测',
            title: questions.length + ' 题互动小测',
            content: questions.map((q, i) => i + 1 + '. ' + quizQuestionText(q)).join('\n\n'),
          }
        : null;
    }
    case 'selection':
      return {
        category: '算法演示',
        title: '选择排序',
        content: segment.example.values.join(', '),
      };
    case 'trace':
      return {
        category: '逐步演示',
        title: segment.title || '分步追踪',
        content: segment.lines.join('\n'),
      };
    case 'code':
      return /^(py|python3?)$/i.test(segment.language) && segment.code.trim()
        ? {
            category: 'Python',
            title: segment.code.trim().split('\n')[0].slice(0, 65),
            content: segment.code,
          }
        : null;
    default:
      return null;
  }
}

export function studyText(info: StudyInfo, summary: string, sources: string[]) {
  return [
    info.title,
    sources.length ? '资料来源 · ' + sources.join('、') : '',
    info.content,
    summary ? '我的操作与作答\n' + summary : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
