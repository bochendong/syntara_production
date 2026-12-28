import type { LessonExercise, LessonRow } from './handout-exam';

// The solution in the original is a single image, including a second copy
// of each question. Keep just the teacher's explanations below the controls.
const functionNotes = [
  '(a) 该映射将每个学生映射到其唯一的学号。因为每个学生都有一个独特的学号，所以对于集合 S 中的每个元素，都对应唯一的输出值。因此，这确实定义了一个函数。',
  '(b) 一个有理数可以有多种表示形式（例如，$\\frac{1}{2}$ 也可以表示为 $\\frac{2}{4}$），导致相同的输入可能有多个不同的输出。因此，这不定义为一个函数。',
  '(c) 当距离相等的两个素数出现在 $n$ 两侧时。这种模糊性可能导致相同的输入 $n$ 对应多个输出，因此这不定义为一个函数。',
  '(d) 每本书都有唯一的字数，因此对于每个输入（书），都对应唯一的输出（字数）。因此，这是一个函数。',
  '(e) 阶乘 $n!$ 只在非负整数上有定义，而不适用于所有实数。因此，该映射在整个实数域 $\\mathbb{R}$ 上不成立，不能视为一个函数。',
  '(f) 对于所有自然数 $n$，阶乘 $n!$ 是明确定义的，并且每个输入都对应唯一的输出值。因此，这确实定义了一个函数。',
].join('\n\n');

export function repairFunctionDecision(rows: LessonRow[], exercise: LessonExercise): void {
  const { start, end, answer, answerText } = exercise;
  if (
    !exercise.mapped ||
    exercise.q ||
    exercise.grid ||
    exercise.inlineChoices ||
    exercise.options ||
    exercise.code !== undefined
  )
    return;

  const source = rows.slice(start, end);
  const id = source[0]?.id;
  if (
    !id ||
    source.some(
      (row) =>
        row.table ||
        row.code ||
        /解释|说明|理由|反例|证明|explain|justify|prove|counterexample/i.test(row.text),
    )
  )
    return;
  const lines = source.map((row) => row.text.trim()).filter(Boolean);
  const solution = answer ? rows.slice(...answer) : [];
  const explanation = solution
    .map((row) => row.text.trim())
    .filter(Boolean)
    .join('\n');

  function decisions(statements: string[], values: string[], options = ['Yes', 'No']) {
    exercise.keepPrompt = true;
    exercise.choiceStatements = statements;
    exercise.statementOptions = options;
    exercise.label = options.length > 2 ? '分类题' : '判断题';
    // A period in a statement must not make it part of the locked heading.
    exercise.grid = {
      template: statements.map((line, i) => '{{' + (i + 1) + '}} ' + line).join('\n'),
      values,
    };
  }

  switch (id) {
    case '7812B076': {
      const items = lines.slice(1);
      const definitions = [
        'f₁ : S → N which maps each person to their student number.',
        'f₂ : Q → Z by f₂(a/b) = a.',
        'f₃ : N → N by taking n ∈ N to the nearest prime to n.',
        'f₄ : B → R by taking b ∈ B to its word count.',
        'f₅ : R → N by f₅(n) = n!.',
        'f₆ : N → R by f₆(n) = n!.',
      ];
      if (
        lines[0] !== 'Indicate whether each of the following defines a function:' ||
        items.length !== definitions.length ||
        !items.every(
          (line, i) => line.startsWith('(' + 'abcdef'[i] + ') ') && line.endsWith(definitions[i]),
        ) ||
        solution.length !== 1 ||
        solution[0].id !== '04FCDDBE' ||
        !solution[0].picture
      )
        return;
      decisions(items, ['Yes', 'No', 'No', 'Yes', 'No', 'Yes']);
      exercise.omitRows = source.slice(1).map((_, i) => start + i + 1);
      exercise.analysis ??= functionNotes;
      return;
    }
    case '1EB403DE':
    case '6C75B44D':
      if (
        answerText !== '既非单射，也非满射。' ||
        (id === '1EB403DE'
          ? lines[1] !== 'Is this function injective? Is this function surjective?' ||
            source[2]?.id !== '40573A5B' ||
            !source[2].picture
          : lines[0] !== 'Is following function injective and surjective' || lines.length !== 2)
      )
        return;
      decisions(['Injective', 'Surjective'], ['No', 'No']);
      return;
    case '59C32BA0': {
      if (
        source[3]?.id !== '16309BBD' ||
        !source[3].picture ||
        !lines[1]?.includes('injective，surjective 还是 bijective') ||
        !explanation.includes('The function g is injective') ||
        !explanation.includes('g is not surjective') ||
        !explanation.includes('The function h is surjective') ||
        !explanation.includes('but it is not one-to-one') ||
        !explanation.includes('The function r is both an injection and a surjection')
      )
        return;
      const categories = ['仅单射', '仅满射', '双射'];
      decisions(['$g$', '$h$', '$r$'], categories, categories);
      exercise.analysis ??= explanation;
      return;
    }
    case '709F6C59':
      if (
        answerText !== 'g∘f 有定义，方向为 A → C。仅凭题设不能保证 f∘g 有定义。' ||
        lines.length !== 3 ||
        !/^我能写.*g.*f.*吗？$/.test(lines[1]) ||
        !/^我能写.*f.*g.*吗？$/.test(lines[2])
      )
        return;
      decisions(lines.slice(1), ['能', '不一定'], ['能', '不一定']);
      exercise.omitRows = source.slice(1).map((_, i) => start + i + 1);
      exercise.analysis = [answerText, exercise.analysis].filter(Boolean).join('\n');
      return;
    case '6A19F115':
    case '74149551':
      if (
        id === '6A19F115'
          ? !lines[1]?.includes('is injective, must also') ||
            !explanation.startsWith('不一定，下图就是一个例子')
          : lines.at(-1) !== 'Does this function have inverse?' ||
            source[2]?.id !== '2D9794B4' ||
            !source[2].picture ||
            !explanation.includes('Functions cannot assign two images to an element in the domain.')
      )
        return;
      exercise.inlineChoices = { stem: '', labels: ['Yes', 'No'], answers: ['B'] };
      exercise.label = '判断题';
      exercise.analysis ??= explanation;
  }
}
