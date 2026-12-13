export const questionFile = '近 7 天提问';
export const questionPath = 'students:week' as const;
export const questionLimit = 120;
export type StudentQuestions = {
  questions: { id: string; text: string; date: string }[];
  sampled: boolean;
};
export type StudentThreads = {
  threads: { id: string; title: string; date: string }[];
  more: boolean;
};
export type StudentTranscript = {
  title: string;
  messages: { role: 'user' | 'assistant'; text: string; date: string }[];
  more: boolean;
};
export type StudentChatPage = StudentThreads | StudentTranscript;

// UI, file attachments and read_workspace share the same numbered source.
export function questionRows(data: StudentQuestions, query = '') {
  const term = query.trim().normalize('NFKC').toLowerCase();
  return data.questions.flatMap(({ id, text, date }, index) =>
    !term || text.normalize('NFKC').toLowerCase().includes(term)
      ? [{ id, number: index + 1, date: date.slice(0, 10), text }]
      : [],
  );
}

export function questionText(data: StudentQuestions, query = '') {
  const rows = questionRows(data, query);
  return [
    questionFile + ' · 本课程 · 按时间倒序 · UTC',
    (data.sampled ? '仅取最近 ' : '共 ') +
      data.questions.length +
      ' 条提问，长文为节选。' +
      (query.trim() ? '其中匹配 ' + rows.length + ' 条。' : ''),
    ...rows.map((row) => `${row.number}. [${row.date}] ${row.text}`),
  ].join('\n\n');
}
export function transcriptText(page: StudentTranscript) {
  return [
    page.title,
    ...(page.more ? ['本页为对话节选，还有更早的消息。'] : []),
    ...page.messages.map(
      (m) => (m.role === 'user' ? '学生' : 'Agent') + ' · ' + m.date + '\n' + m.text,
    ),
  ].join('\n\n');
}
