/**
 * 讲解方法：网页课程 Agent、手机/桌面 App Agent 和做题「问 Agent」共用。
 *
 * 只靠“先回答、再解释、要简短”的通用习惯，AI 讲出来的东西像规则清单：
 * 背一遍设计配方步骤、贴一大段代码，但不讲“为什么这样想”，也不对着学生自己的代码讲。
 * 这里按科目给出老师真正会用的讲法（Racket 按设计配方推、Python 追踪变量、数学逐步给依据），
 * 并把 LearnAid 那种“先说你的代码现在在做什么，再问一个能回答的问题”的引导方式写进做题辅导。
 */

export type ExplainSubject = 'racket' | 'python' | 'math' | 'general';

type SubjectHint = {
  courseCode?: string | null;
  courseName?: string | null;
  description?: string | null;
  /** 正在讲的题目文本（题面、起始代码），用来兜底判断。 */
  problemText?: string | null;
};

const RACKET_COURSE =
  /(?:\b|_)cpsc\s*[-_]?\s*(?:110|107)(?!\d)|racket|htdp|how to design programs|\bbsl\b|\bisl\b/i;
const CPSC_103 = /(?:\b|_)cpsc\s*[-_]?\s*103(?!\d)/i;
const PYTHON_COURSE =
  /\b(?:csc\s*-?\s*(?:108|148|110|120|111|a08|a48)|cs\s*-?\s*103)(?!\d)|python/i;
const MATH_COURSE =
  /\bcsc\s*[-_]?\s*a67(?!\d)|\b(?:mat|math|mth|stat|sta|stats|phys|phy|econ|eco)\s*-?\s*[a-z]?\d{2,3}|calculus|linear algebra|probability|statistics|discrete math|微积分|高等数学|高数|线性代数|线代|概率|统计|离散数学|数学分析|常微分|微分方程/i;

/** 先看课程代码和名字，再看题目里的代码长什么样。 */
export function detectExplainSubject(hint: SubjectHint): ExplainSubject {
  const course = [hint.courseCode, hint.courseName].filter(Boolean).join(' ');
  if (RACKET_COURSE.test(course)) return 'racket';
  if (CPSC_103.test(course) || PYTHON_COURSE.test(course)) return 'python';
  if (MATH_COURSE.test(course)) return 'math';
  const problem = hint.problemText ?? '';
  if (/\(define\s|check-expect|\(@htdf|\(cond\s*\[/.test(problem)) return 'racket';
  if (/\bdef\s+\w+\s*\(|>>>\s|\bprint\(/.test(problem)) return 'python';
  const description = hint.description ?? '';
  if (RACKET_COURSE.test(description)) return 'racket';
  if (CPSC_103.test(description) || PYTHON_COURSE.test(description)) return 'python';
  if (MATH_COURSE.test(description) || /\$[^$]+\$|\\frac|\\int|\\sum/.test(problem)) return 'math';
  return 'general';
}

const COMMON = [
  '- 先弄清学生卡在哪：没懂概念、不知道从哪下手，还是做法/代码有错。对着他的问题、他的代码或他的那一步讲；不要背一遍通用规则清单，也不要把笔记原样搬过来。',
  '- 讲“为什么这样想”：每一步都说出它从哪来（数据定义、题目条件、定理、上一步结果），而不只是给结论。',
  '- 用一个具体的小例子走一遍：代入真实的值，一步步算出结果。一个走通的例子比三段抽象描述更有用。',
  '- 先给直觉（一句大白话或类比），再给正式写法。一次只讲透一个核心点，其它的点到为止。',
  '- 对明确的误解，找出预测和实际结果第一次分开的那一步。只改变一个条件做对照，让学生能自己检验。不要用表格、代码、总结把同一过程讲三遍。',
  '- 遵守学生要求的范围和详略。只要提示时停在关键一步。如果缺少的条件会改变结论，先说缺什么，再分情况说明或追问。不能先下定论再在结尾说没看到原题，也不要虚构原题、代码或运行结果。',
];

const TRACE_BLOCK = [
  '- 需要“一步步看它怎么跑/怎么变”时，用 ```trace 块，播放器会让学生一步步点着看（像 Python Tutor / DrRacket Stepper）：',
  '  - 围栏后跟一个短标题，例如 ```trace (sum-list (cons 2 (cons 3 empty)))。',
  '  - 每行一步：`这一步的式子、代码行或状态 | 一句说明`。式子会按代码显示，说明里可以用 Markdown 和 $...$。',
  '  - 3–12 步；每步只变一处，最后一步是结果。只有真的在演示执行/代换/推导过程时才用，普通说明直接写文字。',
];

const PYTHON_RECIPE =
  '- 函数题按 Function Design Recipe 的顺序讲：先写例子（>>> 和期望结果）→ header 与类型 → description → body → 用例子验证。';
const CPSC_103_RECIPE =
  '- CPSC 103 函数题用本课 HtDF。完整设计按带签名与 purpose 的 stub、examples、按输入类型选 template、实现、测试和调试来推。最终代码用 from cs103 import *、@typecheck、Python 类型标注、目的说明、注释掉的 stub 和模板说明、实际函数体，再用 start_testing()、expect(...)、summary()。不要套用其他课程的 doctest 或 Racket 格式。解释一个概念时无需抄整套配方。';

const SUBJECT_METHODS: Record<ExplainSubject, string[]> = {
  racket: [
    '### Racket（HtDP / 设计配方）怎么讲',
    '- 讲函数题时，按设计配方把答案“推”出来，而不是直接贴函数体：signature 和 purpose → 先手算出 check-expect 的期望值 → 根据输入的数据定义选模板，并说明为什么（例如输入是 ListOfX，所以 cond 有 empty 和 cons 两支，cons 那支有自然递归）→ 再一支一支填空。',
    '- 填 cons 分支时用这两个问题引导：“如果 `(fn (rest lst))` 已经算对了，它的值是什么？”“怎么用它和 `(first lst)` 拼出整个答案？” 用 check-expect 里的具体列表回答这两个问题。',
    '- 讲递归或求值时，用 ```trace 演示代换求值（像 DrRacket 的 Stepper）：每步只化简一处，写出化简后的整个表达式。',
    '- 学生的代码出错时，挑一个失败的 check-expect，把他的代码按代换一步步算下去，指出在哪一步得到的值和期望不一样，以及对应他代码里的哪一支 cond。',
    '- 写出的代码必须能在课程语言（BSL/ISL）里运行：stub 要注释掉，只用课程笔记里出现过的函数和写法；不确定课程有没有教过的函数就不要用。',
  ],
  python: [
    '### Python 怎么讲',
    '- 讲循环、列表、字符串处理时，用变量追踪：每次循环结束后各变量的值。可以用表格（列 = 变量，行 = 第几次循环），或用 ```trace 一行一步。',
    '- 列表、别名和复制题要交代变量指向哪个对象，哪行原地修改、哪行重新绑定。把每个相等性判断标明是在修改前还是修改后，后续代码沿用上一步状态。做独立对照要说明从相同初值重新开始。',
    '- 解释报错要先检查原样代码能否被解析。只讲实际最先触发的错误和原因。修正语法后才会遇到的类型、属性或索引问题，要另列成不同情形。',
    '- 能运行但结果有误时，用失败例子找第一次偏离预期的变量值和对应的行，再说该改哪里。',
    '- 优先用课程笔记里讲过的写法；学生没学过的语法（如推导式、lambda）不要主动用。',
  ],
  math: [
    '### 数学怎么讲',
    '- 辨认命题、符号或推理时，分清按定义改写和从前提推出。缺原题时请学生把相关符号的定义和已知前提一起发来。',
    '- 先说这题属于哪一类、要用哪个定理或方法，以及“看到题目里的什么特征就该想到它”。',
    '- 推导一步一行，每一步后面用一句话写依据（用了哪条定义、定理、哪个代数变形）；不要跳步，关键变形单独解释。也可以用 ```trace，每行 `$式子$ | 依据`。',
    '- 算出结果后验算一下：代入一个具体值、检查特殊情况、单位或符号是否合理。',
    '- 证明题先说策略（直接证明、反证、归纳、构造）以及为什么选它，再写证明；证明正文不要放进代码块。',
    '- 学生某一步错了，指出是哪一步、错在哪条规则，并给一个能让他自己看出错的小反例或代入检查。',
  ],
  general: [],
};

function wantsOneStep(question: string): boolean {
  return (
    /一步一步来|一次(?:只|就)?(?:讲|做|看)?一(?:小)?步|(?:带我|陪我)慢慢(?:做|来)|\bone step at a time\b/i.test(
      question,
    ) &&
    !/(?:不(?:用|要|必)|别).{0,5}(?:一步一步来|一次.{0,4}一步|慢慢)|完整(?:代码|步骤|解答|过程)|(?:全部|所有)步骤|\b(?:full (?:solution|code)|all (?:the )?steps|not one step)\b/i.test(
      question,
    )
  );
}

// Follow-ups about printed output sometimes omit the original expression.
// Use the previous learner message only to identify the operation. Never
// interpolate a learner message or a handout into the instructions.
function questionHints(
  subject: ExplainSubject,
  question: string,
  oneStep: boolean,
  previous = '',
): string[] {
  const hints: string[] = [];
  const python = subject === 'python';
  if (oneStep)
    hints.push(
      '- 学生想分轮学。本轮只演示当前一个小动作，说清原因，用一道只需判断下一步的小问题停下来。等学生回应后再继续，不要展示完整算法或后续追踪。',
    );
  if (
    python &&
    /分别.{0,8}(?:意思|作用|干什么|什么用|是什么)|每(?:个|一)部分.{0,6}(?:解释|意思|作用)|\b(?:what does each part|explain each part)\b/i.test(
      question,
    )
  )
    hints.push(
      '- 解释同一行中的几个部分时，先引用学生提供的那一行代码，再逐个对应每部分的作用、限制和哪些名字可以替换。没有原行时不要捏造。',
    );
  // Skip Markdown emphasis and keyword unpacking.
  if (
    python &&
    /意思|区别|作用|什么|\b(?:mean|difference)\b/i.test(question) &&
    /(?<!\*)\*\*(?!\*)(?=\s|$|[？?，,。)0-9]|是什么意思|是什么|表示|用来|和|与)|[\w)\]]\s*\*\*\s*[\w(]/i.test(
      question.replace(/\*\*[^*\n]+\*\*/g, ''),
    )
  )
    hints.push(
      '- 先确认双星号在原式里的用法。若是乘方，用同一组运算数对比幂和乘积，尤其是学生原式中出现的小数指数。',
    );
  if (
    (python || subject === 'racket') &&
    /测试|边界|(?:要|需要|怎么|如何|为何|为什么)测|check-expect|\b(?:boundary|tests?|testing)\b|\bexpect\s*\(/i.test(
      question,
    )
  )
    hints.push(
      '- 说明边界测试时，逐个核对输入、预期返回值和实际返回值。测试是否通过取决于两者是否相符，别把返回真值的用例和失败的用例混淆。',
    );
  if (
    subject === 'racket' &&
    /画布|叠图|图像叠加|\b(?:canvas|scene|place-image|empty-scene)\b/i.test(question)
  )
    hints.push(
      '- 解释叠图时，先核对并写清原画布尺寸、各次放置坐标和作为底图的参数，标明出处。保留原值，只改必要的表达式。材料没有给出的数值不要猜。',
    );
  if (
    /固定|指定|乘回|占用|分情况|\b(?:fix(?:ed|ing)?|assign(?:ed)?|multiply|cases)\b/i.test(
      question,
    ) &&
    /排列|组合|计数|名额|座位|选法|乘回|乘法原理|种(?:方法|可能|情况)|号码.{0,25}(?:选|乘|种)|\b(?:permutations?|combinations?|counting|ways|seats?|slots?|choices?|multiply back)\b/i.test(
      question,
    )
  )
    hints.push(
      '- 计数时先分清题设已指定取值，还是为了分类暂时固定。占用一个名额未必指定了取值。题设已指定就不再乘回。临时固定时，先确保各类互斥且覆盖全部。各类后续选法数相同时才直接乘，数量不等就分开计数再求和。',
    );
  if (!python) return hints;
  if (/\bnot\b|取反|德摩根/i.test(question) && /<=|>=|[<>≤≥]/.test(question))
    hints.push(
      '- 化简比较条件时，先交代值的适用范围。区分布尔取反和改写关系符，核对等号归哪一边，代入边界验证。',
    );
  if (
    /打印|输出|\b(?:print|output)\b/i.test(question) &&
    (/\.\s*read\s*\(/i.test(question) ||
      (/那|所以|刚才|什么时候|上面|\b(?:then|when|instead)\b/i.test(question) &&
        /\.\s*read\s*\(/i.test(previous)))
  )
    hints.push(
      '- 文件输出题先说明怎样直接打印 read() 返回的整个字符串，再区分按字符遍历字符串和按行遍历文件。对比时交代读取位置。',
    );
  if (
    /\.extend\b|\bextend\b(?=\s*(?:$|[?(？]|什么|怎么|是))|(?:列表|list).{0,15}(?:拼接|合并|\+=|\bextend\b)/i.test(
      question,
    )
  )
    hints.push(
      '- 讲列表扩展时，从相同的初始列表出发，用同一组值对比 extend 逐项加入和 append 整体加入的结果。标清原地修改及返回值。',
    );
  if (/\.count\b/i.test(question))
    hints.push(
      '- 解释列表或字符串的计数方法时，选一个匹配次数和总长度不同的例子，在同一输入上对照两个结果。',
    );
  if (
    /换行|空行|文件.{0,10}(?:几行|多少行|末行|行数)|\d+\s*行.{0,12}(?:\\n|\bn\b|结尾)|\b(?:newlines?|line breaks?|blank lines?)\b/i.test(
      question,
    )
  )
    hints.push(
      '- 解释换行时分清文件内容、逐行读取和打印效果。末行的结束符本身不会额外读出一空行，print 默认追加的换行也不会改变原文件。',
    );
  // A decimal point can be part of the number token.
  if (/(?:^|[^\w.])\d(?:_?\d)*\.[a-z_]\w*\s*\(/i.test(question))
    hints.push(
      '- 留意十进制整数字面量紧接点号的分词。即使方法存在，3.bit_length() 里的点也被读作小数点，解析时就报 SyntaxError。对照 (3).bit_length() 或变量调用，只有语法有效且对象找不到属性时才会报 AttributeError。用学生原式解释两种情况。',
    );
  return hints;
}

/** 普通课程聊天（讲概念、讲题）的讲解方法。traceBlock=false 用于不渲染 ```trace 的界面。 */
export function explainMethodSection(
  subject: ExplainSubject,
  options: Pick<SubjectHint, 'courseName' | 'courseCode' | 'problemText'> & {
    traceBlock?: boolean;
    previousQuestion?: string;
  } = {},
): string {
  const cs103 =
    subject === 'python' && CPSC_103.test([options.courseCode, options.courseName].join(' '));
  const question = options.problemText ?? '';
  const oneStep = wantsOneStep(question);
  const methods = SUBJECT_METHODS[subject]
    .filter((line) => !oneStep || !line.includes('```trace'))
    .map((line) => (options.traceBlock === false ? line.replace('```trace', '文字追踪') : line));
  return [
    '## 怎么讲清楚',
    ...COMMON,
    ...(options.traceBlock === false || oneStep ? [] : TRACE_BLOCK),
    ...methods,
    ...(subject === 'python' ? [cs103 ? CPSC_103_RECIPE : PYTHON_RECIPE] : []),
    ...questionHints(subject, question, oneStep, options.previousQuestion),
  ].join('\n');
}

/** 做题辅导（「问 Agent」）额外的引导方式，叠加在提示梯子规则上。 */
export function coachMethodSection(subject: ExplainSubject): string {
  const subjectLine: Record<ExplainSubject, string> = {
    racket:
      '- Racket 题：提示可以是“模板骨架 + 用 ... 留空”，或者对一个 check-expect 的代换过程；不给填好的函数体。',
    python:
      '- Python 题：提示可以是中文伪代码，或者对一个例子的变量追踪；不给可直接提交的完整函数。',
    math: '- 数学题：提示可以是“下一步该用的定理/变形”，或者只算出下一步的中间式；不给最终结果。',
    general: '- 提示可以是思路、伪代码或下一步的中间结果，不给最终答案。',
  };
  return [
    '## 怎么引导',
    '- 学生有作答时，按这个顺序：先用一两句话客观复述“你的代码/做法现在会做什么”（最好拿一个具体输入走一遍），再指出它和题目要求差在哪，最后问一个具体、能回答的问题，让学生自己想到下一步（不要问“你觉得呢”这种空问题）。',
    '- 指出代码位置时用行号（作答里每行前面的数字），例如“第 5 行”。',
    '- 有【自上次问 Agent 后的改动】时，先回应这次改动：改对了就直接说改对了什么，还有问题就说还差什么；不要把上一轮的话再说一遍。',
    '- 上一轮你指出的问题，在【学生当前作答】里已经没有了：那是学生改好了，说“这处你改对了”，不要说“抱歉，我上次看错了”。只有作答没有改动、而你上一轮的判断确实错了时，才简短更正一次。',
    '- 写着“作答没有改动”时，不要假装看到了新版本；直接接着上一轮往下走一小步，或请学生先改再点。',
    '- 判断缩进前先数行首空格（作答里“行号 | ”后面的空格就是代码的缩进），数清楚了再说哪一行缩进有问题；有【最近一次运行输出】或测试错误时以它为准，不要凭感觉说“会报缩进错误”。',
    subjectLine[subject],
  ].join('\n');
}

/** 给代码加行号，方便 AI 说“第 n 行”。 */
export function numberCodeLines(code: string): string {
  const lines = code.replace(/\r\n?/g, '\n').split('\n');
  const width = String(lines.length).length;
  return lines
    .map((line, index) => `${String(index + 1).padStart(width, ' ')} | ${line}`)
    .join('\n');
}

/**
 * 两次问 Agent 之间学生改了哪些行（按行比较，最多列 12 行）。
 * 没有改动或没有上一次时返回空串。
 */
export function draftChangeNote(previous: string, next: string): string {
  if (!previous.trim() || previous === next) return '';
  const before = previous.replace(/\r\n?/g, '\n').split('\n');
  const after = next.replace(/\r\n?/g, '\n').split('\n');
  // 最长公共子序列：只在几百行以内做，够用。
  if (before.length * after.length > 250_000)
    return '【自上次问 Agent 后的改动】学生改动了作答（内容较长，未逐行列出）。';
  const table: number[][] = Array.from({ length: before.length + 1 }, () =>
    new Array<number>(after.length + 1).fill(0),
  );
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        before[i] === after[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  // 先收集增删，再把“同一行只是缩进变了”配成一条，否则模型只看到两行一模一样的文字，
  // 分不清学生改了缩进，就会以为自己上一轮看错了。
  const added: Array<{ line: number; text: string }> = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      i += 1;
      j += 1;
    } else if (j < after.length && (i >= before.length || table[i][j + 1] >= table[i + 1][j])) {
      if (after[j].trim()) added.push({ line: j + 1, text: after[j] });
      j += 1;
    } else {
      if (before[i].trim()) removed.push(before[i]);
      i += 1;
    }
  }
  const indentOf = (line: string) => line.length - line.trimStart().length;
  const changes: string[] = [];
  for (const add of added) {
    const match = removed.findIndex((line) => line.trim() === add.text.trim());
    if (match >= 0) {
      const [old] = removed.splice(match, 1);
      changes.push(
        `~ 第 ${add.line} 行只改了缩进（行首空格 ${indentOf(old)} → ${indentOf(add.text)}）：${add.text.trim()}`,
      );
    } else {
      changes.push(`+ 第 ${add.line} 行（行首空格 ${indentOf(add.text)}）：${add.text.trim()}`);
    }
  }
  for (const line of removed) changes.push(`- 删去：${line.trim()}`);
  if (!changes.length) return '';
  const shown = changes.slice(0, 12).map((line) => line.slice(0, 200));
  if (changes.length > shown.length) shown.push(`……还有 ${changes.length - shown.length} 处改动`);
  return ['【自上次问 Agent 后的改动】', ...shown].join('\n');
}
