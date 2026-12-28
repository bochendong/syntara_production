import type { LessonExercise, LessonRow } from './handout-exam';

type Decision = {
  question: string;
  key: string;
  labels: [string, string];
  answer: 'A' | 'B';
};

// Only prompts asking for a decision alone. Other exercises also ask for
// a derivation, corrected formula, explanation or counterexample.
const decisions: Record<string, Decision> = {
  '6F7A4276': {
    question: '这样真的可以吗',
    key: '未规定运算优先级时，省略括号会产生歧义。',
    labels: ['可以', '不可以'],
    answer: 'B',
  },
  '4C4EFE3E': {
    question: '我能否将这个句子改为：',
    key: '不能。正确译式为 ∀x(Cx→Dx)。',
    labels: ['能', '不能'],
    answer: 'B',
  },
  '7836D2BC': {
    question: '这对吗',
    key: '应写成 ∀x((Dx∨Cx)→Fx)。',
    labels: ['正确', '错误'],
    answer: 'B',
  },
  '60817C90': {
    question: 'Example: is this wrong?',
    key: '不成立。s 已经指代星期日。',
    labels: ['推导正确', '推导错误'],
    answer: 'B',
  },
  '7E18EE97': {
    question: 'Example: is this wrong?',
    key: '推导错误。两次 EI 必须引入不同的新名字，不能直接得到 P(m)∧C(m)。',
    labels: ['推导正确', '推导错误'],
    answer: 'B',
  },
  '3D9F2C8E': {
    question: '这两个是一样的吗？',
    key: '不等价。∀x∃y 允许 y 依赖 x。∃y∀x 要求固定一个 y 对所有 x 都适用。',
    labels: ['等价', '不等价'],
    answer: 'B',
  },
  '270EF87A': {
    question: '考虑下面的句子，是否是对的',
    key: '应排除总理本人。∀x((Fx∧x≠b(a))→A(h(b(a))h(x)))',
    labels: ['正确', '错误'],
    answer: 'B',
  },
  '3076DE3C': {
    question: 'Roy是Zoe的friend呢？',
    key: '能。F(ab)∧∀x(F(xb)→x=a)。',
    labels: ['能', '不能'],
    answer: 'A',
  },
  '4A0451D7': {
    question: 'Gx的x，它到底是属于里面的universal 还是外面的existential',
    key: 'Gx 中的 x 由最近的 ∀x 约束。',
    labels: ['内层 ∀x', '外层 ∃x'],
    answer: 'A',
  },
  '74E92A81': {
    question: '检查下面用 AV 写出的中间式，能否得到图中的最终目标？',
    key: 'AV 只能重命名约束变量。由 ∀x Fx 可以得到 ∀y Fy，但不能据此推出 ∀y Gy。',
    labels: ['能', '不能'],
    answer: 'B',
  },
};

export function repairPhlDecision(rows: LessonRow[], exercise: LessonExercise): void {
  if (
    !exercise.mapped ||
    exercise.label !== '辨析题' ||
    exercise.q ||
    exercise.grid ||
    exercise.options ||
    exercise.inlineChoices ||
    exercise.code !== undefined
  )
    return;
  const { start, end } = exercise;
  const id = rows[start]?.id;
  const decision = decisions[id];
  if (!decision || exercise.answerText?.trim() !== decision.key) return;
  const source = rows.slice(start, end);
  if (
    !source.some((row) => row.text.trim() === decision.question) ||
    source.some(
      (row) =>
        row.table ||
        row.code ||
        /解释|说明|理由|反例|证明|explain|justify|prove|counterexample/i.test(row.text),
    )
  )
    return;
  if (id === '74E92A81' && (source[1]?.id !== '2CEEE86E' || !source[1].picture)) return;
  exercise.inlineChoices = { stem: '', labels: [...decision.labels], answers: [decision.answer] };
  exercise.label = '判断题';
  // The choice renderer shows the selected option in place of the written
  // answer. Keep the source's correction or reasoning in the solution.
  if (!exercise.analysis?.includes(decision.key))
    exercise.analysis = [decision.key, exercise.analysis].filter(Boolean).join('\n');
}
