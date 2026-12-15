import { parseExercise } from '../components/chat-rich/exercise-logic';
import { visualModel, evaluatePlot, type Plot } from '../components/chat-rich/visual-models';
import type { TeachingActivity, Graph } from '../../../../lib/teaching-activity';
export type { TeachingActivity, Graph, ActivityBook } from '../../../../lib/teaching-activity';
export {
  readBook,
  publicBook,
  stepIndex,
  activitySchema,
  bookSchema,
} from '../../../../lib/teaching-activity';

export function graph(
  prompt: string,
  plot: Plot = { kind: 'plot', fn: 'quadratic', a: 2, b: 0, c: 0 },
): Graph {
  const normal = plot.fn === 'normal';
  return {
    ...plot,
    prompt,
    min: normal ? -10 : -2,
    max: normal ? 10 : 3,
    bottom: normal ? 0 : -2,
    top: normal ? 2.2 : 10,
    point: normal ? plot.a : 1,
    h: 0.5,
    step: 0.1,
  };
}
export function fromChat(
  kind: string,
  title: string,
  data: Record<string, unknown>,
): TeachingActivity | undefined {
  const visual = visualModel(kind, data);
  if (visual?.kind === 'plot') return graph(title, visual);
  const model = parseExercise(kind, data);
  if (model?.kind === 'derive')
    return {
      kind: 'steps',
      prompt: model.problem,
      initial: 1,
      steps: model.steps.map((s) => {
        const value = s.answer.split('|')[0].trim();
        return (value.includes('$') ? value : '$' + value + '$') + (s.why ? ' ' + s.why : '');
      }),
    };
  if (model?.kind === 'predict')
    return {
      kind: 'answer',
      prompt: title + '\n' + model.code,
      access: 'teacher',
      lines: 2,
      answer: model.answer.split('|')[0] + '\n' + model.why,
    };
}
export const round = (n: number) => Number(n.toFixed(6));
export function slopes(p: Plot, x: number, h: number) {
  const y = evaluatePlot(p, x);
  const tangent =
    p.fn === 'quadratic'
      ? 2 * p.a * x + p.b
      : p.fn === 'linear'
        ? p.a
        : p.fn === 'sine'
          ? p.a * p.b * Math.cos(p.b * x)
          : (-(x - p.a) * y) / (p.b * p.b);
  return { y, tangent, secant: h === 0 ? null : (evaluatePlot(p, x + h) - y) / h };
}
export function values(g: Graph, x: number, h: number) {
  const { tangent, secant } = slopes(g, x, h);
  return (
    'a = ' +
    round(x) +
    '　h = ' +
    round(h) +
    '　切线斜率 ' +
    round(tangent) +
    '　' +
    (secant === null
      ? 'h 为 0，割线斜率无定义'
      : x + h < g.min || x + h > g.max
        ? '第二点超出定义域'
        : '割线斜率 ' + round(secant))
  );
}
export function expression(g: Graph) {
  const signed = (x: number) => (x < 0 ? String(x) : '+' + x);
  return (
    '$f(x)=' +
    (g.fn === 'normal'
      ? '\\frac{1}{' +
        g.b +
        '\\sqrt{2\\pi}}e^{-\\frac12(\\frac{x' +
        signed(-g.a) +
        '}{' +
        g.b +
        '})^2}'
      : g.fn === 'sine'
        ? g.a + '\\sin(' + g.b + 'x)' + signed(g.c)
        : g.fn === 'linear'
          ? g.a + 'x' + signed(g.b)
          : g.a + 'x^2' + (g.b ? signed(g.b) + 'x' : '') + (g.c ? signed(g.c) : '')) +
    '$'
  );
}
