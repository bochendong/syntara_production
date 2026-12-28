import type { LessonExercise, LessonRow } from './handout-exam';

// Keep the teacher's paragraph as the stem. A prompt fragment and a fragment
// of its solution must both still match the original Word anchor.
type Decision = [question: string, key: string, first: string, second: string, correct: 'A' | 'B'];
const math: Record<string, Decision> = {
  '41ACEDC0': ['这两个是一样的吗', '一般不同', '等价', '不等价', 'B'],
  '4A6E8780': ['Necessary for Q', 'Q → P', 'P → Q', 'Q → P', 'B'],
  '770BEC4F': ['Sufficient for Q', 'P → Q', 'P → Q', 'Q → P', 'A'],
  '3C7C280E': ['are coprime', 'gcd(25925,2812)=1', 'True', 'False', 'A'],
  '2227281A': ['Is this group abelian', '不是阿贝尔群', 'Yes', 'No', 'B'],
  '76FB2760': ['a group homomorphism', '12k', 'Yes', 'No', 'A'],
  '24CABAD5': ['a group homomorphism', '不是同态', 'Yes', 'No', 'B'],
  '36DC53F2': ['a group homomorphism', 'xy', 'Yes', 'No', 'A'],
  '6F740279': ['Example 2:', '反例', 'Homomorphism', 'Not a homomorphism', 'B'],
};

const calculus: Record<string, Decision> = {
  '0725A52B': ['能否直接用夹挤定理', '不能', '能', '不能', 'B'],
  '4CA8C61A': ['先求导还是先代入', '再代入', '先求导', '先代入数值', 'A'],
  '30AB0E54': ['是否符合函数定义', '符合。', '符合', '不符合', 'A'],
  '7F236756': ['能否用模型预测', '不适合', '适合', '不适合', 'B'],
  A598D346: ['是否为函数图像', '不是函数的图像', '是', '否', 'B'],
  '0349C24A': ['是否可逆', '有反函数', '可逆', '不可逆', 'A'],
  '519ABF5D': ['垂直线还是水平线', '水平线检验', '垂直线', '水平线', 'B'],
  '0C0CD04A': ['两侧的行为是否相同', '相同。', '相同', '不同', 'A'],
  '2127ECC3': ['极限是否存在', '不存在', '存在', '不存在', 'B'],
  '25172369': ['双侧极限是否存在', '不存在', '存在', '不存在', 'B'],
  '6D5992A6': ['是否连续', '不连续', '连续', '不连续', 'B'],
  '25C39820': ['较大的方向还是较小的方向', '减小', '较大的方向', '较小的方向', 'B'],
  '3324D0BF': ['递增还是递减', '严格递减', '递增', '递减', 'B'],
  '667CEE7F': ['处是否可导', '不存在', '可导', '不可导', 'B'],
  '7626D7C6': ['处是否可微', '不可微', '可微', '不可微', 'B'],
  DAB345E1: ['处是否可微', '不可微', '可微', '不可微', 'B'],
};

export function repairMathDecision(
  rows: LessonRow[],
  ex: LessonExercise,
  course: 'MAT102' | 'MAT135',
) {
  if (!ex.mapped || ex.q || ex.grid || ex.options || ex.inlineChoices || ex.code !== undefined)
    return;
  const id = rows[ex.start]?.id;
  const lines = rows
    .slice(ex.start, ex.end)
    .map((row) => row.text.trim())
    .filter(Boolean);
  const prompt = lines.join('\n');
  if (/理由|解释|写出|证明|反例|justify|explain|prove|counterexample/i.test(prompt)) return;
  const key =
    ex.answerText ||
    (ex.answer &&
      rows
        .slice(...ex.answer)
        .map((row) => row.text)
        .join('\n'));
  if (!key) return;
  if (course === 'MAT135' && (id === '7A717477' || id === '512189C4')) {
    const inverse = id === '7A717477';
    const statements = lines.slice(-3);
    if (
      statements.length !== 3 ||
      !statements.every((s, i) => s.startsWith(i + 1 + '.')) ||
      !(inverse
        ? prompt.includes('判断以下陈述') && key.includes('3. 错误')
        : prompt.includes('是否为多项式') && key.includes('实数常数'))
    )
      return;
    ex.choiceStatements = statements;
    ex.statementOptions = inverse ? ['正确', '错误'] : ['是', '否'];
    ex.grid = {
      template: [lines.at(-4), ...statements.map((s, i) => s + '  {{' + (i + 1) + '}}')].join(
        '\n\n',
      ),
      values: inverse ? ['正确', '正确', '错误'] : ['是', '否', '否'],
    };
  } else {
    const rules = course === 'MAT102' ? math : calculus;
    if (!Object.hasOwn(rules, id)) return;
    const [question, expected, first, second, correct] = rules[id];
    if (!prompt.includes(question) || !key.includes(expected)) return;
    ex.inlineChoices = { stem: '', labels: [first, second], answers: [correct] };
  }
  ex.label = '判断题';
  ex.analysis ||= key;
}

// Options are determined by the original column or task, never inferred
// from the set of correct answers. Null denotes an ordinary written field.
export function handoutFieldOptions(course: string | undefined, id: string, values: string[]) {
  const yes = ['Yes', 'No'];
  const truth = ['T', 'F'];
  const connectors = ['~', '∧', '∨', '→', '↔'];
  let options: (string[] | null)[];
  if (course === 'MAT102' && id === '01387C4F') {
    options = Array(5).fill(['∣', '∤']);
  } else if (course === 'MAT102' && (id === '79C8ECFB' || id === '6C7CBCF1')) {
    options = Array(id === '79C8ECFB' ? 21 : 15).fill(yes);
  } else if (course === 'MAT135' && id === '1D9B4918') {
    options = Array(14).fill(['是', '否']);
  } else if (course === 'MAT136' && id === '5B000019') {
    options = Array(4).fill(['高估', '低估']);
  } else if (course === 'CSC108' && id === '2235534B') {
    options = Array(10).fill(yes);
  } else if (course === 'CSC108' && (id === '7CB35D96' || id === '02E17385')) {
    const bool = ['True', 'False'];
    options = Array(4)
      .fill(id === '7CB35D96' ? [null, bool, bool, yes] : [null, bool])
      .flat();
  } else if (course === 'PHL245' && id === '7A5CF2E5') {
    options = [connectors, connectors];
  } else if (course === 'PHL245' && id === '0187BC3B') {
    // Keep both original field IDs for every sentence. An absent connector
    // is a choice, never inferred from the solution while answering.
    options = Array(7)
      .fill([
        ['Official', 'Informal', 'Not Well-Formed'],
        [...connectors, '—'],
      ])
      .flat();
  } else if (course === 'PHL245') {
    const tables: Record<string, [number, (string[] | null)?]> = {
      '09928065': [3],
      '2BA3C104': [5],
      '4D3C5A78': [4],
      '7D7CBB97': [16, connectors],
      '609276BA': [5],
      '7CE1832A': [12, ['有效', '无效']],
      '277A0858': [24, yes],
      '3D677D7A': [12, yes],
      '01B72705': [32, ['能', '不能']],
      '0B33BA54': [4, null],
      '0F0F8513': [4],
      '2DAD67DF': [48],
    };
    if (!Object.hasOwn(tables, id)) return;
    const [count, last] = tables[id];
    options = Array(count).fill(truth);
    if (last !== undefined) options.push(last);
  } else return;
  if (
    options.length !== values.length ||
    options.some(
      (pair, i) =>
        pair &&
        !pair.includes(values[i]) &&
        !(id === '0F0F8513' && i === 3 && values[i] === 'T 或 F'),
    )
  )
    return;
  return options;
}
