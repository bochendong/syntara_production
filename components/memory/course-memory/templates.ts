import type { PublicMemoryView, CourseTemplateView } from './types';

function splitMarkdownSections(markdown: string): Array<{ heading: string; body: string }> {
  const headingMatches = [...markdown.matchAll(/^#{2,4}\s+(.+?)\s*$/gm)];
  if (headingMatches.length === 0) return [{ heading: '全文', body: markdown }];

  return headingMatches.map((match, index) => {
    const start = (match.index || 0) + match[0].length;
    const end = headingMatches[index + 1]?.index ?? markdown.length;
    return {
      heading: match[1].trim(),
      body: markdown.slice(start, end).trim(),
    };
  });
}

function sectionBody(sections: Array<{ heading: string; body: string }>, labels: string[]): string {
  const normalizedLabels = labels.map((label) => label.toLowerCase());
  const section = sections.find((item) => {
    const heading = item.heading.toLowerCase();
    return normalizedLabels.some((label) => heading.includes(label));
  });
  return section?.body.trim() || '';
}

function inferTemplateCategory(memory: PublicMemoryView): string {
  const text = `${memory.title}\n${memory.text}`.toLowerCase();
  if (/课程|course/.test(memory.title)) return '课程总模板';
  if (/证明|proof|induction|contradiction|lemma/.test(text)) return '证明模板';
  if (/essay|thesis|quote|close reading|论文|短文|论点/.test(text)) return 'Essay 模板';
  if (/计算|求值|integral|derivative|formula|substitution|simplify/.test(text)) {
    return '计算模板';
  }
  if (/trace|diagram|memory model|state table|求值顺序|画图/.test(text)) {
    return 'Trace / Diagram 模板';
  }
  if (
    /@template|htdf|htdd|racket|function|helper|recursion|fold|map|filter|代码|programming|cpsc|csc/.test(
      text,
    )
  ) {
    return 'Programming / Design 模板';
  }
  if (/case|analysis|compare|对比|案例/.test(text)) return 'Case Analysis 模板';
  return 'Concept Explanation 模板';
}

function cleanedMemoryTitle(title: string): string {
  return title
    .replace(/公共记忆/g, '')
    .replace(/共有记忆/g, '')
    .replace(/课程/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasGenerativeRecursionSignal(text: string): boolean {
  return /generative recursion|\bgenrec\b|generated next|generated problem|next-problems|next states/.test(
    text,
  );
}

function inferTemplateTitle(memory: PublicMemoryView, explicitTitle?: string): string {
  const rawTitle = explicitTitle?.trim() || cleanedMemoryTitle(memory.title);
  const title = memory.title.toLowerCase();
  const text = `${memory.title}\n${memory.text}`.toLowerCase();
  if (explicitTitle) return rawTitle;
  if (/课程|course/.test(memory.title)) return '课程答题总模板';
  if (/abstract functions|abstract|filter|map|build-list|fold/.test(title)) {
    return 'Abstract Function 选择模板';
  }
  if (/tail recursion|accumulator|worklist/.test(title)) {
    return 'Accumulator / Worklist 模板';
  }
  if (/mutual reference|trees|listofnode|tree/.test(title)) return 'Mutual Reference 模板';
  if (/two one-of|2-one-of/.test(title)) return 'Two One-of Cross-product 模板';
  if (/encapsulated|local/.test(title)) return 'Encapsulated Local Helper 模板';
  if (hasGenerativeRecursionSignal(title)) return 'Generative Recursion 模板';
  if (/recursion\/bst|bst/.test(title)) return 'BST Structural Recursion 模板';
  if (/reference\/self-reference|self-reference/.test(title)) {
    return 'Reference / Self-reference 模板';
  }
  if (/racket/.test(title)) return 'Racket 求值与表达式模板';
  if (/htdf|htdd/.test(title) || /htdf\/htdd/.test(text)) return 'HtDF / HtDD 设计配方模板';
  if (/abstract functions|filter|map|build-list|fold/.test(text)) {
    return 'Abstract Function 选择模板';
  }
  if (/tail recursion|accumulator|worklist/.test(text)) {
    return 'Accumulator / Worklist 模板';
  }
  if (/mutual reference|listofnode|tree|trees/.test(text)) return 'Mutual Reference 模板';
  if (/two one-of|2-one-of/.test(text)) return 'Two One-of Cross-product 模板';
  if (/encapsulated|local/.test(text)) return 'Encapsulated Local Helper 模板';
  if (hasGenerativeRecursionSignal(text)) return 'Generative Recursion 模板';
  if (/bst/.test(text)) return 'BST Structural Recursion 模板';
  if (/reference|self-reference/.test(text)) return 'Reference / Self-reference 模板';
  if (/racket/.test(text)) return 'Racket 求值与表达式模板';
  return rawTitle ? `${rawTitle} 模板` : '课程解题模板';
}

export function markdownLines(lines: string[]): string {
  return lines.join('\n');
}

function defaultTemplateText(title: string, category: string): string {
  if (title.includes('课程答题总模板')) {
    return markdownLines([
      '1. 判断题型：代码设计、求值、证明、计算、essay、trace，还是概念解释。',
      '2. 选择 1-3 个课程模板，而不是只检索相似文字。',
      '3. 检查本课程限制：已学工具、格式、命名、禁止事项。',
      '4. 按模板输出答案：先给可提交/可检查结果，再解释关键理由。',
      '5. 最后用课程验收清单检查一次。',
    ]);
  }

  if (title.includes('HtDF') || title.includes('HtDD')) {
    return markdownLines([
      '```racket',
      '(@htdf function-name)',
      '(@signature InputType -> OutputType)',
      ';; purpose statement',
      '(check-expect (function-name example-input) expected-output)',
      '',
      '; (define (function-name x) stub-value) ;stub',
      '',
      '(@template-origin <main-template-origin>)',
      '',
      '(define (function-name x)',
      '  ...)',
      '```',
    ]);
  }

  if (title.includes('Abstract Function')) {
    return markdownLines([
      '```racket',
      '(@template-origin use-abstract-fn)',
      '',
      '(define (function-name data)',
      '  (filter predicate data)) ; keep elements',
      '',
      '(define (function-name data)',
      '  (map transformer data)) ; transform each element',
      '',
      '(define (function-name n)',
      '  (build-list n builder)) ; generate from indices',
      '',
      '(define (function-name data)',
      '  (foldr combiner base data)) ; combine into one result',
      '',
      ';; compose more than one abstract function',
      '(@template-origin use-abstract-fn fn-composition)',
      '',
      '(define (function-name data)',
      '  (foldr combiner base',
      '         (map transformer',
      '              (filter predicate data))))',
      '```',
    ]);
  }

  if (title.includes('Accumulator') || title.includes('Worklist')) {
    return markdownLines([
      '```racket',
      '(@template-origin (listof X) accumulator)',
      '',
      '(define (function-name lox0)',
      '  (local [(define (fn-for-lox lox acc)',
      '            ;; acc is ...',
      '            (cond [(empty? lox) acc]',
      '                  [else',
      '                   (fn-for-lox (rest lox)',
      '                               (... (first lox) acc))]))]',
      '    (fn-for-lox lox0 initial-acc)))',
      '```',
    ]);
  }

  if (title.includes('Mutual Reference')) {
    return markdownLines([
      '```racket',
      '(@template-origin Node ListOfNode)',
      '',
      '(define (fn-for--node n)',
      '  (... (node-label n)',
      '       (fn-for--lon (node-children n))))',
      '',
      '(define (fn-for--lon lon)',
      '  (cond [(empty? lon) (...)]',
      '        [else',
      '         (... (fn-for--node (first lon))',
      '              (fn-for--lon (rest lon)))]))',
      '```',
    ]);
  }

  if (title.includes('Two One-of')) {
    return markdownLines([
      '1. 先列出两个 one-of 输入的 cross-product table。',
      '2. 为每个格子写结果。',
      '3. 合并结果相同的格子。',
      '4. 把合并后的格子翻译成 cond 分支。',
      '5. 不要在这个模板里自动加入 local 或 encapsulated。',
      '',
      '|        | B case 1 | B case 2 |',
      '| ------ | -------- | -------- |',
      '| A case 1 | result | result |',
      '| A case 2 | result | result |',
    ]);
  }

  if (title.includes('Encapsulated')) {
    return markdownLines([
      '1. 公开函数保留完整 HtDF 设计，只暴露一个入口。',
      '2. local 中放只服务当前公开函数的 helper。',
      '3. hidden helper 使用课程命名习惯，例如 `function-name--data` 或 `fn-for--data`。',
      '4. 只有题目/source/template 要求封装模板时，`@template-origin` 才加 `encapsulated`。',
      '5. 普通 short local helper 不自动等于 encapsulated template。',
      '',
      '```racket',
      '(@template-origin MainTemplate encapsulated)',
      '',
      '(define (function-name x0)',
      '  (local [(define (function-name--x x)',
      '            ...)]',
      '    (function-name--x x0)))',
      '```',
    ]);
  }

  if (title.includes('Generative Recursion')) {
    return markdownLines([
      '```racket',
      '(@htdf function-name)',
      '',
      '(@template-origin genrec)',
      ';; Termination argument',
      ';; Base Case: <condition that stops recursion>',
      ';; reduction step: <how the recursive problem gets smaller>',
      ';; argument: <why repeated reduction eventually reaches the base case>',
      '',
      '(define (function-name problem)',
      '  (cond [(base-case? problem) (... problem)]',
      '        [else',
      '         (... (function-name (smaller/generated-problem problem)))]))',
      '```',
      '',
      '纯 generative recursion 的重点是递归输入由规则生成，并且必须写 termination argument；failure-result search 还需要 try-catch local result pattern。',
    ]);
  }

  if (title.includes('BST')) {
    return markdownLines([
      '```racket',
      '(define (fn-for-bst t key)',
      '  (cond [(false? t) (...)]',
      '        [(= key (node-key t)) (... t)]',
      '        [(< key (node-key t))',
      '         (fn-for-bst (node-left t) key)]',
      '        [else',
      '         (fn-for-bst (node-right t) key)]))',
      '```',
    ]);
  }

  if (title.includes('Reference / Self-reference')) {
    return markdownLines([
      '先写/读取 HTDD，再从数据定义推模板：',
      '',
      '```racket',
      ';; Y is ...',
      ';; template rule: depends on Y data definition',
      '',
      '(define (fn-for-y y)',
      '  ...)',
      '',
      '(define-struct x (primitive-field y-field))',
      ';; X is (make-x Primitive Y)',
      ';; template rules: compound, ref',
      '',
      '(define (fn-for-x x)',
      '  (... (x-primitive-field x)',
      '       (fn-for-y (x-y-field x))))',
      '',
      ';; ListOfX is one of:',
      ';; - empty',
      ';; - (cons X ListOfX)',
      ';; template rules: one-of, ref, self-ref',
      '',
      '(define (fn-for-lox lox)',
      '  (cond [(empty? lox) (...)]',
      '        [else',
      '         (... (fn-for-x (first lox))',
      '              (fn-for-lox (rest lox)))]))',
      '```',
    ]);
  }

  if (title.includes('Racket')) {
    return markdownLines([
      '1. 找 operator。',
      '2. 找 operands。',
      '3. 按 DrRacket 规则先把需要求值的 operand 化成 value。',
      '4. 应用 operator。',
      '5. 对 if/cond，只继续被选中的 branch。',
    ]);
  }

  if (category === '证明模板') {
    return markdownLines([
      '1. Claim：明确要证明什么。',
      '2. Given：列出已知条件和定义。',
      '3. Strategy：选择直接证明、反证、归纳或分情况。',
      '4. Steps：每一步引用定义、定理或前一步结果。',
      '5. Conclusion：回扣原命题。',
    ]);
  }

  if (category === '计算模板') {
    return markdownLines([
      '1. Identify：识别题型和可用公式。',
      '2. Set up：写出代入前的表达式。',
      '3. Substitute：代入已知量。',
      '4. Simplify：逐步化简。',
      '5. Check：检查单位、定义域、符号或边界条件。',
    ]);
  }

  if (category === 'Essay 模板') {
    return markdownLines([
      '1. Thesis：一句话回答题目。',
      '2. Evidence：引用文本、案例或课程概念。',
      '3. Analysis：解释证据为什么支持 thesis。',
      '4. Counterpoint：必要时处理反例或限制。',
      '5. Closing：回到题目，不另起新话题。',
    ]);
  }

  return markdownLines([
    '1. Definition：先给准确概念。',
    '2. Intuition：用一句话解释它在解决什么问题。',
    '3. Example：给一个短例子。',
    '4. Non-example：指出一个容易混淆但不属于它的情况。',
    '5. Check：给学生一个判断问题。',
  ]);
}

function defaultExampleText(title: string, category: string): string {
  if (title.includes('课程答题总模板')) {
    return '学生问“这个函数怎么设计”时，先识别为代码设计题，再选择 HtDF + 对应数据模板；如果题目来自第 07 章，再检查是否应该用 `use-abstract-fn`。';
  }

  if (title.includes('HtDF') || title.includes('HtDD')) {
    return markdownLines([
      '```racket',
      '(@htdf double)',
      '(@signature Number -> Number)',
      ';; produce n doubled',
      '(check-expect (double 3) 6)',
      '',
      '; (define (double n) 0) ;stub',
      '',
      '(@template-origin Number)',
      '',
      '(define (double n)',
      '  (* 2 n))',
      '```',
    ]);
  }

  if (title.includes('Abstract Function')) {
    return markdownLines([
      '```racket',
      '(@template-origin use-abstract-fn)',
      '',
      '(define (positives lon)',
      '  (filter positive? lon))',
      '```',
      '',
      '函数组合例子：',
      '',
      '```racket',
      '(@template-origin use-abstract-fn fn-composition)',
      '',
      '(define (sum-positive-doubles lon)',
      '  (foldr + 0',
      '         (map (lambda (n) (* 2 n))',
      '              (filter positive? lon))))',
      '```',
    ]);
  }

  if (title.includes('Accumulator') || title.includes('Worklist')) {
    return markdownLines([
      '```racket',
      '(define (sum lon0)',
      '  (local [(define (sum--lon lon acc)',
      '            ;; acc is the sum of numbers already seen',
      '            (cond [(empty? lon) acc]',
      '                  [else',
      '                   (sum--lon (rest lon)',
      '                              (+ (first lon) acc))]))]',
      '    (sum--lon lon0 0)))',
      '```',
    ]);
  }

  if (title.includes('Mutual Reference')) {
    return markdownLines([
      '```racket',
      '(define (count--node n)',
      '  (+ 1 (count--lon (node-children n))))',
      '',
      '(define (count--lon lon)',
      '  (cond [(empty? lon) 0]',
      '        [else',
      '         (+ (count--node (first lon))',
      '            (count--lon (rest lon)))]))',
      '```',
    ]);
  }

  if (title.includes('Two One-of')) {
    return '如果两个输入都是 one-of，先画表：行是第一个输入的 cases，列是第二个输入的 cases。比如 traffic-light + traffic-light，可以先填 3x3 表，再把结果相同的格子合并成 cond 分支。';
  }

  if (title.includes('Encapsulated')) {
    return markdownLines([
      '```racket',
      '(@template-origin Node ListOfNode encapsulated)',
      '',
      '(define (count-nodes n0)',
      '  (local [(define (count-nodes--node n)',
      '            (+ 1 (count-nodes--lon (node-children n))))',
      '',
      '          (define (count-nodes--lon lon)',
      '            (cond [(empty? lon) 0]',
      '                  [else',
      '                   (+ (count-nodes--node (first lon))',
      '                      (count-nodes--lon (rest lon)))]))]',
      '    (count-nodes--node n0)))',
      '```',
    ]);
  }

  if (title.includes('Generative Recursion')) {
    return markdownLines([
      '```racket',
      '(@htdf escher-square)',
      '',
      '(@template-origin genrec)',
      ';; Termination argument',
      ';; Base Case: l <= CUTOFF',
      ';; reduction step: l / 2',
      ';; argument: since CUTOFF > 0, repeatedly dividing by 2 will',
      ';;           eventually be <= CUTOFF',
      '',
      '(define (escher-square l)',
      '  (local [(define (draw-piece l)',
      '            (above (beside (one-quarter l)',
      '                           (rotate 90 (one-quarter l)))',
      '                   (beside (rotate 90 (one-quarter l))',
      '                           (one-quarter l))))]',
      '    (cond [(<= l CUTOFF) (draw-piece l)]',
      '          [else',
      '           (overlay (escher-square (/ l 2))',
      '                    (draw-piece l))])))',
      '```',
    ]);
  }

  if (title.includes('BST')) {
    return '查找 key=7 时，如果当前节点 key=10，只需要去 left subtree；不用同时搜索左右两边，因为 BST invariant 已经排除了右边。';
  }

  if (title.includes('Reference / Self-reference')) {
    return markdownLines([
      '来自第 03 本原文的 `Gift` / `Package` 和 `ListOfGift` 例子：',
      '',
      '```racket',
      '(define-struct gift (name price))',
      ';; Gift is (make-gift String Number)',
      '',
      '(define-struct package (label content))',
      ';; Package is (make-package String Gift)',
      '',
      '(define (fn-for-package p)',
      '  (... (package-label p)',
      '       (fn-for-gift (package-content p))))',
      '',
      ';; ListOfGift is one of:',
      ';; - empty',
      ';; - (cons Gift ListOfGift)',
      '',
      '(define (fn-for-log log)',
      '  (cond [(empty? log) (...)]',
      '        [else',
      '         (... (fn-for-gift (first log))',
      '              (fn-for-log (rest log)))]))',
      '```',
      '',
      '`Package.content` 是 `Gift`，所以是 reference/helper call；`ListOfGift.rest` 还是 `ListOfGift`，所以是 self-reference/recursive call。',
    ]);
  }

  if (title.includes('Racket')) {
    return '例：`(+ (* 2 3) 4)` 先算 `(* 2 3)` 得到 `6`，再算 `(+ 6 4)` 得到 `10`。';
  }

  if (category === '证明模板') {
    return '证明“两个偶数之和是偶数”：设 `a=2m`，`b=2n`，则 `a+b=2(m+n)`，所以仍然是偶数。';
  }

  if (category === '计算模板') {
    return '积分计算题先识别可用公式，再写 setup，例如 `∫2x dx = x^2 + C`，最后检查求导是否回到 `2x`。';
  }

  if (category === 'Essay 模板') {
    return '题目问某段文本如何表现 alienation：先给 thesis，再引用一个短句，分析 diction 或 image 如何支持 thesis。';
  }

  return '解释 recursion 时，可以先定义“函数调用自己处理更小问题”，再用 ListOf 的 empty/cons 例子说明。';
}

function templateSectionText(
  sections: Array<{ heading: string; body: string }>,
  labels: string[],
): string {
  return sectionBody(sections, labels).trim();
}

function buildTemplateView(
  memory: PublicMemoryView,
  index: number,
  explicit?: { title: string; body: string },
): CourseTemplateView {
  const sourceText = explicit?.body || memory.text;
  const sections = splitMarkdownSections(sourceText);
  const core = sectionBody(sections, ['核心概念', '解题步骤', 'steps', 'procedure', '课程主线']);
  const summarySource = core || sourceText;
  const title = inferTemplateTitle(memory, explicit?.title);
  const category = inferTemplateCategory(memory);
  const templateText =
    templateSectionText(sections, [
      '可套用模板',
      '模板骨架',
      '模板',
      'template',
      'output contract',
    ]) || defaultTemplateText(title, category);
  const exampleText =
    templateSectionText(sections, ['例子', '示例', 'example']) ||
    defaultExampleText(title, category);

  return {
    id: `${memory.id}:template:${index}`,
    title,
    category,
    sourceLabel: memory.sourceLabel,
    sourceTitle: memory.title,
    notebookName: memory.notebookName,
    summary: summarySource.trim(),
    templateText,
    exampleText,
    sourceMemoryId: memory.id,
    updatedAt: memory.updatedAt,
  };
}

function explicitTemplateBlocks(memory: PublicMemoryView): Array<{ title: string; body: string }> {
  return splitMarkdownSections(memory.text)
    .map((section) => {
      const match = section.heading.match(/^(?:template|模板)\s*[:：-]?\s*(.+)?$/i);
      if (!match) return null;
      return {
        title: match[1]?.trim() || cleanedMemoryTitle(memory.title),
        body: section.body,
      };
    })
    .filter((block): block is { title: string; body: string } => Boolean(block));
}

function inferredTemplateBlocks(memory: PublicMemoryView): Array<{ title: string; body: string }> {
  const text = `${memory.title}\n${memory.text}`.toLowerCase();
  if (/two one-of|2-one-of/.test(text) && /encapsulated|local/.test(text)) {
    return [
      {
        title: 'Two One-of Cross-product 模板',
        body: memory.text,
      },
      {
        title: 'Encapsulated Local Helper 模板',
        body: memory.text,
      },
    ];
  }
  if (hasGenerativeRecursionSignal(text)) {
    return [
      {
        title: 'Generative Recursion 模板',
        body: memory.text,
      },
    ];
  }
  return [];
}

export function collectCourseTemplates(memories: PublicMemoryView[]): CourseTemplateView[] {
  const templates = memories.flatMap((memory) => {
    const explicitBlocks = explicitTemplateBlocks(memory);
    if (explicitBlocks.length > 0) {
      return explicitBlocks.map((block, index) => buildTemplateView(memory, index, block));
    }
    const inferredBlocks = inferredTemplateBlocks(memory);
    if (inferredBlocks.length > 0) {
      return inferredBlocks.map((block, index) => buildTemplateView(memory, index, block));
    }
    return [buildTemplateView(memory, 0)];
  });

  return templates.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function courseTemplateDedupeKey(template: CourseTemplateView): string {
  return `${template.category.trim().toLowerCase()}::${template.title.trim().toLowerCase()}`;
}

function courseTemplateMergeScore(template: CourseTemplateView): number {
  const sourceText = `${template.sourceTitle} ${template.notebookName || ''}`.toLowerCase();
  let score = template.templateText.length + template.exampleText.length;

  if (template.sourceLabel === '课程模板库') score += 20_000;
  if (template.sourceTitle.includes('手工总结模板')) score += 10_000;

  if (template.title.includes('Generative Recursion')) {
    if (/search|generative recursion|backtracking/.test(sourceText)) score += 4_000;
    if (/htdf|htdd/.test(sourceText)) score -= 1_000;
  }

  return score;
}

export function mergeDuplicateCourseTemplates(
  templates: CourseTemplateView[],
): CourseTemplateView[] {
  const groups = new Map<string, CourseTemplateView[]>();
  const orderedKeys: string[] = [];

  for (const template of templates) {
    const key = courseTemplateDedupeKey(template);
    const group = groups.get(key);
    if (group) {
      group.push(template);
    } else {
      groups.set(key, [template]);
      orderedKeys.push(key);
    }
  }

  return orderedKeys.map((key) => {
    const group = groups.get(key) || [];
    if (group.length <= 1) return group[0];

    const sortedGroup = [...group].sort((a, b) => {
      const scoreDelta = courseTemplateMergeScore(b) - courseTemplateMergeScore(a);
      if (scoreDelta !== 0) return scoreDelta;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    const primary = sortedGroup[0];
    const sourceTitles = Array.from(new Set(group.map((item) => item.sourceTitle).filter(Boolean)));
    const sourceNote = sourceTitles.length > 1 ? `合并来源：${sourceTitles.join('、')}` : undefined;

    return {
      ...primary,
      sourceTitle: sourceTitles.length > 1 ? '多个来源' : primary.sourceTitle,
      summary:
        sourceNote && !primary.summary.includes(sourceNote)
          ? `${primary.summary.trim()}\n\n${sourceNote}`
          : primary.summary,
      updatedAt: Math.max(...group.map((item) => item.updatedAt || 0)) || primary.updatedAt,
    };
  });
}
