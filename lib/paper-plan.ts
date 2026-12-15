import { rebuildRequest } from './paper-rebuild';
import { editorialRequest } from './paper-editorial';
import { z } from 'zod';
import { makeRequest } from './paper-build';
import { inventRequest } from './paper-invent';
import { designRequest } from './paper-design';
import { activitySchema, type Graph, type TeachingActivity } from './teaching-activity';

// The model describes a teaching change. It has no file handles or publication tools.
export const changeRequest = z
  .object({
    instruction: z.string().trim().min(1).max(1200),
    selection: z.string().max(6000),
    current: activitySchema.nullable(),
    rewrite: z.boolean().optional(),
    previousText: z.string().max(3000).optional(),
  })
  .strict();
export const paperRequest = z.union([
  changeRequest,
  designRequest,
  inventRequest,
  makeRequest,
  editorialRequest,
  rebuildRequest,
]);
export type PaperRequest = z.infer<typeof paperRequest>;
export const paperPlan = z
  .object({
    operation: z.enum(['train', 'timing', 'steps', 'space', 'explain', 'rewrite', 'unsupported']),
    summary: z.string().min(1).max(500),
    text: z.string().max(3000),
    steps: z.array(z.string().min(1).max(1600)).max(16),
    lines: z.number().int().min(0).max(10),
    pace: z.enum(['keep', 'slow', 'normal', 'fast']),
    hold: z.number().int().min(0).max(10),
  })
  .strict();
export type PaperPlan = z.infer<typeof paperPlan>;

export const trainPrompt = '火车从静止出发，$t$ 秒内驶过 $s(t)=2t^2$ 米。第 2 秒末的速度是多少？';
export function trainGraph(pace: 'slow' | 'normal' | 'fast' = 'normal', hold = 3): Graph {
  return {
    kind: 'plot',
    fn: 'quadratic',
    a: 2,
    b: 0,
    c: 0,
    min: 0,
    max: 3,
    bottom: 0,
    top: 20,
    point: 2,
    h: 0,
    step: 0.01,
    prompt: trainPrompt,
    motion: { template: 'train.v1', pace, hold },
  };
}

export function proposeActivity(raw: unknown, current: TeachingActivity | null): TeachingActivity {
  const p = paperPlan.parse(raw);
  if (p.operation === 'unsupported') throw Error(p.summary);
  if (p.operation === 'space' && current?.kind === 'answer') return { ...current, lines: p.lines };
  if (current?.kind === 'answer') throw Error('为保护解答，仅支持调整这道题的作答留白。');
  if (p.operation === 'timing' && current?.kind === 'plot' && current.motion) {
    return {
      ...current,
      motion: {
        ...current.motion,
        pace: p.pace === 'keep' ? current.motion.pace : p.pace,
        hold: p.hold || current.motion.hold,
      },
    };
  }
  if (p.operation === 'train' && !current)
    return trainGraph(p.pace === 'keep' ? 'normal' : p.pace, p.hold || 3);
  if (p.operation === 'steps' && (!current || current.kind === 'steps') && p.steps.length)
    return activitySchema.parse({ kind: 'steps', prompt: p.text, steps: p.steps, initial: 1 });
  if (p.operation === 'explain' && !current && p.text.trim())
    return { kind: 'steps', prompt: '', steps: [p.text], initial: 1 };
  throw Error('这项建议与当前位置不匹配。请改选新增互动或修改请求。');
}
