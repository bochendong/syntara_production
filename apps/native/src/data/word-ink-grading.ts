import type { LocalProblem } from '../domain/models';
import type { InkSubmission } from '../components/problem-bank/word-ink-answer';
import type { NativeGradeRequest, NativeGradeResponse } from './platform-api-contracts';
import type { LocalGradeResult } from './local-problem-grading';
import { problemAiGradeRequest } from './problem-ai-grading';

export function wordInkRequest(
  problem: LocalProblem,
  question: string,
  ink: InkSubmission,
  language: string,
): NativeGradeRequest {
  if (problem.type === 'choice' || problem.type === 'code' || problem.type === 'multipart')
    throw new Error('此题不支持手写判分。');
  const images = [...ink.context, ...ink.images];
  if (!ink.images.length || images.length > 4) throw new Error('无法读取完整手写作答。');
  const grading = problem.grading;
  const request = problemAiGradeRequest(
    problem,
    ink.context.length
      ? '前 ' + ink.context.length + ' 张为原题，之后为学生作答截图，按顺序阅读。'
      : '请按顺序阅读学生的手写作答截图。',
  );
  const points = ink.points ?? problem.sourceMarks ?? request.points;
  const key =
    problem.type === 'table'
      ? { cells: grading.cells, scoring: grading.scoring }
      : problem.type === 'fill_blank'
        ? { blanks: grading.blanks, variants: grading.answerVariants }
        : { acceptedForms: grading.acceptedForms };
  const reference = [request.referenceAnswer, JSON.stringify(key)]
    .filter((s) => s && s !== '{}')
    .join('\n');
  const instructions = [
    '手写作答。题面满分 ' +
      points +
      ' 分，请按原分值给出分项评语，再将总分按比例换算为 0–100 的整数。',
    '逐步检查证明与计算，允许等价解法。填空按空、表格按行列、绘图按图中关系分别判分。预印内容不算学生答案。',
    '忽略划掉的草稿。关键笔迹辨认不清、题目或依据不足时返回 readable=false，留待复核。仅对学生的作答截图定位批注。',
    request.commentPrompt,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    ...request,
    question: question.trim() || request.question,
    language,
    points: 100,
    referenceAnswer: reference || undefined,
    commentPrompt: instructions,
    images,
    inkPages: ink.images.length,
  };
}

export async function assessWordInk(
  problem: LocalProblem,
  question: string,
  ink: InkSubmission,
  language: string,
  submit?: (request: NativeGradeRequest) => Promise<NativeGradeResponse>,
): Promise<LocalGradeResult & { annotations?: NativeGradeResponse['annotations'] }> {
  const pending = { status: 'pending', score: null, autoGraded: false } as const;
  if (!submit) return { ...pending, feedback: '手写作答已暂存，预览模式不在线批改。' };
  try {
    const request = wordInkRequest(problem, question, ink, language);
    const result = await submit(request);
    const score = result.score / request.points;
    return {
      status: score === 1 ? 'passed' : score > 0 ? 'partial' : 'failed',
      score,
      feedback: result.comment,
      autoGraded: true,
      annotations: result.annotations,
    };
  } catch (error) {
    return {
      ...pending,
      feedback:
        '手写作答已保存，待复核。' +
        (error instanceof Error ? error.message : '暂时无法完成批改。'),
    };
  }
}
