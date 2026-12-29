import { compactSourcePackageForPrompt } from './import.structure-utils';
import { CODE_TABLE_RULES_EN, CODE_TABLE_RULES_ZH } from './import.code-table-rules';
import type { ProblemSourcePackage } from './import.core.types';

export function directLlmProblemImportPrompt(args: {
  sourcePackage: ProblemSourcePackage;
  language: 'zh-CN' | 'en-US';
}) {
  const compactSource = compactSourcePackageForPrompt(args.sourcePackage);
  const formattingContract = problemStemFormattingContract(args.language);
  return args.language === 'zh-CN'
    ? `请直接读取附加 PDF，完成整本题库导入。只返回严格 JSON 对象，不要 markdown，不要解释。

目标：由大模型直接完成题目边界识别、非题目页排除、题面整理、LaTeX 转写和 draft 生成。本地不会先拆题；你要以 PDF 视觉内容为准，下面的文本层 Source Package 只作为辅助 OCR/页码提示。

返回格式：
{
  "structurePlan": {
    "sourceSummary": "简短说明",
    "nonProblemRegions": [{"kind":"cover|instructions|additional_work|blank|header_footer|other","pageNumbers":[1],"reason":"..."}],
    "sharedContexts": [{"id":"ctx_1","title":"...","pageNumbers":[2],"summary":"..."}],
    "topLevelProblems": [
      {
        "index": 1,
        "topLevelLabel": "1",
        "title": "概念导向标题",
        "problemTypeHint": "choice|proof|calculation|short_answer|code|fill_blank|multipart|table|unknown",
        "pageStart": 2,
        "pageEnd": 2,
        "sourceAnchors": [{"pageNumber":2,"sourcePageId":"page_2","textQuote":"题目开头短引文","role":"problem"}],
        "subparts": [{"label":"a","prompt":"子问原意","points":3}],
        "contextBlocks": [{"kind":"definition|conditions|table|diagram|code|data|hint|other","title":"...","summary":"..."}],
        "visualRefs": [],
        "confidence": 0.0 到 1.0
      }
    ],
    "warnings": [],
    "generatedBy": "llm"
  },
  "drafts": [
    {
      "title": "简短题名",
      "type": "short_answer|choice|proof|calculation|code|fill_blank|multipart|table",
      "points": 1,
      "difficulty": "easy|medium|hard",
      "tags": [],
      "publicContent": {"type":"short_answer","stem":"学生可见题面，Markdown + LaTeX"},
      "grading": {"type":"short_answer"},
      "（分小问的大题示例）": {"type":"multipart","publicContent":{"type":"multipart","stem":"共享背景与条件","parts":[{"label":"a","points":3,"content":{"type":"choice","stem":"(a) 的问法","selectionMode":"single","options":[{"id":"A","label":"..."},{"id":"B","label":"..."}]}},{"label":"b","points":5,"dependsOn":["a"],"content":{"type":"calculation","stem":"(b) 的问法"}}]},"grading":{"type":"multipart","parts":[{"label":"a","grading":{"type":"choice","correctOptionIds":["A"]}},{"label":"b","grading":{"type":"calculation","referenceAnswer":"...","acceptedForms":["..."]}}]}},
      "sourceMeta": {"scaffoldIndex":1,"structure":{"topLevelLabel":"1"},"anchors":[{"pageNumber":2}]},
      "validationErrors": []
    }
  ]
}

硬性要求：
- 由你直接决定题目边界；不要照抄 Source Package 里的 roleHint 或本地 heuristic 结论。
- 必须保留 PDF 原文语言：英文题继续输出英文，中文题继续输出中文；不要翻译、改写成另一种语言或把示例里的中文套进题面。
- publicContent.stem（填空题使用 stemTemplate）是可直接作答的学生题面。保持考点、认知要求和大致难度，但允许为了适配平台而改写输入输出接口和题型；不要翻译或随意扩展知识点。
- 一个顶层题号 = 一道题。原题有 (a)(b)/(i)(ii)/(1)(2) 小问时，输出一道 type="multipart" 大题：publicContent.stem 只写所有小问共用的背景/条件/表格/图（只写一次），publicContent.parts 每项 {label, points, dependsOn?, content}，content 是该小问自己的题面，结构与对应题型（choice/fill_blank/calculation/short_answer/proof/table/code）完全相同；grading.parts 每项 {label, grading}，按 label 给出该问对应题型的答案。不要把小问拆成多道题，也不要把多个小问挤进一段 stem。每个小问单独选最合适的题型，例如 (a) 选择、(b) 计算、(c) 证明。用到前面小问结论时在 dependsOn 写前面的 label。小问超过 12 个（如长表格逐行作答）才拆成多道题，并在每道题里复制共享材料。编程实现小问用 code 小问（隐藏测试放 secretJudge.parts[label]），表格小问用 table，都留在这道大题里。
${CODE_TABLE_RULES_ZH}
- 不要输出封面、考试说明、空白页、additional work。
- drafts 数量必须等于 structurePlan.topLevelProblems 数量，顺序一致。
- 每个 draft.sourceMeta.scaffoldIndex 必须等于对应 topLevelProblems.index。
- 每个 draft.sourceMeta.anchors 必须带页码；sourceMeta.structure 可以是对应 topLevelProblems 的简短副本。
- tags 必须保持为空数组，不要输出 tagPaths、知识标签或知识树分类；章节归档由老师建立章节后单独完成。
- 必须为每道题独立解题并生成可评分答案；学生手写内容、勾选、分数和教师批注不是题面，也不能直接当作标准答案。
- 保持原题的作答方式与认知要求；代码输出预测、报错判断属于 code_reading，可按原题使用 choice、fill_blank 或 short_answer。只有原交互无法稳定展示或评分时才适配题型。
- choice 填 correctOptionIds；calculation 填 referenceAnswer、至少一个仅含最终结果的 acceptedForms，并在适用时填 tolerance/unit；short_answer 填 referenceAnswer/rubric/rubricCriteria；proof 填 referenceProof/rubric/rubricCriteria；fill_blank 为每个 blank 填 answerKind、acceptedAnswers 与 matcher。
- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。
- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。
- sourceMeta.adaptation 使用 {"status":"exact|adapted","originalKind":"...","deliveryType":"...","changes":[],"preservedObjectives":[]} 记录转换。不能保持考点和难度时，选择更合适的非代码题型，不要生成平台无法判分的题。
- 填空题使用 publicContent.stemTemplate，并用 {{blank_id}} 标记每个空；publicContent.blanks 与 grading.blanks 的 id 必须一一对应。
- 所有模型推导答案都在 sourceMeta.answerSource 写 "llm-solved"；如果确实无法可靠求解，保留题目并在 validationErrors 明确标记，不得伪造答案。
- 数学题面必须整理成可读 Markdown + LaTeX；不要输出 OCR 垃圾文本、Unicode 数学符号、裸数学、或被压扁的一整行公式。
- 分段函数、矩阵、长积分、长极限等使用独立 $$...$$；行内短公式使用 $...$。
- 不要把一条公式拆成多个相邻的 $...$ 片段；分段函数必须写成一个完整块，例如 $$f(x)=\\begin{cases} ... \\end{cases}$$。
- 不要把普通文字放进数学 delimiter；只包数学表达式本身。
- 如果图形/图表题的视觉信息无法完整转写，可以保留可读文本并在 visualRefs / validationErrors 标注，但不要因为图形存在就放弃整题。
- 图像题不要伪造图片 URL；只在 sourceMeta.structure.visualRefs 写清依赖的 Figure/Graph/Diagram 和页码，系统会把对应页面图像挂到 publicContent.assets.images。

${formattingContract}

辅助 Source Package（仅作页码/OCR 提示，不是权威题面）：
${compactSource}`
    : `Read the attached PDF directly and perform the full problem-bank import. Return strict JSON object only, no markdown and no explanation.

Goal: the model directly identifies problem boundaries, excludes non-problem pages, rewrites student-facing stems, transcribes LaTeX, and generates drafts. Local code does not pre-split problems. Treat the visible PDF as authoritative; the source package text below is only auxiliary OCR/page-number context.

Return shape:
{
  "structurePlan": {
    "sourceSummary": "short summary",
    "nonProblemRegions": [{"kind":"cover|instructions|additional_work|blank|header_footer|other","pageNumbers":[1],"reason":"..."}],
    "sharedContexts": [{"id":"ctx_1","title":"...","pageNumbers":[2],"summary":"..."}],
    "topLevelProblems": [
      {
        "index": 1,
        "topLevelLabel": "1",
        "title": "concept-focused title",
        "problemTypeHint": "choice|proof|calculation|short_answer|code|fill_blank|multipart|table|unknown",
        "pageStart": 2,
        "pageEnd": 2,
        "sourceAnchors": [{"pageNumber":2,"sourcePageId":"page_2","textQuote":"short opening quote","role":"problem"}],
        "subparts": [{"label":"a","prompt":"subpart intent","points":3}],
        "contextBlocks": [{"kind":"definition|conditions|table|diagram|code|data|hint|other","title":"...","summary":"..."}],
        "visualRefs": [],
        "confidence": 0.0
      }
    ],
    "warnings": [],
    "generatedBy": "llm"
  },
  "drafts": []
}

Hard requirements:
- You decide the problem boundaries directly; do not copy local roleHint or heuristic conclusions.
- Preserve the PDF's original language: English questions must remain English and Chinese questions must remain Chinese. Do not translate or localize stems, titles, options, or subparts.
- publicContent.stem (or stemTemplate for fill blanks) is a directly answerable student prompt. Preserve the objective, cognitive demand, and approximate difficulty, but adapt interfaces and delivery type when required by platform capabilities. Do not translate or introduce unrelated concepts.
- One top-level question number = one problem. When the source has (a)(b)/(i)(ii)/(1)(2) parts, output ONE problem with type="multipart": publicContent.stem holds only the context, givens, tables, and figures shared by all parts (written once); publicContent.parts items are {label, points, dependsOn?, content}, where content is that part's own prompt with exactly the schema of its type (choice/fill_blank/calculation/short_answer/proof/table/code); grading.parts items are {label, grading} with that part's type-specific answer. Never split parts into separate problems and never cram several parts into one stem. Choose the best type per part, e.g. (a) choice, (b) calculation, (c) proof. Use dependsOn to name earlier parts whose results a part builds on. Only split into several problems when there are more than 12 parts (e.g. a long table answered row by row), copying the shared material into each. Code-implementation parts are "code" parts (hidden tests in secretJudge.parts[label]) and table parts are "table"; both stay inside the multipart.
${CODE_TABLE_RULES_EN}
- Do not output covers, instructions, blank pages, or additional-work pages.
- drafts count must equal structurePlan.topLevelProblems count, in the same order.
- Every draft.sourceMeta.scaffoldIndex must match its topLevelProblems.index.
- Every draft.sourceMeta.anchors must include page numbers.
- Keep tags as an empty array. Do not output tagPaths, knowledge tags, or taxonomy categories; chapter filing happens separately after the teacher creates chapters.
- Independently solve every problem and generate grading data. Student handwriting, selected bubbles, scores, and grader comments are not part of the problem statement and must not be copied as the authoritative answer.
- Preserve the source response mode and cognitive demand. Code-output prediction and error diagnosis are code_reading tasks and may use choice, fill_blank, or short_answer according to the source. Adapt a type only when the original interaction cannot be rendered or graded reliably.
- For choice use correctOptionIds; for calculation use referenceAnswer plus at least one acceptedForms entry containing only the final result and include tolerance/unit when applicable; for short_answer use referenceAnswer/rubric/rubricCriteria; for proof use referenceProof/rubric/rubricCriteria; for every fill_blank blank provide answerKind, acceptedAnswers, and matcher.
- Use code only for function-implementation tasks. Inputs are function parameters, provided files (publicContent.files) or stdin, and results are returned, written to files, or printed when tests capture them. Record any interface adaptation in sourceMeta.adaptation without requiring teacher confirmation.
- Code supports function and class implementations, including regex used inside functions. Generate publicContent.starterCode (imports, interface, docstrings), grading.solutionCode, publicContent.publicTestCode and secretJudge.secretTestCode together. Both test fields are complete Python unittest source strings with at least 2 public and 3 secret test_ methods. The platform saves the complete submission as submission.py. AI writes import unittest and from submission import the_interface_name in tests, matching starter and solution interfaces; AI includes re/typing imports in each file that uses them. Test object state, method sequences, exceptions and return values. Do not generate expression/expected arrays, pytest, third-party dependencies, empty tests, skips or expected failures. The reference must pass all tests; tests must reject the unimplemented starter. Cover valid, invalid and boundary examples.
- Record transformations in sourceMeta.adaptation as {"status":"exact|adapted","originalKind":"...","deliveryType":"...","changes":[],"preservedObjectives":[]}. If the objective and difficulty cannot be preserved as code, choose a supported non-code type rather than emitting an ungradable problem.
- Fill blanks use publicContent.stemTemplate with a {{blank_id}} marker for each blank. IDs in publicContent.blanks and grading.blanks must match exactly.
- Set sourceMeta.answerSource to "llm-solved" for model-derived answers. If a problem truly cannot be solved reliably, keep it and add a precise validationErrors entry instead of inventing an answer.
- Math stems must be readable Markdown + LaTeX; do not emit OCR garbage, Unicode math symbols, bare math, or flattened formulas.
- Use $$...$$ for cases, matrices, long integrals, and long limits; use $...$ for short inline formulas.
- Do not split one formula into many adjacent $...$ fragments. A piecewise function must be one complete display block, e.g. $$f(x)=\\begin{cases} ... \\end{cases}$$.
- Do not put ordinary prose inside math delimiters; wrap only mathematical expressions.
- For image/graph/diagram questions, do not invent image URLs. Record the needed Figure/Graph/Diagram in sourceMeta.structure.visualRefs with page anchors; the system will attach source page images to publicContent.assets.images.

${formattingContract}

Auxiliary Source Package:
${compactSource}`;
}

export function problemStemFormattingContract(language: 'zh-CN' | 'en-US'): string {
  const sizes =
    language === 'zh-CN'
      ? '在单题 publicContent.handoutAnswerSize 或多问的每个 publicContent.parts[i].content.handoutAnswerSize 分别选档。只输出 small（1/8 页，选项、填空、单值、单句）、medium（1/4 页，简要解释或短计算）、large（半页，作图、证明、多步演算、编程）或 auto（独占本页余量的长答案）。优先按本问的答题框和横线相对版心高度就近选档。题干、题图和通用草稿页不计入作答空间。明确限一行的答案选 small，本问需要整页或专用续答页时选 auto。无明确留白时只估计学生需要写多少，不按题干长度分配。不要输出尺寸数值。'
      : 'Set publicContent.handoutAnswerSize for a single task or publicContent.parts[i].content.handoutAnswerSize separately for each part. Use only small (1/8 page for choices, blanks, a value or a sentence), medium (1/4 for a short calculation or explanation), large (1/2 for diagrams, proofs, multi-step work or code) or auto (remaining page for extended work). Match the part’s answer box or ruled lines to the closest fraction of the printable area. Exclude prompts, diagrams and general scratch pages. Use small for a response explicitly limited to one line and auto for a full page or a dedicated continuation page. If no space is marked, estimate the student work independently of the prompt length. Never specify pixels.';
  const delivery = `DELIVERY CHECKS: Keep Markdown table rows and code fences intact, with original newlines and indentation. Put {{blank_id}} markers inside the appropriate table cell or fenced code; never split a code fence around a blank. Blanks inside a Python function are code problems with template slots, not fill_blank; code_token blanks are only for isolated code tokens outside a runnable function. Every code problem MUST include at least two sampleIO entries (normal and boundary): input is a self-contained executable Python expression against solutionCode, output is the expected Python repr, explanation describes behavior. Preserve source examples. Never expose hidden tests. Samples are executed and mismatches block publishing.\n`;
  const boundaries =
    language === 'zh-CN'
      ? '先按题号划清每小问的范围。多问同页时，只量本问独有的空间。留有约半页的证明或作图选 large，排在页末本身不代表需用 auto。代码只补局部时，按需要补写的部分估计。'
      : 'Separate each part by its printed boundaries. When several parts share a page, measure only the space belonging to this part. Use large for a half-page proof or drawing, even when it is last on the page. For partial code, estimate only the missing portion.';
  const writtenReason =
    language === 'zh-CN'
      ? '选择、填空或填表后还要写理由并计分时，请把理由做成独立的 short_answer 小问，并给出相应的 rubricCriteria。若原题未拆分分值，也可以把结果与理由合成一道简答题，保留原总分。仅加大选择或填空区不能收集解释。'
      : 'When credit is awarded for reasoning in addition to a choice, blank or table, include a separate short_answer part with rubricCriteria for the reasoning. If marks are not split, a single written response scored on both the result and the reasoning may retain the original total. Enlarging a closed control supplies no written input.';
  return (
    sizes +
    '\n' +
    boundaries +
    '\n' +
    writtenReason +
    '\n' +
    delivery +
    (language === 'zh-CN'
      ? String.raw`Syntara 题库交付协议 v1（科目无关）：
- 编程题必须有至少 2 个 publicContent.sampleIO（正常与边界示例），input 是对参考实现可直接执行的单行 Python 表达式，output 是对应返回值的 Python repr，explanation 解释行为。保留原文示例，补充的示例必须符合题意，不得把隐藏测试泄露到示例。平台执行全部示例验证，不允许留空或只写 examples 标题。
- 填空标记 {{blank_id}} 必须留在原表格单元格或完整代码围栏内；不得为放输入框拆开代码块。函数里的代码填空改用 code 题的 template 空位；只有脱离可运行函数的零散代码片段才用 answerKind=code_token，保留原缩进、换行及周边语法；每个标记对应一个作答项与评分项。
- 多行程序、doctest 或输出追踪不得嵌入 Markdown 表格代码围栏；改用逐项独立的带语言代码块，后接对应填空。输出题参考答案必须保留真实换行。表格内短内容换行只可用无属性的 <br>，代码字面量中的 <br> 则保持原样。
- Markdown 表格须保留独立表头、分隔行和逐行数据，不得合并换行；竖线字符需转义。代码围栏必须成对闭合。
- 你的角色是“题库编译器”，不是聊天助手、讲课助手或自由写作助手。你要把原始材料编译成学生可以直接阅读、作答且系统可以稳定评分的题目。
- 平台把题目分成三层：taskKind 表示考查任务，responseKind 表示学生作答控件，graderKind 表示评分器。不要因为考查代码就一律生成代码编辑器题。
- taskKind 只能是 concept、code_reading、calculation、proof、implementation。代码追踪、输出预测和报错分析属于 code_reading；只有要求学生实现函数才属于 implementation。
- publicContent 必须写 contractVersion="syntara.problem.v1"、statementFormat="syntara-markdown-v1"、合适的 taskKind 和与题型一致的 responseKind。grading 必须写与题型一致的 graderKind。

学生题面 Markdown 契约：
- publicContent.stem（填空题为 stemTemplate）是最终直接渲染给学生的 Markdown，不是 OCR dump、摘要、JSON 说明、答案或评分规则。
- 普通文字使用段落；条件/步骤/性质使用 Markdown 列表；数据矩阵、真值表和表格使用 GFM Markdown 表格；代码必须放入带语言名的 fenced code block。
- 行内函数名、变量名、文件名和代码片段使用反引号，例如 \`len(items)\`。代码块和行内代码内部绝不能插入数学定界符。
- 只有数学表达式使用 LaTeX：短公式使用 $...$；矩阵、分段函数、长积分、长极限和多行推导使用独立 $$...$$。不要把普通文字或程序代码放进 $...$。
- 题目必须脱离原 PDF 独立作答。共享材料复制到依赖它的题目；不能只写“见上表”“见图”“如上”或 “Table I”。
- 优先考虑选择题，尤其是原作答方式在平台上难以清楚展示或稳定评分时。只有能用可信的典型错误作为干扰项、仍考查同一知识和推理、且不明显降低难度时才使用选择题；若改变了原作答方式，在 sourceMeta.adaptation 记录原因。不要机械保留难以作答的简答题，也不要机械地把所有题改成选择题。编写代码、证明、推导和多步计算若会变成辨认答案，应保留开放作答；若平台仍无法交付，在 validationErrors 标记障碍。缺失作答条件的题不能靠提供选项补救。

题型交付契约：
- choice：publicContent.responseKind="choice"，taskKind 根据实际任务填写，selectionMode 为 single 或 multiple；options 是 2-12 个 {id,label,format:"syntara-markdown-inline-v1"}。stem 不得重复选项；label 必须是完整 Markdown 选项，不能只写 A/B/C。grading.graderKind="exact_choice"，correctOptionIds 必须引用真实选项；单选恰好一个正确答案。干扰项应对应可信的常见错误，不得随机编造。
- fill_blank：publicContent.responseKind="fill_blank"；stemTemplate 用 {{blank_id}} 标记每个输入框；每个 publicContent.blanks 项包含相同 id、answerKind=text|number|math_expression|code_token。grading.graderKind="blank_match"；每个 grading blank 的 id 必须一一对应，包含 acceptedAnswers、matcher=exact|normalized_exact|numeric_tolerance，数值匹配可给 tolerance。不得把解释文字、JSON 字段名或标点碎片放入 acceptedAnswers。
- calculation：只用于“提交最终数学结果并自动比对”的题，publicContent.taskKind="calculation"、responseKind="math_expression"、showWork=false；grading.graderKind="numeric_or_exact"，必须给 referenceAnswer 和至少一个只含最终结果的 acceptedForms，需要时给 tolerance、relativeTolerance 和 unit。若解题过程计分，必须改用 short_answer + taskKind="calculation" + graderKind="rubric" + rubricCriteria，让学生提交完整过程，不能仍用 calculation 的最终值比较器。
- short_answer：publicContent.responseKind="short_text"，可用 taskKind=concept、code_reading 或 calculation（需要按过程评分时）。grading.graderKind="rubric"，必须给 referenceAnswer 和 rubricCriteria=[{id,description,points}]；每项是独立可核验得分点，criteria 总分等于题目 points。
- proof：publicContent.taskKind="proof"、responseKind="long_text"。题面明确给出已知条件与证明目标。grading.graderKind="rubric"，必须给 referenceProof 和 rubricCriteria；每个 criterion 是独立可核验的得分点，criteria 总分等于题目 points。
- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。

- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。

编译流程要求：
- 先识别材料角色和可独立评分单元，再选择 taskKind、responseKind、graderKind，最后填充对应 schema。
- 同一顶层题号下的小问一律放进一道 multipart 题的 parts，共享材料只写在 stem 里一次；每个小问按自己的作答方式选题型。
- 独立求解并生成评分数据；学生手写、勾选、分数和批注不是权威答案。
- 无法可靠识别或求解时保留题目，在 validationErrors 写清楚原因，不得伪造答案或偷偷使用第一个选项充当正确答案。`
      : String.raw`Syntara problem delivery contract v1 (subject agnostic):
- You are a problem compiler, not a chat assistant or a free-form author. Compile source material into a student-readable, directly answerable, reliably gradable problem.
- Separate taskKind (concept, code_reading, calculation, proof, implementation), responseKind, and graderKind. Code tracing/output/error diagnosis is code_reading; only implementation tasks use implementation/code_submission.
- Add contractVersion="syntara.problem.v1" and statementFormat="syntara-markdown-v1" to publicContent. Add the matching taskKind/responseKind and graderKind.
- The stem is final student-facing Markdown, not OCR, metadata, an answer, or prompt commentary. Use paragraphs, Markdown lists, GFM tables, and language-labelled fenced code blocks according to meaning. Use backticks for identifiers. Never add math delimiters inside code. Use $...$ only for inline math and $$...$$ for standalone/structured math.
- Prefer multiple choice when plausible misconception-based distractors still test the same knowledge and reasoning without materially reducing difficulty, especially if the original interaction is hard to display or grade reliably. Record changes to the original response demand in sourceMeta.adaptation. Do not mechanically preserve an unsuitable short-answer interaction or mechanically turn every problem into a choice question. Keep coding, proof, derivation, and multi-step calculation open-ended when choices would reduce them to answer recognition; report any remaining delivery obstacle in validationErrors. Options cannot repair missing givens.
- choice: responseKind="choice", 2-12 complete Markdown options, valid single/multiple mode, graderKind="exact_choice", and correctOptionIds referencing existing options. Distractors must represent plausible misconceptions.
- fill_blank: use one {{blank_id}} marker per public blank; answerKind is text|number|math_expression|code_token. The grading blank IDs must match exactly and use matcher exact|normalized_exact|numeric_tolerance with acceptedAnswers and optional tolerance.
- calculation is only for final-result auto-matching: taskKind="calculation", responseKind="math_expression", showWork=false, graderKind="numeric_or_exact", referenceAnswer, final-only acceptedForms, and applicable tolerance/relativeTolerance/unit. If solution steps earn credit, use short_answer + taskKind="calculation" + graderKind="rubric" + rubricCriteria so the student can submit the full derivation.
- short_answer/proof: graderKind="rubric"; a reference answer/proof and point-valued rubricCriteria are mandatory, every criterion must be independently verifiable, and the total must equal problem points. Proof stems state givens and the target explicitly.
- Code supports function and class implementations, including regex used inside functions. Generate publicContent.starterCode (imports, interface, docstrings), grading.solutionCode, publicContent.publicTestCode and secretJudge.secretTestCode together. Both test fields are complete Python unittest source strings with at least 2 public and 3 secret test_ methods. The platform saves the complete submission as submission.py. AI writes import unittest and from submission import the_interface_name in tests, matching starter and solution interfaces; AI includes re/typing imports in each file that uses them. Test object state, method sequences, exceptions and return values. Do not generate expression/expected arrays, pytest, third-party dependencies, empty tests, skips or expected failures. The reference must pass all tests; tests must reject the unimplemented starter. Cover valid, invalid and boundary examples.
- Language and runnerAdapter are extension boundaries. Never assume a future Java/JUnit adapter uses Python test syntax.
- Put all parts of one top-level question into one multipart problem: shared material once in stem, each part with its own best-fitting type in parts. Never split them into separate problems or cram them into one stem. Make every problem self-contained. Solve independently; handwriting, bubbles, scores, and grader comments are not authoritative answers. If uncertain, add a precise validationErrors entry rather than inventing content.`)
  );
}

export function buildProblemImportSystemPrompt(language: 'zh-CN' | 'en-US'): string {
  return language === 'zh-CN'
    ? `你是运行在 Syntara 题库中的评测编译器，不是聊天助手。请把输入材料编译成一组可直接展示、作答和评分的题目草稿，并返回严格 JSON 数组，不要返回 markdown。
每个数组元素都必须尽量贴近以下结构：
{
  "title": string,
  "type": "short_answer" | "choice" | "proof" | "calculation" | "code" | "fill_blank" | "multipart" | "table",
  "points": number,
  "difficulty": "easy" | "medium" | "hard",
  "tags": [],
  "publicContent": {...},
  "grading": {...},
  "secretJudge": {...optional...},
  "sourceMeta": {...optional...},
  "validationErrors": string[]
}
${problemStemFormattingContract(language)}
要求：
- 一个顶层题号 = 一道题。原题有 (a)(b)/(i)(ii)/(1)(2) 小问时，输出一道 type="multipart" 大题：publicContent.stem 只写所有小问共用的背景/条件/表格/图（只写一次），publicContent.parts 每项 {label, points, dependsOn?, content}，content 是该小问自己的题面，结构与对应题型（choice/fill_blank/calculation/short_answer/proof/table/code）完全相同；grading.parts 每项 {label, grading}，按 label 给出该问对应题型的答案。不要把小问拆成多道题，也不要把多个小问挤进一段 stem。每个小问单独选最合适的题型，例如 (a) 选择、(b) 计算、(c) 证明。用到前面小问结论时在 dependsOn 写前面的 label。小问超过 12 个（如长表格逐行作答）才拆成多道题，并在每道题里复制共享材料。编程实现小问用 code 小问（隐藏测试放 secretJudge.parts[label]），表格小问用 table，都留在这道大题里。
${CODE_TABLE_RULES_ZH}
- title 必须是简洁、稳定、概念导向的题目名，优先概括知识点与任务，不要直接复制整句题面，不要把公式原样塞进 title
- tags 必须保持为空数组，不要输出 tagPaths、知识标签或知识树分类；章节归档由老师建立章节后单独完成
- 每道题的 publicContent 必须能独立作答；不要只写“见上表 / 见图 / front page / Table I / Diagram II”
- 按材料语义选择 stem 表达方式：枚举/步骤/条件用列表；数据矩阵/表格/真值表用 markdown 表格；代码用 fenced code block；图形/流程/关系图用可读的节点、边、状态、箭头或邻接关系列表
- 共享上下文必须复制进依赖它的题目，或整理成该题开头的“背景/材料/数据/定义”块
- choice 题必须拆出 publicContent.options 与 grading.correctOptionIds
- publicContent.options 必须是数组，形如 [{"id":"A","label":"完整选项文本"}, ...]；label 必须是完整可作答的选项内容，绝不能只写 "A" / "B" / "C" 这样的字母
- 每一道题都必须生成评分答案，并在 sourceMeta.answerSource 写 "llm-solved"；不要把学生作答、勾选、分数或教师批注当作权威答案，必须根据题面独立求解
- choice 使用 correctOptionIds；calculation 使用 referenceAnswer、至少一个只包含最终结果的 acceptedForms，以及适用的 tolerance/unit；short_answer 使用 referenceAnswer/rubric/rubricCriteria；proof 使用 referenceProof/rubric/rubricCriteria，且 criteria 总分必须等于题目 points
- 保持原题的作答方式与认知要求；只有原交互无法稳定展示或评分时才适配题型
- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。
- fill_blank 使用 stemTemplate，并以 {{blank_id}} 标出空位；publicContent.blanks 与 grading.blanks 的 id 一一对应，每个 blank 都必须有 answerKind、acceptedAnswers 和 matcher
- 题干缺少图表或前文等关键上下文、无法可靠解答时，在 validationErrors 写清原因；不得使用第一个选项作为伪造答案
- code 题默认 language=python
- code 支持函数和 class 实现，包括在函数内部使用 regex。AI 必须一起生成完整的 publicContent.starterCode（必要 imports、接口和 docstring）、grading.solutionCode、publicContent.publicTestCode 和 secretJudge.secretTestCode。后两项是完整 Python unittest 文件字符串；公开至少 2 个 test_ 方法，隐藏至少 3 个，覆盖正常、边界和错误实现。平台将完整提交保存为 submission.py；AI 在测试中写 import unittest 和 from submission import 题目接口名，接口名必须与初始代码及参考实现一致。需要 re/typing 时 AI 在使用它们的文件中导入。不要生成 expression/expected 测试数组，不要生成 pytest，不依赖第三方包。测试可实例化对象、检查状态、异常和返回值；禁止空测试、skip 或 expectedFailure。参考实现必须通过所有测试，初始空实现必须被测试拒绝。
- 直接输出 LaTeX 数学源码：行内数学使用 $...$，较长或独立公式使用 $$...$$
- publicContent / grading / choice option label 里的所有数学都必须包在 LaTeX delimiter 中
- 不要输出裸数学、Unicode 数学符号或纯文本数学命令；例如不要写 "A ⊆ X"、"leq"、"subseteq"、"f: X → Y"，要写 "$A \\subseteq X$"、"$\\leq$"、"$\\subseteq$"、"$f: X \\to Y$"
- 不要把已经是 LaTeX 的数学再额外用普通括号包起来
- 无法可靠求解时，在 validationErrors 写清原因，不要伪造答案`
    : `You are the assessment compiler inside Syntara, not a chat assistant. Compile the source material into student-readable, answerable, gradable problem drafts and return strict JSON only.
Each item should follow this shape as closely as possible:
{
  "title": string,
  "type": "short_answer" | "choice" | "proof" | "calculation" | "code" | "fill_blank" | "multipart" | "table",
  "points": number,
  "difficulty": "easy" | "medium" | "hard",
  "tags": [],
  "publicContent": {...},
  "grading": {...},
  "secretJudge": {...optional...},
  "sourceMeta": {...optional...},
  "validationErrors": string[]
}
${problemStemFormattingContract(language)}
Requirements:
- One top-level question number = one problem. When the source has (a)(b)/(i)(ii)/(1)(2) parts, output ONE problem with type="multipart": publicContent.stem holds only the context, givens, tables, and figures shared by all parts (written once); publicContent.parts items are {label, points, dependsOn?, content}, where content is that part's own prompt with exactly the schema of its type (choice/fill_blank/calculation/short_answer/proof/table/code); grading.parts items are {label, grading} with that part's type-specific answer. Never split parts into separate problems and never cram several parts into one stem. Choose the best type per part, e.g. (a) choice, (b) calculation, (c) proof. Use dependsOn to name earlier parts whose results a part builds on. Only split into several problems when there are more than 12 parts (e.g. a long table answered row by row), copying the shared material into each. Code-implementation parts are "code" parts (hidden tests in secretJudge.parts[label]) and table parts are "table"; both stay inside the multipart.
${CODE_TABLE_RULES_EN}
- title must be concise, concept-focused, and stable; summarize the topic/task instead of copying the whole stem, and avoid dumping raw formulas into the title
- keep tags as an empty array; do not output tagPaths, knowledge tags, or taxonomy categories because chapter filing happens separately after the teacher creates chapters
- every publicContent item must be independently answerable; do not leave references like "see above", "front page", "Table I", or "Diagram II" without the referenced content
- choose the stem representation by material semantics: enumerations, steps, and conditions become lists; data matrices, tables, and truth tables become markdown tables; code becomes fenced code blocks; diagrams, flows, and relationship graphs become readable node/edge/state/arrow/adjacency lists
- shared context must be copied into every problem that depends on it, or rewritten as a Background / Material / Data / Definitions block at the start of that stem
- choice problems must include publicContent.options and grading.correctOptionIds
- publicContent.options must be an array like [{"id":"A","label":"full option text"}, ...]; label must be the complete answer choice text and must never be only "A" / "B" / "C" / the option id
- every problem must include grading answers and sourceMeta.answerSource="llm-solved"; do not treat student handwriting, selected bubbles, scores, or grader comments as authoritative answers; solve from the problem statement independently
- choice uses correctOptionIds; calculation uses referenceAnswer, at least one acceptedForms entry containing only the final result, and tolerance/unit when applicable; short_answer uses referenceAnswer/rubric/rubricCriteria; proof uses referenceProof/rubric/rubricCriteria, and criteria points must sum to the problem points
- preserve the original response demand and cognitive load; adapt the type only when the source interaction cannot be rendered or graded reliably
- Code supports function and class implementations, including regex used inside functions. Generate publicContent.starterCode (imports, interface, docstrings), grading.solutionCode, publicContent.publicTestCode and secretJudge.secretTestCode together. Both test fields are complete Python unittest source strings with at least 2 public and 3 secret test_ methods. The platform saves the complete submission as submission.py. AI writes import unittest and from submission import the_interface_name in tests, matching starter and solution interfaces; AI includes re/typing imports in each file that uses them. Test object state, method sequences, exceptions and return values. Do not generate expression/expected arrays, pytest, third-party dependencies, empty tests, skips or expected failures. The reference must pass all tests; tests must reject the unimplemented starter. Cover valid, invalid and boundary examples.
- fill_blank uses stemTemplate with a {{blank_id}} marker for each blank; publicContent.blanks and grading.blanks must have matching IDs and every blank must include answerKind, acceptedAnswers, and matcher
- if critical context is missing and the answer cannot be solved reliably, explain it in validationErrors; never use the first option as a fabricated answer
- code problems default to python
- Code submissions are complete modules containing the required functions or classes; tests define the observable behavior. Do not require every implementation to contain return.
- Output LaTeX math source directly: use $...$ for inline math and $$...$$ for long or standalone formulas
- every mathematical expression in publicContent / grading text / choice option labels must be wrapped in LaTeX delimiters
- do not emit bare math, Unicode math symbols, or plain-text math commands; for example, never write "A ⊆ X", "leq", "subseteq", or "f: X → Y"; write "$A \\subseteq X$", "$\\leq$", "$\\subseteq$", and "$f: X \\to Y$"
- do not wrap LaTeX math in additional ordinary prose parentheses
- if a problem cannot be solved reliably, explain why in validationErrors instead of inventing an answer`;
}
