import { wordAnswerSizes } from '../../../../lib/word-answer-size';
import { answerFrameHeight } from '../data/handout-layout';
import type { WordFill } from '../../../../lib/word-question';
import { newAuthored } from '../components/WordAuthored';
import { newWordFile } from '../components/word-editor/useWordDocument';
import { openWord } from '../data/handout-template';
import { finishPaper, serializeBook } from '../data/teaching-paper';
import {
  importWorkspaceFile,
  listWorkspaceFiles,
  loadWorkspaceFile,
} from '../data/workspace-files';

// At the base case each activation shares the same outer list. The
// counter values and the data values are disjoint so every ID is unambiguous.
function recursiveExample(depth: number, number: number) {
  const fields: WordFill['fields'] = [];
  const blank = (answer: string) => {
    const id = String(fields.length + 1);
    fields.push({ id, answer, points: 1 });
    return { blankId: id };
  };
  const range = Array.from({ length: depth }, (_, i) => i);
  const rows = range.map((i) => [0, 1, 2].map((j) => depth + 3 * i + j));
  const rowId = (i: number) => 'id' + (2 + i);
  const intId = (n: number) => 'id' + (depth + 2 + n);
  const question: WordFill = {
    kind: 'memory',
    stem: String(10200101 + 2 * number),
    after: String(10200102 + 2 * number),
    starterCode: [
      'def walk(rows, i):',
      '    if i == ' + (depth - 1) + ':',
      '        return rows[i]  # 暂停',
      '    return walk(rows, i + 1)',
      '',
      'a = [' + rows.map((row) => '[' + row.join(', ') + ']').join(', ') + ']',
      'b = a[1]',
      'walk(a, 0)',
    ].join('\n'),
    memoryDiagram: {
      frames: ['__main__', ...range.map(() => 'walk')],
      variables: [
        { name: 'a', reference: 'id1' },
        { name: 'b', reference: blank(rowId(1)) },
        ...range.flatMap((i) => [
          { frame: i + 1, name: 'rows', reference: i === depth - 1 ? blank('id1') : 'id1' },
          { frame: i + 1, name: 'i', reference: intId(i) },
        ]),
      ],
      objects: [
        {
          id: 'id1',
          pythonType: 'list',
          value: range.map((i) => (i === depth - 1 ? blank(rowId(i)) : rowId(i))),
        },
        ...rows.map((row, i) => ({ id: rowId(i), pythonType: 'list', value: row.map(intId) })),
        ...Array.from({ length: depth * 4 }, (_, i) => ({
          id: intId(i),
          pythonType: 'int',
          value: String(i),
        })),
      ],
      listCount: blank(String(depth + 1)),
    },
    fields,
    points: fields.length,
  };
  return {
    text: number + '. 第 ' + depth + ' 次进入 walk，即将执行第 3 行时，补全对象引用和列表数量。',
    question,
  };
}

const interactionPrompts = [
  '读书会原定周六下午 2 点在 302 室举行，现改到同天下午 3 点，地点不变。请写一句通知，让同学看清新时间和地点。可以把新时间加粗。',
  '上午有 8 人报名，下午又有 4 人报名。把所有人平均分成 3 组，每组几人？请写出一个完整算式，并用一句话说明先算什么。可以试试用分式表示。',
  '小林借了 2 本书，小周借了 5 本书。请做一张两列表格，列名为“姓名”和“借书数量”，每人一行。再用一句话比较两人的借书数量。',
  '把一个正方形分成 4 个相同的小正方形，给其中 1 个涂色。请画出示意图或用文字描述你的画法，再说明为什么涂色部分占整个正方形的四分之一。',
];

function exercises(practice: boolean, interaction: boolean) {
  const questions: { text: string; question: WordFill }[] = [];
  if (interaction) {
    interactionPrompts.forEach((prompt, i) => {
      const question = newAuthored('short_answer');
      question.points = question.fields[0].points = 100;
      questions.push({ text: i + 1 + '. ' + prompt, question });
    });
  } else if (practice) {
    const written = newAuthored('short_answer');
    const code = newAuthored('code');
    written.fields[0].answer = 'a 的值是 [2, 5, 7]。a 和 b 引用同一个列表，append 修改了这个列表。';
    code.starterCode = 'def add_item(items):\n    ';
    code.fields[0].answer = code.starterCode + 'items.append(7)';
    questions.push(
      {
        text: '1. 执行 a = [2, 5] 和 b = a 后，调用 b.append(7)。此时 a 的值是什么？为什么？',
        question: written,
      },
      {
        text: '2. 补全函数 add_item，在原列表 items 的末尾添加整数 7。',
        question: code,
      },
    );
  }
  if (!interaction)
    questions.push({
      text: (practice ? '3. ' : '') + '在 append(7) 执行后、函数返回前，点击空格选择对象 ID。',
      question: newAuthored('memory'),
    });
  return questions.map(({ text, question }, i) => ({
    text,
    question: { ...question, stem: String(10100101 + 2 * i), after: String(10100102 + 2 * i) },
  }));
}

// Only imported by the loopback editor preview. Keep the same local draft on reload.
export async function openExample(
  scope: string,
  kind: 'sizes' | 'interaction' | 'memory' | 'practice' | 'dense' | 'student' | 'snap' = 'memory',
) {
  const sizes = kind === 'sizes';
  const interaction = kind === 'interaction' || sizes;
  const practice = kind === 'practice';
  const dense = kind === 'dense' || kind === 'student' || kind === 'snap';
  const id = sizes
    ? 'handout:qa-word-sizes'
    : interaction
      ? 'handout:qa-word-interaction'
      : kind === 'student' || kind === 'snap'
        ? 'handout:qa-recursion-' + kind
        : dense
          ? 'handout:qa-memory-recursion'
          : practice
            ? 'handout:qa-practice-lab'
            : 'handout:qa-memory-lab-ids';
  if (!(await listWorkspaceFiles(scope, true)).some((row) => row.id === id)) {
    const blank = await newWordFile(interaction ? 'DEM101' : practice ? 'CSC108' : 'CSC148');
    const paper = await openWord(blank);
    const { body, doc } = paper;
    const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const w14 = 'http://schemas.microsoft.com/office/word/2010/wordml';
    const items = dense
      ? [recursiveExample(3, 1), recursiveExample(5, 2)]
      : exercises(practice, interaction);
    const paragraphs = items.flatMap(({ text, question }, i) => {
      const stem = doc.createElementNS(w, 'w:p');
      stem.setAttributeNS(w14, 'w14:paraId', question.stem);
      if (interaction) {
        question.answerSize = wordAnswerSizes[i];
        const props = doc.createElementNS(w, 'w:pPr');
        props.append(doc.createElementNS(w, 'w:keepNext'));
        stem.append(props);
      } else if (i > 0) {
        const props = doc.createElementNS(w, 'w:pPr');
        props.append(doc.createElementNS(w, 'w:pageBreakBefore'));
        stem.append(props);
      }
      const run = doc.createElementNS(w, 'w:r');
      const prompt = doc.createElementNS(w, 'w:t');
      prompt.textContent = text;
      run.append(prompt);
      stem.append(run);
      const end = doc.createElementNS(w, 'w:p');
      end.setAttributeNS(w14, 'w14:paraId', question.after);
      const props = doc.createElementNS(w, 'w:pPr');
      const gap = doc.createElementNS(w, 'w:spacing');
      const space = question.answerSize && answerFrameHeight(question.answerSize, 856);
      gap.setAttributeNS(
        w,
        'w:before',
        space ? String((space + 24) * 15) : question.kind === 'memory' ? '9600' : '3600',
      );
      props.append(gap);
      end.append(props);
      return [stem, end];
    });
    body.replaceChildren(
      ...paragraphs,
      ...Array.from(body.children).filter((n) => n.localName === 'sectPr'),
    );
    const file = await finishPaper(
      paper,
      new File(
        [],
        sizes
          ? '作答区大小 · 四道小练习.docx'
          : interaction
            ? '作答体验 · 四道小练习.docx'
            : dense
              ? '递归与共享引用 · 内存图.docx'
              : practice
                ? '列表与函数 · 课堂练习.docx'
                : 'Python 内存模型 · 列表别名.docx',
        {
          type: blank.type,
        },
      ),
    );
    await importWorkspaceFile(scope, file, '讲义', 'doc', [], {
      canManage: true,
      destination: '草稿',
      newDocumentId: id,
      activities: serializeBook({
        version: 1,
        items: [],
        fills: items.map(({ question }) => question),
      }),
    });
  }
  const file = await loadWorkspaceFile(scope, id);
  return { kind: 'doc' as const, id, file, name: file.name, initialFolder: '讲义' as const };
}
