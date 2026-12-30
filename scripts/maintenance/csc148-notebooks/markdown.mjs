export const IMPORT_VERSION = 'csc148-rest-markdown-notebooks-2026-06-18';
const SOURCE_INDEX_URL = 'https://www.teach.cs.toronto.edu/~csc148h/notes/';

export function m(strings, ...values) {
  return String.raw({ raw: strings }, ...values).trim();
}

function imageMarkdown(plan) {
  return `![${plan.imageAlt}](${plan.publicImagePath})`;
}

function bullets(items) {
  return items.map((item) => `- ${item}`).join('\n');
}

function numbered(items) {
  return items.map((item, index) => `${index + 1}. ${item}`).join('\n');
}

function vocabTable(rows) {
  return [
    '| 词 | 在 CSC148 里要怎么理解 |',
    '| --- | --- |',
    ...rows.map(([term, desc]) => `| \`${term}\` | ${desc} |`),
  ].join('\n');
}

function renderExamples(examples) {
  return examples
    .map(
      (example, index) => m`
### 例 ${index + 1}: ${example.title}

${example.prompt}

${example.code ? `~~~python\n${example.code.trim()}\n~~~` : ''}

追踪重点：

${bullets(example.trace)}

${example.answer ? `结论：${example.answer}` : ''}
      `,
    )
    .join('\n\n');
}

export function buildSections(plan) {
  const sourceMeta = {
    sourceKind: 'u-toronto-csc148-notes',
    sourceUrl: SOURCE_INDEX_URL,
    importVersion: IMPORT_VERSION,
    notebookOrder: plan.order,
    topicKey: plan.topicKey,
  };

  if (plan.customSections) {
    return plan.customSections.map((section, index) => ({
      ...section,
      sourceMeta: {
        ...sourceMeta,
        sourceUrls: plan.sourceUrls,
      },
      order: index,
    }));
  }

  return [
    {
      title: '学习路线',
      summary: plan.summary,
      markdown: m`
这本笔记接在第一本 **Python 记忆模型** 后面。第一本解决“变量到底保存什么”，这一本解决本主题里“代码应该怎么读、怎么写、怎么测”。

${imageMarkdown(plan)}

本本的目标：

${bullets(plan.goals)}

读代码时保持一个习惯：先说清楚对象和引用，再说清楚函数调用、对象方法、递归调用或数据结构操作。这样后面的追踪题不会变成凭感觉猜。
      `,
      sourceMeta,
    },
    {
      title: '核心模型',
      summary: plan.coreSummary,
      markdown: m`
${plan.coreIntro}

${vocabTable(plan.vocabulary)}

本主题最容易混的不是语法，而是“这行代码改变了哪里”。你可以用下面这组问题强迫自己慢下来：

${bullets(plan.coreQuestions)}
      `,
      sourceMeta,
    },
    {
      title: '追踪方法',
      summary: '给学生一个可以反复使用的 tracing recipe。',
      markdown: m`
遇到这类题时，不要直接跳答案。按下面顺序写出中间状态：

${numbered(plan.tracingRecipe)}

一个好的 trace 不一定很长，但一定要让别人看出：

${bullets(plan.goodTrace)}
      `,
      sourceMeta,
    },
    {
      title: '例题精讲',
      summary: '用几个典型例子把概念落到代码上。',
      markdown: m`
下面的例子都不是为了背答案，而是训练你看出“状态在哪里变化”。

${renderExamples(plan.examples)}
      `,
      sourceMeta,
    },
    {
      title: '常见错误',
      summary: '提前拆掉本主题最常见的错误模型。',
      markdown: m`
这些错误在 CSC148 的练习和测验里很常见：

${plan.pitfalls
  .map(
    (pitfall) => m`
### ${pitfall.title}

错因：${pitfall.why}

修正：${pitfall.fix}
    `,
  )
  .join('\n\n')}
      `,
      sourceMeta,
    },
    {
      title: '小练习',
      summary: '短题练习，适合课堂后立即自测。',
      markdown: m`
把答案写在纸上，再运行 Python 检查。

${plan.practice
  .map(
    (item, index) => m`
### 练习 ${index + 1}: ${item.title}

${item.prompt}

${item.code ? `~~~python\n${item.code.trim()}\n~~~` : ''}

检查：${item.check}
    `,
  )
  .join('\n\n')}
      `,
      sourceMeta,
    },
    {
      title: '自测清单',
      summary: '确认学生是否能进入下一本 notebook。',
      markdown: m`
如果下面每一项都能说清楚，就可以进入下一本。

${bullets(plan.checklist)}

最后问自己一句：如果把输入换成空结构、单元素结构、嵌套结构，代码还保持同一个解释吗？CSC148 很多题就在这里拉开差距。
      `,
      sourceMeta,
    },
  ].map((section, index) => ({
    ...section,
    order: index,
  }));
}
