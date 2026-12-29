import type { NotebookProblemPartPublicContent, NotebookProblemPublicContent } from './schema';
import { memoryDiagramBlankIds } from './memory-diagram';
import { readAnswerSize, type WordAnswerSize } from '../word-answer-size';

function extendedProof(stem: string) {
  if (/\b(?:extended proof|full page)\b|逐行推导|形式推演|整页证明/i.test(stem)) return true;
  if (
    /\bdirect proof\b|直接证明/i.test(stem) &&
    /\b(?:proof by contradiction|contrapositive)\b|反证法/i.test(stem) &&
    /\b(?:combination|combine|both)\b|结合|同时使用/i.test(stem)
  )
    return true;
  // The base case, induction hypothesis and inductive step need their own lines.
  if (
    /\binduction\b|归纳法/i.test(stem) &&
    !/\b(?:only|just) (?:the )?(?:base case|inductive step|hypothesis)\b|仅(?:证明|写出)(?:基础|归纳)步骤/i.test(
      stem,
    )
  )
    return true;
  // Formalizing an argument *and* proving it takes more space than either
  // task alone. A quantified derivation also needs lines for subproofs.
  const formalize = /logical forms?|formaliz[ae]|symboliz[ae]|符号化|形式化|逻辑形式/i.test(stem);
  const validity = /\b(?:validity|valid|counter-?example|full proof)\b|有效性|反例|完整证明/i.test(
    stem,
  );
  const derivation = /derivation|natural deduction|逐行证明|自然演绎/i.test(stem);
  const quantified = /[∀∃]|\\(?:forall|exists)\b|\b(?:quantifiers?|theorem)\b|量词|定理/i.test(
    stem,
  );
  // A biconditional followed by a change in assumptions calls for a
  // second argument (or counterexample) in addition to both directions.
  const equivalence = /\b(?:if and only if|iff)\b|⇔|\\iff\b|当且仅当/i.test(stem);
  const variant =
    /\b(?:still (?:hold|true)|what if|what happens if|if (?:we |you )?replace)\b|是否仍|若改为/i.test(
      stem,
    );
  return (formalize && validity) || (derivation && quantified) || (equivalence && variant);
}

function hasContinuation(text: string) {
  // A reference to data or a picture on the next page is not writing space.
  if (
    /(?:下页|下一页).{0,12}(?:续答|续写|作答空间)|(?:续写|继续作答|续答).{0,10}(?:下页|下一页)/.test(
      text,
    )
  )
    return true;
  const prompt = text.replace(/\s+/g, ' ');
  return (
    /\b(?:extra|additional|more) (?:answer |writing )?space\b[^.!?]{0,92}\b(?:next|following) page\b/i.test(
      prompt,
    ) ||
    /\b(?:continue|write|finish|complete) (?:(?:your |the )?(?:answer|solution|work|proof|code|function|function body)|it|[^.!?]{0,48}here or) on (?:the )?(?:next|following) page\b/i.test(
      prompt,
    )
  );
}

function workedIntegral(stem: string) {
  if (/integration by parts|integrate by parts|分部积分/i.test(stem)) return true;
  // An algebraic factor with a transcendental factor usually needs more
  // working than a substitution or reading a value from a graph.
  if (!/∫|\\int\b|\bintegral\b|积分/i.test(stem)) return false;
  return /[a-z](?:\s*\^\s*(?:\d+|\{\d+\}))?\s*(?:\\(?:cdot|times)\s*|[·*×]\s*)?(?:e\s*\^|\\?(?:exp|sin|cos|log|ln)\b)/i.test(
    stem,
  );
}

// A closed control can collect a selection or a value, but not an independently
// graded argument. Match explicit credit instructions, not an optional hint.
function scoresExplanation(content: { stemTemplate?: string; stem?: string }) {
  const text = (content.stemTemplate ?? content.stem ?? '')
    .replace(/\x60{3}[\s\S]*?\x60{3}/g, ' ')
    .replace(/\s+/g, ' ');
  return text.split(/[.!?。！？]/).some((sentence) => {
    if (
      /\b(?:no (?:credit|points?|marks?)|not (?:be )?(?:given|awarded|graded))\b|不(?:给分|计分|评分)/i.test(
        sentence,
      )
    )
      return false;
    return /\b(?:marks?|points?|credit) (?:will (?:also )?be |(?:are|is) )?(?:(?:given|awarded) )?for (?:explaining|justifying|(?:your |an? )?(?:explanation|reasoning|justification|work))\b|(?:解释|理由|过程|思路).{0,8}(?:计分|给分|占\s*\d+\s*分)/i.test(
      sentence,
    );
  });
}

function closedResponse(content: NotebookProblemPartPublicContent) {
  return content.type === 'choice' || content.type === 'fill_blank' || content.type === 'table';
}

export function missingExamExplanation(content: NotebookProblemPublicContent) {
  const parts = content.type === 'multipart' ? content.parts.map((p) => p.content) : [content];
  if (parts.some((p) => p.type === 'short_answer' || p.type === 'proof')) return false;
  return (
    parts.some((p) => closedResponse(p) && scoresExplanation(p)) ||
    (content.type === 'multipart' && parts.every(closedResponse) && scoresExplanation(content))
  );
}

// Used only when importing a paper. Infer the expected *student response*
// from the public task, never the length or contents of a private solution.
export function inferExamAnswerSize(content: NotebookProblemPartPublicContent): WordAnswerSize {
  if (
    content.type === 'fill_blank' &&
    content.memoryDiagram &&
    memoryDiagramBlankIds(content.memoryDiagram).length
  )
    return 'large';
  // The actual rows and options can exceed this minimum.
  if (closedResponse(content)) return scoresExplanation(content) ? 'medium' : 'small';
  const stem = content.stem.replace(/\x60{3}[\s\S]*?\x60{3}/g, ' ');
  switch (content.type) {
    case 'code': {
      const starter = content.template || content.starterCode || content.functionSignature || '';
      const instructions = [
        stem,
        content.starterCodeDescription,
        ...(content.constraints ?? []),
      ].join('\n');
      if (
        /\b(?:write|give|using|into|with|as|to) (?:only )?(?:a single|one|exactly one) (?:return )?(?:statement|expression|line of code)\b|只(?:需|用)?(?:写|填)?一(?:行代码|条语句|条\s*return)/i.test(
          instructions,
        )
      )
        return 'small';
      // A long scaffold can contain examples and locked code. If the task
      // limits editing to a single loop, its length is not the response length.
      if (hasContinuation(instructions) || hasContinuation(starter)) return 'auto';
      if (
        /\b(?:only (?:write|add|insert) code (?:inside|within)|(?:complete|fill in) only (?:the )?body of) (?:the |a )?(?:given )?(?:(?:for|while) )?loop\b|仅(?:需)?(?:填写|补充|编写)循环体|只能在循环内/i.test(
          instructions,
        )
      )
        return 'large';
      return starter.split('\n').length > 20 ||
        /\b(?:complete|implement|write) (?:the |multiple |several )?classes\b|实现多个类/i.test(
          content.stem,
        )
        ? 'auto'
        : 'large';
    }
    case 'proof':
      return hasContinuation(stem) || extendedProof(stem) ? 'auto' : 'large';
  }
  if (hasContinuation(stem) || (content.taskKind === 'proof' && extendedProof(stem))) return 'auto';
  const prompt = stem
    .replace(
      /\b(?:no (?:proof|derivation)(?: is)? (?:needed|required)|do not (?:prove|derive))\b|(?:无需|不需|不必)(?:证明|推导)/gi,
      ' ',
    )
    .replace(/\s+/g, ' ');
  if (
    content.taskKind === 'proof' ||
    content.taskKind === 'implementation' ||
    /\b(?:draw|sketch|plot|(?:drawing|sketching|plotting) (?:a|an|the|your)|prove|deriv(?:e|ation)|multi[- ]step|construct a diagram|mark (?:your |the )?(?:variables|dimensions)|label(?:led|ed)? (?:copy|plan|diagram)|memory model|complete (?:a|the) .{0,32}table|fully justify)\b|画出|绘制|多步(?:演算|计算)|作图|画图|标注|推导|证明|完整论证|内存图|填写下表/i.test(
      prompt,
    )
  )
    return 'large';
  if (/\billustrate\b.{0,65}\b(?:graph|diagram)\b|在图上标/i.test(prompt)) return 'large';
  const working = content.type === 'calculation' && content.showWork;
  if (
    (working || /show (?:your |all )?(?:work|reasoning)|写出过程/i.test(prompt)) &&
    (workedIntegral(prompt) ||
      /\b(?:all (?:of )?(?:the )?(?:(?:real|complex|integer|positive) )?solutions|general solution|system of (?:linear )?equations)\b|全部解|所有(?:整数|实数)?解|求通解|解方程组/i.test(
        prompt,
      ))
  )
    return 'large';
  if (working) return 'medium';
  if (
    /\b(?:complete|finish) (?:this|the(?: following)?) sentence\b|\b(?:write|express|translate) (?:it|the (?:following )?statement) in (?:predicate|propositional) logic\b|补全(?:这|下)句|用(?:谓词|命题)逻辑表示/i.test(
      prompt,
    )
  )
    return 'small';
  if (
    /\b(?:one sentence|single (?:sentence|number|value|expression)|no (?:work|explanation|justification) (?:is )?(?:required|necessary|needed)|negate|give (?:a|the) formula|answer as a formula|enter (?:a|the) number|answer only|docstring description)\b|一句话|只(?:需|用)?(?:写|填|给出)|无需(?:解释|过程|说明)|不必写出过程/i.test(
      prompt,
    )
  )
    return 'small';
  if (
    /\b(?:explain|describe|briefly|reasoning|justify|distinct ways|show your|show (?:all |the )?(?:work|steps)|docstring)\b|解释|说明|简述|写出过程|列出步骤/i.test(
      prompt,
    )
  )
    return 'medium';
  if (content.type === 'calculation') {
    // An extremum under a constraint needs a candidate and a bound.
    if (
      /\b(?:minimum|maximum|smallest|largest|least|greatest) .{1,45}\bsuch that\b|满足.{1,36}的最[大小]/i.test(
        prompt,
      )
    )
      return 'medium';
    return 'small';
  }
  // A single intermediate value or traversal fits in a line. A whole
  // program's multi-line output may have the same "Final answer" label.
  if (
    /\b(?:write|give|list) (?:the )?(?:pre|post|in)[- ]?order traversal\b|\bcontents of \S+ (?:when|after|before|at)\b|(?:前|中|后)序遍历序列/i.test(
      prompt,
    ) ||
    /\b(?:express|write|translate)\b.{0,90}\busing quantifiers\b|用量词(?:表示|写出)/i.test(prompt)
  )
    return 'small';
  if (
    /\b(?:write out|give|list) (?:the first |any )?(?:[1-9]|one|two|three|four|five|six|seven|eight|nine)(?: \(\d\))? (?:elements|values|integers|terms|numbers)\b|列出(?:前|任意)?[一二三四五六七八九1-9](?:个元素|项|个数)/i.test(
      prompt,
    )
  )
    return 'small';
  if (
    /\b(?:symbolize|give your estimate|state the value|evaluate)\b|\bverify that (?:the (?:value|number) )?\$?[-+]?\d|符号化|填入数值|验证\s*[-+]?\d/i.test(
      prompt,
    )
  )
    return 'small';
  return 'medium';
}

export function withExamAnswerSizes(
  content: NotebookProblemPublicContent,
): NotebookProblemPublicContent {
  const inherited = readAnswerSize(content.handoutAnswerSize);
  function size(item: NotebookProblemPartPublicContent) {
    const explicit = readAnswerSize(item.handoutAnswerSize);
    if (explicit) return item;
    return { ...item, handoutAnswerSize: inherited ?? inferExamAnswerSize(item) };
  }
  if (content.type !== 'multipart') return size(content);
  return {
    ...content,
    parts: content.parts.map((part) => ({ ...part, content: size(part.content) })),
  };
}
