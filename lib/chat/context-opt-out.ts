// Only parse explicit exclusions in the student's latest turn. Scope extends
// over coordinated nouns, not other clauses or earlier messages.
type Source = 'workspace' | 'notes' | 'memory' | 'handouts';
const chinese = {
  verb: /(?:不要|不必|不用|不许|不需要|禁止|请勿|不得|拒绝|无需|别|勿|忽略|不)(?:再去|再|去)?(?:使用|用|动用|查看|查询|查阅?|阅读|打开|翻阅|检索|读取?|看|翻看?|结合|访问|调用|参考|根据|依赖|搜索|搜|加载)?(?:一下)?/g,
  modifier:
    /^(?:我的?|任何|这门课的?|当前|已保存的?|以前的?|之前的?|历史|个人|私人|所有|这些|本地|学习|相关的?|老师的?|课堂|课程(?!资料))*/,
  objects: [
    ['workspace', /^(?:工作空间|工作区)/],
    ['notes', /^笔记/],
    ['memory', /^记忆(?!化)/],
    ['handouts', /^(?:讲义|课件|课程资料)/],
  ],
  conjunction: /^(?:以及|或者|还有|及|和|或|与|、|,)/,
} as const;
const english = {
  verb: /\b(?:do not|don['’]t|without|never|ignore|skip|no) (?:(?:use|using|open|opening|read|reading|check|checking|access|accessing|consult|consulting|search|searching|look at|looking at) )?/g,
  modifier: /^(?:(?:my|your|personal|private|prior|previous|current|saved|any|the|learning) )*/,
  objects: [
    ['workspace', /^(?:course )?workspace\b/],
    ['notes', /^notes?\b/],
    ['memory', /^memor(?:y|ies)\b/],
    [
      'handouts',
      /^(?:(?:lecture |course )?(?:handouts?|slides?)|(?:lecture|course) notes?|course materials?)\b/,
    ],
  ],
  conjunction: /^(?:, ?(?:and |or )?| (?:and|or|nor) )/,
} as const;

function rejects(question: string, source: Source) {
  const text = question.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  for (const grammar of [chinese, english]) {
    const input = grammar === chinese ? text.replace(/ /g, '') : text;
    for (const verb of input.matchAll(grammar.verb)) {
      let rest = input.slice(verb.index + verb[0].length);
      while (rest) {
        rest = rest.replace(grammar.modifier, '');
        const target = grammar.objects.find(([, pattern]) => pattern.test(rest));
        if (!target) break;
        if (source === target[0]) return true;
        rest = rest.replace(target[1], '');
        if (!grammar.conjunction.test(rest)) break;
        rest = rest.replace(grammar.conjunction, '');
      }
    }
  }
  return false;
}

export const skipsWorkspace = (question: string) => rejects(question, 'workspace');
export const skipsPersonalNotes = (question: string) => rejects(question, 'notes');
export const skipsSavedMemory = (question: string) => rejects(question, 'memory');
export const skipsCourseHandouts = (question: string) => rejects(question, 'handouts');
