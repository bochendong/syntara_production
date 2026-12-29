import { skipsPersonalNotes } from '../../../../lib/chat/context-opt-out';
import { handoutVocabulary } from '../../../../lib/handout-topics';

const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s‐‑–—-]+/g, ' ')
    .replace(/\b(module|lecture|worksheet|chapter|week)[ _]*0*(\d{1,3}[a-z]?)\b/g, '$1 $2')
    .trim();

function catalogLabel(label: string) {
  // File names often start with the lecture number and use underscores.
  return normalize(label.replace(/_/g, ' ')).replace(
    /^(?:\[(?:en|中文)\] )?(?:(?:ubc )?[a-z]{2,5} ?\d{3}[a-z]?[ ·]+)?0*(\d{1,3})\b/,
    'lecture $1',
  );
}

export { skipsCourseHandouts as skipsHandouts } from '../../../../lib/chat/context-opt-out';

function literal(term: string) {
  const text = normalize(term);
  const pattern = text.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
  return new RegExp(
    (/^\w/.test(text) ? '\\b' : '') + pattern + (/\w$/.test(text) ? '\\b' : ''),
    'u',
  );
}

const concepts = handoutVocabulary.map((names) => ({ names, tests: names.map(literal) }));

export function handoutAliases(query: string) {
  const text = normalize(query);
  const aliases = concepts.flatMap(({ names, tests }) =>
    tests.some((test) => test.test(text)) ? names : [],
  );
  // Keep numbers bound to the lecture/exercise they identify. A bare "1"
  // in a code sample should not retrieve every notebook containing "1".
  for (const match of text.matchAll(/\b(module|lecture|worksheet|chapter|week) (\d{1,3}[a-z]?)\b/g))
    aliases.push(match[1] + ' ' + match[2]);
  for (const match of text.matchAll(/\bw(\d+)\.(\d+)\b/g))
    aliases.push(match[0], 'worksheet ' + match[1]);
  for (const match of text.matchAll(
    /第\s*(\d{1,3}|[一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])\s*(单元|讲|章|周)/g,
  )) {
    const digits = '〇一二三四五六七八九';
    const [tens, ones] = match[1].split('十');
    const number =
      Number(match[1]) ||
      (ones === undefined
        ? digits.indexOf(tens)
        : (digits.indexOf(tens) || 1) * 10 + digits.indexOf(ones));
    const prefix = { 单元: 'module', 讲: 'lecture', 章: 'chapter', 周: 'week' }[match[2]];
    aliases.push(match[0], prefix + ' ' + number);
  }
  return [...new Set(aliases)].slice(0, 60);
}

// A numbered resource, a personal file, or a worksheet takes precedence over
// a subject heading. Single words such as "composition" are too ambiguous.
export function explicitHandoutTopic(question: string) {
  const text = normalize(question);
  if (
    (/(?:笔记|\bnotes?\b)/.test(text) &&
      !skipsPersonalNotes(text) &&
      !/\b(?:lecture|course) notes?\b/.test(text)) ||
    /(?:练习|作业|题库|工作表|草稿|[《「“"]|\b(?:worksheets?|exercises?|homework|assignments?|quiz|w\d+\.\d+)\b)/.test(
      text,
    ) ||
    /(?:\b(?:lesson|module|lecture|chapter|week)[ _]*\d|第[\s一二三四五六七八九十\d]+(?:单元|[章节讲周]))/.test(
      text,
    )
  )
    return;
  const direct = concepts.filter(({ names, tests }) =>
    names.some(
      (name, i) =>
        (/^[a-z]+(?: [a-z]+)+$/.test(name) || /^\p{Script=Han}{4,}$/u.test(name)) &&
        tests[i].test(text),
    ),
  );
  return direct.length === 1 ? direct[0].names[0] : undefined;
}

// Resolve only an actual numbered title. Arbitrary numbers in programming
// examples must not redirect a full-text search to an unrelated lecture.
export function numberedHandout(query: string) {
  const text = normalize(query);
  if (
    !/^(?:(?:module|lecture|worksheet|chapter|week) \d{1,3}[a-z]?|第\s*[\d一二三四五六七八九十]{1,3}\s*(?:单元|讲|章|周))$/.test(
      text,
    )
  )
    return;
  const key = handoutAliases(text).find((alias) => /^[a-z]+ \d/.test(alias));
  if (!key) return;
  const number = literal(key);
  return (name: string) =>
    number.test(catalogLabel(name)) || (name.includes('第') && handoutAliases(name).includes(key));
}

const fillers = new Set(
  '讲义 笔记 老师 课程 课上 课件 里面 按照 根据 帮我 讲讲 讲解 解释 一下 请问 这个 这道 问题 作业 题目 写法 例子 比如 举个 一个 具体 详细 分别 理解 我想 想问 需要 的是 是什 为什 什么 怎么 如何 可以 不是 哪些 为什么 时候 应该 使用 about are can course does example explain for from have how into just lecture module please show should that the this using what when where which why with worksheet would you your'.split(
    ' ',
  ),
);

// Catalog associations cover a broader topic than the requested passage.
// They only choose which unopened book to try in a cold, bounded lookup.
const catalogTopics: [RegExp, RegExp][] = [
  [/\bshort circuit\b/, /\bbasics?\b|基础/],
  [
    /\b(?:stub|typecheck|check expect|signature|start_testing)\b/,
    /\bhtdf\b|how to design functions/,
  ],
  [
    /\b(?:enumerations?|namedtuple|arbitrary sized|reference rule|compound data)\b/,
    /\bhtdd\b|how to design data/,
  ],
  [/\b(?:big bang|tock|on tick|world state)\b/, /\bhtdw\b|世界程序/],
  [/\b(?:foldr|foldl|build list|filter)\b/, /abstract functions?|抽象函数/],
  [/\b(?:bst|mutual reference)\b/, /\btrees?\b|树/],
  [/\b(?:back ?tracking|visited)\b/, /\bsearch\b|搜索/],
  [/\b(?:genrec|generative recursion|accumulator)\b/, /\brecursion\b|递归/],
];

// A lexical hit can refine the ranking without qualifying as a reason to
// send a handout. In particular, ignore fragments of the student's request
// and formatting notices at the start of a converted document.
const generic = new Set(
  '代码 练习 内容 保留 复习 今天 打印 这个 错误 问题 哪个 怎么 是否 所有 题目 几个 完成 another code could down exercise first give help just make many need one out over plan study through use want work'.split(
    ' ',
  ),
);
const sourceRequest =
  /(?:讲义|课件|课堂|课上|本课|课程里|老师|原文|教材|课本|\b(?:lecture|module|chapter|worksheet|handout|textbook|slides?|in (?:this|the) course)\b|\b[a-z]{2,6} ?\d{3}[a-z]?\b)/i;

// These are complete requests with no course subject to search for.
// Skip even a local scan. A named source, quoted expression, or topic
// from the previous learner turn must still reach normal ranking.
export function skipsAutomaticSearch(question: string) {
  const text = question.normalize('NFKC').trim();
  if (sourceRequest.test(text) || /[\n“"「《\x60]/.test(text)) return false;
  const simple = text.replace(/[\s,。?!！、…]+/gu, '');
  // Standalone list/string methods and builtins are ordinary syntax,
  // unless the learner names a source or supplies a larger expression.
  const term = simple
    .replace(/^(?:请问|什么叫|什么是|what(?:is|does)|how(?:doi|to)use)/i, '')
    .replace(/(?:是?(?:啥|什么)意思|是什么|怎么用|有什么用|是干嘛的|do|mean|work)$/i, '');
  if (
    /^(?:\.|(?:list|str)\.)?(?:count|append|extend|strip|split|isdigit|join|sort|lower|upper)(?:\(\))?$/i.test(
      term,
    ) &&
    (term !== simple || term.includes('.') || term.endsWith('()'))
  )
    return true;
  // Isolated calls in questions about Python's display or parsing rules
  // can be explained directly. Preserve typed identifiers, numbered
  // resources and named course concepts, even in an otherwise short turn.
  if (
    ((/\bprint\s*\(\s*\)/i.test(text) && /引号|换行|空行|打印字符串/.test(text)) ||
      /\b\d+\.(?:isdigit|isnumeric|isalpha|bit_length)\s*\(\s*\)/i.test(text)) &&
    !/[a-z_]/i.test(
      text.replace(/\b(?:python|print|isdigit|isnumeric|isalpha|bit_length)\b/gi, ''),
    ) &&
    !handoutAliases(text).length
  )
    return true;
  // A self-contained comparison of simple predicates needs no handout.
  if (
    /\b(?:and|or)\b/i.test(text) &&
    /[<>≤≥]=?/.test(text) &&
    !text.replace(
      /\b(?:if|and|or|not|[a-z])\b|[\s\d.()<>≤≥=!:?，,]|但|不?应该|和|一样|相同|等价|为什么|吗/gi,
      '',
    )
  )
    return true;
  // Remove only conversational filler. Even one remaining subject keeps
  // the lookup (e.g. “再讲一遍递归” versus “再讲一遍这道题”).
  const rest = simple.replace(
    /(?:请问|能不能|能否|可以|能|请|麻烦|帮我|给我|我|还是|仍然|完全|真的|再|从(?:头|零)(?:开始|来)?|一步一步|一步步|慢慢|详细|简[单短]点|讲解|解释|讲讲|说说|讲|说|写|一下|一遍|些|这道题|这个题|这个问题|这题|这个|这里|这一步|怎么回事|[这那]?是?什么意思|为什么|什么|没看懂|看不懂|没懂|不懂|不明白|没明白|不理解|没理解|吗|呢|啊|呀|(?:wtf|omg|ugh|lol)$)/gi,
    '',
  );
  if (!rest || /^(?:一个|一段)?(?:简单的?)?(?:示例)?代码$/.test(rest)) return true;
  if (/^(?:不是)?\d+行(?:\\?n结尾|换行|空行)$/i.test(rest)) return true;
  // Organizing practice is distinct from asking what a topic means.
  return (
    /(?:复习|刷题)/.test(simple) &&
    /(?:练习|刷题)/.test(simple) &&
    simple.replace(
      /(?:所以|这次|先把|先|把|写|代码|的|练习题?|都|保留|然后|之后|以后|稍后|刷题|再|做|所有|全部|内容|复习|完|了)/g,
      '',
    ).length < 2
  );
}

function passageText(text: string) {
  return text
    .replace(/^> *[^\n:：]{0,8}(?:整理说明|原文件提示|编者按|译者注)[：:].*$/gm, '')
    .replace(/\]\([^\n)]*\)/g, ']');
}

function searchableBody(text: string) {
  return normalize(passageText(text));
}

function codeIdentifier(word: string) {
  return {
    word,
    exact: new RegExp('(?:^|[^\\w-])' + word + '(?![\\w-])', 'i'),
    normalized: literal(word),
  };
}

// The subject of a definition or test is stronger evidence than a helper
// called inside it, including a call used to compute the expected result.
function exampleSubjects(content: string) {
  const names = new Set<string>();
  for (const [, name] of content.matchAll(
    /\((?:define|check-expect)\s+\(\s*([a-z][\w-]*)(?=[\s)])/gi,
  ))
    names.add(name.toLowerCase());
  for (const [, name] of content.matchAll(
    /^[ \t]*(?:(?:async[ \t]+)?def[ \t]+|expect\s*\(\s*)([a-z]\w*)\s*\(/gim,
  ))
    names.add(name.toLowerCase());
  return names;
}

function topicPhrases(question: string, terms: string[]) {
  const words = new Set(terms.filter((term) => !generic.has(term)));
  const phrases = new Set<string>();
  for (const [, a, b] of question.matchAll(/\b([a-z]\w{2,}) (?=([a-z]\w{2,})\b)/g)) {
    if (words.has(a) && words.has(b)) phrases.add(a + ' ' + b);
  }
  for (const [, a, b, c] of question.matchAll(
    /(?=(\p{Script=Han})(\p{Script=Han})(\p{Script=Han}))/gu,
  )) {
    if (words.has(a + b) && words.has(b + c)) phrases.add(a + b + c);
  }
  return [...phrases].map(literal);
}

export function handoutQuery(query: string, words: string[], related: string[] = []) {
  const aliases = handoutAliases(query);
  const extras: string[] = [];
  if (/\b(?:and|or)\b/i.test(query) && /\b(?:true|false)\b/i.test(query))
    extras.push('short-circuit', '短路');
  if (/省略|冗余|不(?:用|必|需要)?写|\b(?:omit|skip|redundant)\b/i.test(query))
    extras.push('redundant');
  // A lone 'knowledge' doesn't establish 'knowledge domain shift'. Keep
  // multi-word concepts as phrases in both languages.
  const components = new Set(aliases.flatMap((alias) => normalize(alias).split(' ')));
  const specific = words.filter(
    (word) =>
      !components.has(word) &&
      // Chinese bigrams can turn 函数组合 into an unrelated hit for 数组.
      (!/\p{Script=Han}/u.test(word) || !aliases.some((alias) => alias.includes(word))),
  );
  const topics = [...new Set([...aliases, ...extras, ...specific])].filter(
    (word) =>
      word.length <= 80 &&
      !fillers.has(word) &&
      !/^(?:\d|(?:cpsc|csc|math|stat|econ|eco|mat|phl|ubc)(?:\d{2,3}[a-z]?)?$)/.test(word),
  );
  function weight(term: string) {
    if (/^(?:module|lecture|worksheet|chapter|week) \d/.test(term)) return 5;
    if (aliases.includes(term) || extras.includes(term) || /[\s_-]/.test(term)) return 2;
    if (/^[a-z]/.test(term)) return 1;
    return aliases.length ? 0.25 : 0.65;
  }
  const needles = topics.map((term) => ({ term, test: literal(term), weight: weight(term) }));
  const hint = normalize([query, ...aliases, ...extras].join(' '));
  const titles = catalogTopics.filter(([pattern]) => pattern.test(hint)).map(([, title]) => title);
  function priority(label: string) {
    const text = catalogLabel(label);
    return (
      needles.reduce((sum, { test, weight }) => sum + (test.test(text) ? weight : 0), 0) +
      (titles.some((title) => title.test(text)) ? 1 : 0) +
      // With equal topic evidence, consult modules before practice sheets.
      (/\b(?:lecture|module|chapter) \d|pre class reading|第\d+讲/.test(text) ? 0.1 : 0)
    );
  }
  // An explicitly typed identifier can pin down one example among several
  // variants of the same data type. Keep matching adjacent explanation or
  // declarations, stopping at the next section heading.
  const identifiers = topics
    .filter(
      (word) => /^[a-z]\w*[-_][a-z][a-z0-9_-]*$/.test(word) && query.toLowerCase().includes(word),
    )
    .map(codeIdentifier);
  const text = normalize(query);
  const requested = sourceRequest.test(text);
  const phrases = topicPhrases(text, topics);
  const codeNames = new Set(
    (query.match(/\b[a-z][a-z0-9_-]*\b/gi) ?? [])
      .filter((name) => /[_-][a-zA-Z]|[a-z][A-Z]/.test(name))
      .map((name) => name.toLowerCase()),
  );
  const quoted = [...query.matchAll(/[“"「《\x60]([^”"」》\x60\n]{3,80})[”"」》\x60]/g)].map((m) =>
    literal(m[1]),
  );
  // A single component of a longer name (e.g. composition) is ambiguous.
  const recognized = new Set(
    concepts.flatMap(({ names, tests }) =>
      tests.some(
        (test, i) =>
          test.test(text) && !(names[0].includes(' ') && names[0].split(' ').includes(names[i])),
      )
        ? names
        : [],
    ),
  );
  const keyTerms = new Set(
    topics.filter(
      (term) =>
        codeNames.has(term) ||
        related.includes(term) ||
        recognized.has(term) ||
        /^(?:module|lecture|worksheet|chapter|week) \d|^w\d+\./.test(term) ||
        (extras.includes(term) && (term !== 'redundant' || recognized.size > 0 || requested)) ||
        catalogTopics.some(([pattern]) => pattern.test(normalize(term))),
    ),
  );
  const matchesPhrase = (body: string) => phrases.some((test) => test.test(body));
  // A standalone subject outside our vocabulary can still name an
  // actual section. A passing mention in the body alone is insufficient.
  const subjects = topics.filter((term) => !generic.has(term));
  const singleSubject = subjects.length === 1 ? subjects[0] : undefined;
  // A capitalized type may occur only in a declaration, even if the
  // question contains several other terms. This permits a local scan,
  // but only a matching declaration can promote it to evidence.
  const typeNames = [...new Set(query.match(/\b[A-Z][A-Za-z0-9_]{2,}\b/g) ?? [])]
    .map((word) => word.toLowerCase())
    .filter((word) => subjects.includes(word));
  const searchBody =
    typeNames.length > 0 ||
    requested ||
    keyTerms.size > 0 ||
    phrases.length > 0 ||
    quoted.length > 0 ||
    !!singleSubject;
  function rank<
    T extends { id: string; notebookId: string; notebook: string; title: string; content: string },
  >(chunks: T[]) {
    const rows = chunks.map((chunk) => ({
      chunk,
      titleWeight: Math.min(2, priority(chunk.notebook + ' ' + chunk.title)),
      headings: normalize(chunk.content.match(/^#{1,6}\s+[^\n]+/gm)?.join(' ') ?? ''),
      body: searchableBody(chunk.content),
      label: catalogLabel(chunk.notebook + ' ' + chunk.title),
      // A data definition can be several pages away from its recipe.
      // Treat a matching declaration as stronger than a stray mention.
      definitions: new Set(
        Array.from(chunk.content.matchAll(/^[ \t]*([A-Z][a-zA-Z0-9_]{2,})[ \t]*=(?!=)/gm), (m) =>
          m[1].toLowerCase(),
        ),
      ),
      score: 0,
      direct: false,
      scoped: false,
    }));
    // A rare identifier is more discriminating than words shared by many
    // worksheets. Only rank actual text, not a matching title on its own.
    for (const { term, test, weight } of needles) {
      const matched = rows.filter((row) => test.test(row.body));
      const factor = weight * (1 + Math.log((1 + rows.length) / (1 + matched.length)));
      for (const row of matched) {
        const heading = test.test(row.headings);
        row.score += factor * (heading ? 1.5 : 1);
        row.direct ||=
          keyTerms.has(term) ||
          (!generic.has(term) && row.definitions.has(term)) ||
          (!generic.has(term) && ((heading && term === singleSubject) || test.test(row.label)));
        row.scoped ||= requested && !generic.has(term);
      }
    }
    const eligible = rows.filter((row) => {
      row.score *= 1 + row.titleWeight;
      row.direct ||= quoted.some((test) => test.test(row.body));
      return row.direct || row.scoped || matchesPhrase(row.body);
    });
    // Hyphens delimit words in prose but belong to identifiers in Racket.
    // Pin the complete name before title weights or the passage cap can
    // replace it with, for example, several accumulator variants.
    const exact = identifiers.length
      ? eligible.filter(({ chunk }) => {
          const raw = passageText(chunk.content);
          return identifiers.some((id) => id.exact.test(raw));
        })
      : [];
    // A named type is a stronger anchor than generic links to its recipe.
    // Include the declaration and other matching uses within those notes.
    const definitions =
      exact.length || !typeNames.length
        ? []
        : eligible.filter((row) => typeNames.some((term) => row.definitions.has(term)));
    if (definitions.length) {
      const references = needles.filter(
        ({ term }) =>
          typeNames.includes(term) && definitions.some((row) => row.definitions.has(term)),
      );
      const books = new Set(definitions.map((row) => row.chunk.notebookId));
      const matches = eligible.filter(
        (row) =>
          books.has(row.chunk.notebookId) && references.some(({ test }) => test.test(row.body)),
      );
      const byScore = (a: (typeof matches)[number], b: (typeof matches)[number]) =>
        b.score - a.score;
      return [...new Set([...definitions.sort(byScore), ...matches.sort(byScore)])].map(
        ({ chunk }) => chunk,
      );
    }
    const ranked = (exact.length ? exact : eligible).sort((a, b) => b.score - a.score);
    const best = ranked[0]?.score ?? 0;
    const relevant = ranked.filter((row) => row.score > 0 && row.score >= 0.4 * best);
    const examples = exact.length
      ? relevant
      : relevant.filter((row) => identifiers.some((id) => id.normalized.test(row.body)));
    function sameSection(a: T, b: T) {
      return (
        a.notebookId === b.notebookId && a.id.replace(/#\d+$/, '') === b.id.replace(/#\d+$/, '')
      );
    }
    // Only suppress competing examples from the same section. A plain word
    // counts as a procedure name only when the lesson defines or tests it.
    function focused(chosen: typeof rows) {
      const [first] = chosen;
      if (chosen.length < 2 || identifiers.length > 1) return chosen;
      const names = new Set(identifiers.map((id) => id.word));
      const procedures = chosen.map((row) => exampleSubjects(row.chunk.content));
      for (const group of procedures) {
        for (const name of group) {
          if (subjects.includes(name) && !recognized.has(name)) names.add(name);
        }
      }
      if (names.size !== 1) return chosen;
      const [name] = names;
      const id = codeIdentifier(name);
      const headed = id.normalized.test(first.headings);
      if (!headed && (identifiers.length || !procedures[0].has(name))) return chosen;
      const otherQuotes = quoted.filter((test) => !test.test(first.body));
      return chosen.filter(({ chunk, headings, body, definitions }, index) => {
        if (
          !index ||
          !sameSection(chunk, first.chunk) ||
          !procedures[index].size ||
          procedures[index].has(name) ||
          typeNames.some((type) => definitions.has(type)) ||
          otherQuotes.some((test) => test.test(body))
        )
          return true;
        // A definition may share its passage with an unrelated helper.
        for (const [, type] of chunk.content.matchAll(/\(define-struct\s+([a-z][\w-]*)/gi))
          if (subjects.includes(type.toLowerCase())) return true;
        // Without a dedicated heading, keep all exact uses.
        if (!headed) return id.exact.test(passageText(chunk.content));
        // A call in a separate exercise is weaker than the named section.
        return (
          id.normalized.test(headings) ||
          !/^(?:#{1,6}\s|(?:\*\*|__)[^\n]+(?:\*\*|__)(?:\r?\n|$))/.test(chunk.content)
        );
      });
    }
    if (!examples.length) {
      if (relevant.some((row) => row.direct))
        return focused(relevant.filter((row) => row.direct)).map(({ chunk }) => chunk);
      // A weaker phrase or source-directed lookup gets one matching
      // paragraph. Keep fenced examples intact rather than splitting code.
      const bestChunk = relevant[0]?.chunk;
      if (!bestChunk) return [];
      if (/^ {0,3}(?:\x60{3}|~~~)/m.test(bestChunk.content)) return [bestChunk];
      const paragraphs = bestChunk.content.split(/\r?\n[ \t]*\r?\n/);
      const content =
        paragraphs.find((p) => matchesPhrase(searchableBody(p))) ??
        paragraphs.find((p) =>
          needles.some(({ term, test }) => !generic.has(term) && test.test(searchableBody(p))),
        );
      if (!content) return [];
      // Do not send a heading as the answer to a topic search. Keep its
      // first paragraph, stopping before any new section in the same chunk.
      if (/^ {0,3}#{1,6}[ \t]+[^\n]+$/.test(content)) {
        const next = paragraphs[paragraphs.indexOf(content) + 1]
          ?.split(/^ {0,3}#{1,6}[ \t]/m, 1)[0]
          .trim();
        return next ? [{ ...bestChunk, content: content + '\n\n' + next }] : [];
      }
      return [{ ...bestChunk, content }];
    }
    const selected = new Set(examples);
    const { chunk } = examples[0];
    const index = rows.indexOf(examples[0]);
    for (const side of [-1, 1]) {
      const neighbor = rows[index + side];
      if (!neighbor?.score || !sameSection(neighbor.chunk, chunk)) continue;
      if (!/^#{1,6}\s/.test((side === 1 ? neighbor.chunk : chunk).content)) selected.add(neighbor);
    }
    return focused([...selected]).map(({ chunk }) => chunk);
  }
  return { priority, rank, searchBody, empty: !needles.length };
}
