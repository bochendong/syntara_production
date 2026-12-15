import {
  compileManuscript,
  rebuildRequest,
  type RebuildRequest,
} from '../../../../lib/paper-rebuild';
import type { PaperRequest } from '../../../../lib/paper-plan';
import { writeParagraphs } from '../ai/workspace-word';
import { inspectLesson, prepareLesson } from './teaching-paper';
import { openWord, templateHandout } from './handout-template';
import { rich, type OrganizeOptions } from './handout-ai';
import { handoutRole } from './handout-layout';
import { editorialSource } from '../../../../lib/paper-editorial';

export async function rebuildLesson(
  file: File,
  course: string,
  ai: OrganizeOptions,
  request: (input: PaperRequest) => Promise<unknown>,
  language: RebuildRequest['language'],
  illustrate: boolean,
) {
  ai.signal.throwIfAborted();
  ai.progress('正在提取本讲的核心内容…');
  let rows = ai.origins;
  if (!rows) {
    const info = await inspectLesson({ file, book: { version: 1, items: [] } });
    const { body } = await openWord(file);
    rows = info.rows.flatMap(({ text, available }, i) => {
      if (!available || !text || body.children[i]?.querySelector('vanish,del,moveFrom')) return [];
      return [{ text, role: handoutRole(text, '', i === 0) }];
    });
  }
  // Exclude marked solutions. Keep full formula strings instead of the editor's short excerpts.
  if (rows.length > 600) throw Error('请将原稿按章节拆分后再重构。');
  const visible = editorialSource(rows);
  const paragraphs = rows.flatMap((row, i) =>
    visible.rows[i].role === 'private' || !row.text.trim() ? [] : [row.text],
  );
  const input = rebuildRequest.safeParse({ task: 'rebuild', language, paragraphs });
  if (!input.success) throw Error('请提供含可读正文的单讲材料，过长的原稿请按章节拆分。');
  ai.signal.throwIfAborted();
  ai.progress('AI 正在重写讲义，设计例题和推导…');
  const draft = compileManuscript(await request(input.data));
  ai.signal.throwIfAborted();
  return typesetManuscript(draft, file.name, course, ai, request, illustrate);
}

export async function typesetManuscript(
  draft: ReturnType<typeof compileManuscript>,
  name: string,
  course: string,
  ai: OrganizeOptions,
  request: (input: PaperRequest) => Promise<unknown>,
  illustrate: boolean,
) {
  const { rows, answers, plan } = draft;
  for (const a of answers)
    for (const text of a.answer.split('\n')) {
      if (!rich(document.createElement('p'), text))
        throw Error('教师解答中的公式无法排版，请重试。');
    }
  const data = await writeParagraphs(rows.map((r) => r.text).join('\n'));
  const clean = new File(
    [data],
    name.replace(/(?: · (?:AI 整理稿|排版稿))?\.(?:docx|pdf)$/i, '.docx'),
  );
  const built = await templateHandout(clean, course, 'template', rows, {
    ...ai,
    slides: true,
    separateTopics: true,
  });
  const file = new File([built], built.name.replace(/ · AI 整理稿\.docx$/, ' · AI 重构稿.docx'), {
    type: built.type,
  });
  ai.signal.throwIfAborted();
  const lesson = await prepareLesson(file, rows, {
    signal: ai.signal,
    progress: ai.progress,
    request,
    illustrate,
    authored: { plan, answers },
  });
  if (lesson.book.items.filter((i) => i.activity.kind === 'answer').length !== answers.length)
    throw Error('题目与教师解答未能一一对应，请重试。');
  return lesson;
}
