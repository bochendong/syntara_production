import { readProblemMemoryDiagram } from '../../../../lib/problem-bank/memory-diagram';
import { readAnswerSize, type WordAnswerSize } from '../../../../lib/word-answer-size';
import type { LocalProblem } from '../domain/models';
import type { LocalProblemPart } from './multipart-problem';

// Legacy banks and embedded practice maps have no teacher-selected frame.
// Plan from the actual control after transcription/splitting. Never consult
// private solutions: a student without a key must get the same writing space.
export function bankAnswerSize(problem: LocalProblem, part?: LocalProblemPart): WordAnswerSize {
  const content = part?.content ?? problem.publicContent;
  const preset = readAnswerSize(content.handoutAnswerSize, problem.publicContent.handoutAnswerSize);
  if (preset) return preset;
  const kind = part?.type ?? problem.type;
  const prompt = typeof content.stem === 'string' ? content.stem : '';
  if (kind === 'fill_blank') {
    // A fixed reference replaces the legacy illustration. Only its code
    // fields need space below it. A live board owns the remaining page.
    const model = readProblemMemoryDiagram(content);
    if (model ? model.editable : content.blankLayout === 'figure') return 'auto';
  }
  if (kind === 'choice' || kind === 'fill_blank') {
    // A selected option or a typed value may only be the first part of the work.
    const directions =
      kind === 'fill_blank' && typeof content.stemTemplate === 'string'
        ? prompt + '\n' + content.stemTemplate
        : prompt;
    if (
      /(?:画出|绘制|作图|画图|\bsketch (?:the|a|an|your)\b|\bdraw (?:the|a|an|your) (?:diagram|graph|curve)\b)/i.test(
        directions,
      )
    )
      return 'large';
    if (
      /(?:并解释理由|并说明理由|\b(?:explain|justify) your (?:choice|answer)\b)/i.test(directions)
    )
      return 'medium';
  }
  if (kind === 'choice') return 'small';
  if (kind === 'fill_blank') {
    if (content.handoutRequireReason || content.handoutReasonOption) return 'medium';
    // The actual grid, including its longest review, sets its own minimum.
    return 'small';
  }
  if (kind === 'table') return content.tablePracticeMode ? 'large' : 'small';
  if (kind === 'code') {
    const starter = typeof content.starterCode === 'string' ? content.starterCode : '';
    return starter.split('\n').length > 15 ? 'auto' : 'large';
  }
  if (content.racketAnswer) return 'large';

  if (
    kind === 'proof' ||
    /证明|完整推导|推导每|逐行推导|\b(?:prove|justify rigorously|show that)\b/i.test(prompt)
  )
    return 'large';
  if (
    /(?:画出|画图|绘制|作图|画一|画树|示意图|真值表|\b(?:draw|sketch|truth table|tree diagram)\b)/i.test(
      prompt,
    )
  )
    return 'large';
  if (kind === 'calculation') return 'medium';
  if (
    /(?:只写结果|只写答案|只填|一句话回答|(?:请|只需)?写一句(?:话|通知|短句)|\b(?:one (?:word|sentence)|answer only|no explanation (?:is )?(?:required|needed))\b)/i.test(
      prompt,
    )
  )
    return 'small';
  if (
    /(?:(?:做|制作|列出|绘制)(?:一张)?[^。，\n]{0,8}表格|写出函数|完整代码|\b(?:implement|write (?:a|the) (?:function|method)|construct a table)\b)/i.test(
      prompt,
    )
  )
    return 'large';
  return 'medium';
}

// Source labels carry useful distinctions lost when the renderer converts
// a printed exercise to a generic short_answer. Controls always take priority.
export function mappedAnswerSize(problem: LocalProblem, subject?: string): WordAnswerSize {
  const { title, type, publicContent: content } = problem;
  const preset = readAnswerSize(content.handoutAnswerSize);
  if (preset) return preset;
  if (type !== 'short_answer' && type !== 'proof') return bankAnswerSize(problem);
  const text = String(content.stem ?? '');
  if (subject === 'PHL245') {
    if (title === '符号化练习')
      return /分别|下列|下述|每句|各句|以下|[（(]a[）)]/i.test(text) ? 'medium' : 'small';
    if (/直接推导|导致矛盾的两行/.test(text) && !/完整推导|嵌套/.test(text)) return 'medium';
    if (/嵌套|子证明|子推导/.test(text)) return 'auto';
  }
  if (
    /证明|推导|作图/.test(title) ||
    /分部积分|换元积分|部分分式|improper integral|integration by parts/i.test(text)
  )
    return 'large';
  // An unrecovered figure is not evidence that a short answer will suffice.
  if (text === title && type === 'short_answer') return 'large';
  return bankAnswerSize(problem);
}
