import type { LessonExercise, LessonRow } from './handout-exam';

// The old file/dictionary worksheets serialized output lines as literal \n.
// Convert only the display value of these cells. In particular the adjacent
// print(f.readlines()) prints a list whose quoted strings must keep their \n.
const multilineOutput: [string, string, RegExp][] = [
  ['3', "f.writelines('a\\nb\\nc\\n')", /^(?:\w\\n){3}$/],
  ['1', 'print(f.readline().strip()) | Mei ↵ You ↵ Wu ↵ De', /^\w+\\n\w+$/],
  ['3', 'f.readline() | Mei ↵ You ↵ Shan ↵ Kai', /^(?:\w+\\n){3}\w+$/],
  ['1', 'for line in f.read(): ↵     line = line.strip()', /^(?:\w\\n){4}\w$/],
  ['2', 'for line in f.readlines(): ↵     print(line)', /^(?:Line \d\\n\\n){3}$/],
  ['1', 'print(lst1==lst2) ↵  ↵ d1 =', /^(True|False)\\n(True|False)$/],
  ['1', 'for x in dict: ↵     print(type(x))', /^<class '\w+'>(?:\\n<class '\w+'>){2}$/],
  ['2', 'print(dict[x]) ↵  ↵ for x in dict.values():', /^\[[\d, ]+\](?:\\n\[[\d, ]+\]){5}$/],
];

export function handoutOutputLines(content: Record<string, unknown>, id: string, value: string) {
  const { handoutInlinePython, stemTemplate } = content;
  if (
    handoutInlinePython !== true ||
    typeof stemTemplate !== 'string' ||
    typeof value !== 'string' ||
    !value.includes('\\n') ||
    !stemTemplate.startsWith('| Code |')
  )
    return value;
  const row = stemTemplate.split('\n').find((line) => line.endsWith('| {{' + id + '}} |'));
  if (
    row &&
    multilineOutput.some(
      ([slot, code, shape]) => slot === id && row.includes(code) && shape.test(value),
    )
  )
    return value.replaceAll('\\n', '\n');
  return value;
}

function python(lines: string[]) {
  return ['~~~python', lines.join('\n').trimEnd(), '~~~'].join('\n');
}

function indices(start: number, end: number) {
  return Array.from({ length: end - start }, (_, i) => start + i);
}

// A test skeleton can appear in several pieces with instructions in between.
// Require identical Python lines, apart from the paper's writing lines.
function printedTests(rows: LessonRow[], code: string, start: number) {
  const normalize = (s: string) => s.trimEnd().replace(/_{5,}$/, '...');
  const source = rows.map((r) =>
    r.picture || r.table || r.code
      ? undefined
      : r.python !== undefined
        ? normalize(r.python)
        : r.text
          ? undefined
          : '',
  );
  const omitted: number[] = [];
  let cursor = 0;
  for (const block of code.split(/\n(?=def test_)/)) {
    const lines = block.trimEnd().split('\n').map(normalize);
    const at = source.findIndex(
      (line, i) => i >= cursor && line === lines[0] && lines.every((s, j) => source[i + j] === s),
    );
    if (at < 0) continue;
    cursor = at + lines.length;
    omitted.push(...indices(at + start, cursor + start));
  }
  return omitted;
}

// The Titanic worksheet has three tasks with separate reading and calculation
// functions. Each '读文件' or '计算' line introduces the next editor.
const taskIntros: Record<string, [number, string, string]> = {
  '156ED3E6': [4, '76578F8D', 'read_class_data'],
  '78FABAC7': [2, '3A92DB1F', 'count_passengers'],
  '3843ED14': [7, '120289E1', 'read_survival_data'],
  '5E5862D1': [2, '26CA97B3', 'calculate_survival_rate'],
  '2BE48862': [5, '7086A335', 'read_class_survival_data'],
  '69F5FFC5': [1, '7C079AAC', 'calculate_class_survival_rate'],
};

// Use the Word paragraph anchor instead of the exercise number. Offsets are
// relative to that anchor; the order and length of each printed set matter.
export function repairCsc(rows: LessonRow[], exercise: LessonExercise, course: string): void {
  if (
    !/CSC[\s_-]*108(?!\d)/i.test(course) ||
    exercise.q ||
    exercise.grid ||
    exercise.options ||
    exercise.inlineChoices
  )
    return;
  const { start, end, code, answerText } = exercise;
  const block = rows.slice(start, end);
  const anchor = block[0]?.id?.toUpperCase();
  if (code !== undefined) {
    if (Object.hasOwn(taskIntros, anchor)) {
      const [size, first, name] = taskIntros[anchor];
      const intro = rows.slice(start - size, start);
      if (
        rows[start - size]?.id === first &&
        code.includes('def ' + name + '(') &&
        intro.some((r) => r.text === (name.startsWith('read_') ? '读文件' : '计算')) &&
        !intro.some((r) => r.picture || r.table || r.code)
      ) {
        exercise.anchorRow = start;
        exercise.start = start - size;
      }
    }
    if (['7735C6AF', '38E11D63', '4685DD50', '606BBFEE', '20C38F7A', '7564611A'].includes(anchor)) {
      const matches = printedTests(block, code, start);
      if (matches.length) exercise.omitRows = matches;
    }
    return;
  }
  if (
    anchor === '7AE531B0' &&
    block.length === 1 &&
    rows[start - 11]?.id === '35E4032B' &&
    rows[start - 11].pictures.length === 1 &&
    block[0].text.includes('lead you to each state')
  ) {
    // The second question refers to the DFA printed in the first one.
    exercise.contextRow = start - 11;
    exercise.contextInline = true;
    return;
  }
  if (
    anchor === '7E94CC76' &&
    block.length === 7 &&
    block[1].id === '2D74D4E3' &&
    block[1].pictures.length === 1 &&
    block[2].text.includes('To what states does the DFA go') &&
    block
      .slice(3)
      .map((r) => r.text)
      .join(' ') === '000 0001 11000 1011000' &&
    answerText === '000 → s₂\n0001 → s₀\n11000 → s₂\n1011000 → s₂'
  ) {
    const statements = block.slice(3).map((r) => '`' + r.text + '`');
    exercise.keepPrompt = true;
    exercise.omitRows = indices(start + 3, end);
    exercise.choiceStatements = statements;
    exercise.statementOptions = ['s₀', 's₁', 's₂'];
    exercise.grid = {
      template: statements.map((s, i) => s + ' {{' + (i + 1) + '}}').join('\n'),
      values: answerText.split('\n').map((s) => s.split(' → ')[1]),
    };
    exercise.label = '分类题';
    return;
  }
  if (block.some((row) => row.table || row.picture || row.code)) return;
  if (anchor === '66F644FB' || anchor === '3133D8EC') {
    // The source prints one list per call, with the results in the same order.
    if (!exercise.answer || answerText || block[0].text !== 'Exercise:') return;
    const calls = block.slice(1).filter((r) => r.text);
    const [title, ...results] = rows.slice(...exercise.answer);
    if (
      title?.text !== 'Answer:' ||
      calls.length !== (anchor === '66F644FB' ? 4 : 2) ||
      calls.length !== results.length ||
      !calls.every((r) => /^re\.findall\(r"[^\n`]+"\)$/.test(r.python ?? '')) ||
      !results.every((r) => !r.table && !r.picture && /^\[.+\]$/.test(r.text))
    )
      return;
    exercise.keepPrompt = true;
    exercise.omitRows = indices(start + 1, end);
    exercise.grid = {
      template: [
        '| Code | Output |',
        '| --- | --- |',
        ...calls.map((r, i) => '| `' + r.python + '` | {{' + (i + 1) + '}} |'),
      ].join('\n'),
      values: results.map((r) => r.text),
    };
    return;
  }
  if (!answerText) return;
  const lines = block.map((r) => (r.python ?? r.text).trimEnd());
  const text = (first: number, last: number) => lines.slice(first, last).filter(Boolean).join('\n');
  function choose(
    stem: string,
    labels: string[],
    answers: string[],
    omit: number[],
    multiple = false,
    promptSuffix?: string,
  ) {
    if (!stem || labels.some((s) => !s.trim())) return;
    exercise.inlineChoices = { stem, labels, answers, multiple, promptSuffix };
    exercise.label = multiple ? '多选题' : '单选题';
    exercise.omitRows = omit.map((i) => start + i);
  }
  function functions(starts: number[], answer: string, first: number) {
    const groups = starts.map((i, j) => lines.slice(i, starts[j + 1]));
    if (
      !groups.every(
        (group) => group[0]?.startsWith('def ') && group.some((s) => /^ +return /.test(s)),
      )
    )
      return;
    choose(text(first, starts[0]), groups.map(python), [answer], indices(starts[0], block.length));
    exercise.analysis = answerText?.replace(/^(?:第四个|第二组|B)。/, '');
  }
  function judgments(heading: string, statements: string[], values: string[], options?: string[]) {
    // Keep terminal punctuation with the statement, not in the locked heading.
    const fields = statements.map((statement, i) => '{{' + (i + 1) + '}} ' + statement);
    exercise.grid = { template: [heading, ...fields].join('\n\n'), values };
    exercise.choiceStatements = statements;
    exercise.label = '判断题';
    if (options) {
      exercise.statementOptions = options;
      exercise.analysis ??= answerText;
    }
  }
  switch (anchor) {
    case '121C2B58': {
      // The list example calls the preceding scalar function by mistake.
      // Both printed options and the correction in the source key describe
      // the local function. Keep the original caveat with the solution.
      if (
        lines.length !== 12 ||
        lines[0] !== 'def function_2(lst):' ||
        lines[1].trim() !== 'lst[0] = lst[0] + 1' ||
        lines[3] !== 'arr = [1, 2, 3, 4]' ||
        !['function_1(arr)', 'function_2(arr)'].includes(lines[4]) ||
        block[4].id !== '2AAFDCA8' ||
        lines[6] !== 'print(arr)' ||
        lines[9] !== '上述代码的输出是' ||
        lines[10] !== '[1, 2, 3 ,4]' ||
        lines[11] !== '[2, 2, 3, 4]' ||
        !answerText.includes('function_2(arr)，则输出 [2, 2, 3, 4]')
      )
        return;
      lines[4] = 'function_2(arr)';
      rows[start + 4] = { ...block[4], python: lines[4], text: lines[4] };
      choose(
        python(lines.slice(0, 7)) + '\n' + lines[9],
        lines.slice(10).map((s) => python([s])),
        ['B'],
        [10, 11],
      );
      exercise.analysis = answerText;
      break;
    }
    case '05B2FC22':
    case '7CECF32B':
    case '516AEE39':
    case '2D220A79':
    case '77CFB460': {
      const first = lines.findIndex((s) =>
        /^(What Sorting algorithm is being executed\?|After three pass:_+)$/.test(s),
      );
      if (first < 0) return;
      const questions = lines
        .slice(first)
        .map((s) => s.replace(/_+$/, '').trim())
        .filter(Boolean);
      const values = answerText
        .split('\n')
        .map((s) => s.replace(/^(?:选择|插入)排序一轮后为 /, '').replace(/。$/, ''));
      if (
        questions.length !== values.length ||
        !questions.every((s) => /[?？:]$/.test(s)) ||
        !values.every((s) => /^(?:(?:冒泡|选择|插入)排序|\[.+\])$/.test(s)) ||
        (anchor !== '05B2FC22' &&
          lines.filter((s) => /_{10,}$/.test(s)).length !== questions.length)
      )
        return;
      exercise.label = '填空题';
      exercise.keepPrompt = true;
      exercise.omitRows = indices(start + first, end);
      exercise.grid = {
        template: questions.map((s, i) => s + ' {{' + (i + 1) + '}}').join('\n\n'),
        values,
      };
      break;
    }
    case '293277F2':
    case '679B3908': {
      const [heading, question, ...expressions] = lines.filter(Boolean);
      if (
        heading === 'Example：' &&
        question === '当A, B, C都为False的时候，下列式子是True还是False？' &&
        expressions.length === 2 &&
        expressions[0] === 'C and (not (A or B and C)) and (not (A and B and C))' &&
        expressions[1] === '(not C) or (not (A or B and C)) or (not A and (B or not C))' &&
        answerText === 'False\nTrue'
      )
        judgments(
          question,
          expressions.map((s) => '`' + s + '`'),
          answerText.split('\n'),
        );
      break;
    }
    case '1D8E0946':
    case '06CCC6C4':
    case '5C9B60E5': {
      const [heading, ...items] = lines.map((s) => s.trim()).filter(Boolean);
      if (
        /^True or False:?$/.test(heading) &&
        items.length === 2 &&
        answerText === 'True\nTrue' &&
        (anchor === '5C9B60E5'
          ? items[0] === '有可能body of a while loop一次都不会被执行' &&
            items[1] === '有可能while loop不会停止'
          : items[0] === '当AND的第一个运算数的值为false时，其结果必定为False；' &&
            items[1] === '当OR的第一个运算数为true时，最后结果必定为True')
      )
        judgments(heading, items, answerText.split('\n'));
      break;
    }
    case '5FCBD209':
    case '4274F24A':
      if (
        lines.length === 4 &&
        lines[0] === 'Exercise:' &&
        lines[1] === 'What is the result of' &&
        lines[2] === 'C and (not (A or B and C)) or (not (A and B and C))' &&
        lines[3] === 'If A, B, C are all False？' &&
        answerText === 'True'
      )
        judgments(lines[1], ['`' + lines[2] + '` ' + lines[3]], [answerText]);
      break;
    case '564F199E':
      if (
        lines.length === 1 &&
        lines[0] === 'Question：里面能加小数吗' &&
        answerText.startsWith('不可以。range ')
      )
        judgments('`range`', lines, ['不可以'], ['可以', '不可以']);
      break;
    case '13557866': {
      const questions = lines[2]?.split(/(?<=\?) /);
      if (
        lines.length === 3 &&
        lines[0] === 'Exercise:' &&
        !lines[1] &&
        questions?.length === 2 &&
        questions[0] ===
          'Can you perform a binary search on a list of strings sorted in alphabetical order?' &&
        questions[1] === 'What about unsorted list of numbers?' &&
        answerText ===
          '按字母顺序排列的字符串列表可以使用二分查找。无序数字列表不能直接使用二分查找。'
      )
        judgments(lines[0], questions, ['Yes', 'No'], ['Yes', 'No']);
      break;
    }
    case '6CEE8A6A': {
      // The author invites multiple selections but discusses syntax and the
      // return contract separately. Keep both observations without inferring
      // an automatically graded combination.
      if (
        lines.length !== 8 ||
        lines[1] !== '下面哪种方程写法是错的（可多选）' ||
        lines[3] !== 'def volume(r:int, h:int) -> int' ||
        lines[6] !== lines[3] + ':' ||
        ![lines[4], lines[7]].every((line) => line.trim() === 'return 0.0') ||
        !answerText.includes('SyntaxError') ||
        !answerText.includes('第二段语法有效')
      )
        return;
      choose(
        lines[1],
        [python(lines.slice(3, 5)), python(lines.slice(6))],
        [],
        indices(3, 8),
        true,
      );
      exercise.analysis = [answerText, exercise.analysis].filter(Boolean).join('\n');
      break;
    }
    case '34BA173B': // Compare signatures for the sum of two squares.
    case '10E88750':
      if (
        block.length === 17 &&
        lines[4]?.startsWith('Which is the best option') &&
        answerText.startsWith('第四个。')
      )
        functions([6, 9, 12, 15], 'D', 1);
      break;
    case '3E84AE6E': // A and B are separate paragraphs in the source.
    case '17027CE8':
      if (
        block.length === 20 &&
        lines[7] === 'A.' &&
        lines[14] === 'B.' &&
        answerText.startsWith('B。')
      ) {
        lines[7] = '';
        lines[14] = '';
        functions([8, 15], 'B', 1);
        if (exercise.omitRows) exercise.omitRows.unshift(start + 7);
      }
      break;
    case '4D0237CF':
    case '22546460':
      if (block.length === 27 && lines[0].includes('哪个更好') && answerText.startsWith('第二组'))
        functions([1, 7], 'B', 0);
      break;
    case '6E3CAF81':
      if (
        block.length === 9 &&
        lines[7] === 'a > b and b > 0' &&
        answerText.includes('第四项 a > b and b > 0')
      ) {
        choose(
          [lines[1], python([lines[2]])].join('\n'),
          lines.slice(4).map((s) => python([s])),
          ['D'],
          indices(4, 9),
        );
        exercise.analysis = [answerText, exercise.analysis].filter(Boolean).join('\n');
      }
      break;
    case '7C40DBF6': {
      // The setup and A–E share one paragraph, separated by w:br.
      if (block.length !== 8 || answerText !== 'C. file.readline()') return;
      const [prefix, ...items] = lines[7].replace(/\n/g, '').split(/(?=[A-E]\. )/);
      const setup = prefix.match(/^(You may assume .+?:)(file = open\("book\.txt", "r"\))$/);
      if (
        !setup ||
        items.length !== 5 ||
        items[2] !== answerText ||
        items.some((s, i) => !s.startsWith('ABCDE'[i] + '. '))
      )
        return;
      const suffix = setup[1] + '\n' + python([setup[2]]);
      choose(
        text(1, 7) + '\n' + suffix,
        items.map((s, i) => (i === 4 ? s.slice(3) : python([s.slice(3)]))),
        ['C'],
        [7],
        false,
        suffix,
      );
      break;
    }
    case '7C0D595C': {
      // Dictionary expressions. Keep the last option on three lines.
      if (
        block.length !== 16 ||
        answerText !== '(a)、(d)、(e)' ||
        !lines[3].includes('name_to_binomial')
      )
        return;
      const expressions = lines.slice(9, 14);
      if (expressions.some((s, i) => !s.startsWith('(' + 'abcde'[i] + ') '))) return;
      const labels = expressions.map((s, i) =>
        python([
          s.slice(4),
          ...(i === 4 ? lines.slice(14).map((line) => line.replace(/^    /, '')) : []),
        ]),
      );
      choose(
        [lines[1], python(lines.slice(3, 6)), lines[7]].join('\n'),
        labels,
        ['A', 'D', 'E'],
        indices(9, 16),
        true,
      );
      break;
    }
    case '08F56A1A': {
      // The question follows the options in this sorting exercise.
      if (block.length !== 13 || answerText !== 'D' || !lines[10].includes('SELECTION SORT'))
        return;
      const lists = lines.slice(4, 9);
      if (lists.some((s, i) => !s.startsWith('ABCDE'[i] + ': ['))) return;
      choose(
        [lines[2], lines[10]].join('\n'),
        lists.map((s) => python([s.slice(3)])),
        ['D'],
        [4, 5, 6, 7, 8, 12],
        true,
      );
      break;
    }
  }
}
