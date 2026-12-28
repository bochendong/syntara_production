import { parser as python } from '@lezer/python';
import type { NotebookCodeFile } from '../../../../lib/problem-bank/schema';
import type { LocalProblem } from '../domain/models';
import type { LessonRow } from './handout-exam';

// Anchors and names both need to match. This is an ordered list of the
// prerequisites in the original lecture, never a lookup across courses.
const helpers: Record<string, [string, string[]]> = {
  exists_triangle: ['45A50B19', []],
  is_triangle_string: ['5239C341', ['exists_triangle']],
  sum_string: ['055D4481', []],
  substring_with_largest_sum: ['626FE8FA', ['sum_string']],
  longest_chain: ['348C761F', []],
  largest_at_position: ['5AAE038C', ['longest_chain']],
  largest_in_matrix: ['4496403A', ['longest_chain', 'largest_at_position']],
  Person: ['4D3C3AF8', []],
  Network: ['7C329A45', ['Person']],
  get_most_popular: ['2B6B69E4', ['Person', 'Network']],
};

// Parse only. Do not run an import, call, decorator or sample from the file.
// Each known prelude is one plain definition, with List needed by longest_chain.
function definition(source: unknown, name: string) {
  if (typeof source !== 'string' || !source.trim()) return;
  const tree = python.parse(source);
  const text = (node: { from: number; to: number }) => source.slice(node.from, node.to);
  let node = tree.topNode.firstChild;
  if (node?.name === 'ImportStatement' && text(node) === 'from typing import List')
    node = node.nextSibling;
  if (!node || node.nextSibling || !['FunctionDefinition', 'ClassDefinition'].includes(node.name))
    return;
  const id = node.getChild('VariableName');
  if (!id || text(id) !== name) return;
  if (node.name === 'ClassDefinition') {
    if (text(node).split('\n')[0] !== 'class ' + name + ':') return;
    for (let stmt = node.getChild('Body')?.firstChild?.nextSibling; stmt; stmt = stmt.nextSibling) {
      if (stmt.name !== 'FunctionDefinition') return;
    }
  }
  let valid = true;
  tree.iterate({
    enter(n) {
      if (
        n.type.isError ||
        n.name === 'DecoratedStatement' ||
        (n.name === 'ImportStatement' && text(n) !== 'from typing import List')
      )
        valid = false;
      if (n.name === 'ParamList' && text(n).includes('=')) valid = false;
      if (n.name === 'CallExpression') {
        const fn = n.node.firstChild;
        if (
          !fn ||
          ![
            'len',
            'int',
            'range',
            'min',
            'max',
            'longest_chain',
            'Person',
            'self.friends.append',
          ].includes(text(fn))
        )
          valid = false;
      }
    },
  });
  return valid ? source.trim() : undefined;
}

const readers: Record<string, string> = {
  read_class_data: '156ED3E6',
  read_survival_data: '3843ED14',
  read_class_survival_data: '2BE48862',
};

function passengerFile(rows: LessonRow[], path: string): NotebookCodeFile | undefined {
  const table = rows.find(
    (row) => row.table && (row.tableAnchor ?? row.id).toUpperCase() === '288FFEC2',
  );
  if (!table) return;
  // exerciseText serializes the DOCX cells as a Markdown table. Keep empty
  // columns and CSV-quote names containing a comma or double quote.
  const records = table.text
    .trim()
    .split('\n')
    .map((line) =>
      line
        .trim()
        .split('|')
        .slice(1, -1)
        .map((value) => value.trim()),
    );
  const [header, rule, ...data] = records;
  if (
    header.join(',') !==
      'PassengerId,Survived,Pclass,Name,Sex,Age,SibSp,Parch,Ticket,Fare,Cabin,Embarked' ||
    !rule ||
    !rule.every((cell) => cell === '---') ||
    !data.length ||
    records.some((row) => row.length !== header.length)
  )
    return;
  const quote = (s: string) => (/[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s);
  const content = [header, ...data].map((row) => row.map(quote).join(',')).join('\n') + '\n';
  if (content.length > 200000) return;
  return { path, format: 'csv', content, role: 'input', visible: true };
}

// These Word tables contain only answer cells. In the lecture their setup is
// printed immediately above the table. In the expanded paper it must travel
// with the question, without being inserted a second time into the blanks.
const tablePrompts: Record<string, [string, string, string]> = {
  // Table anchor, first paragraph, distinctive setup and table text.
  '40828885': ['2E103F90', 'def bottom_area(', 'volume(1.0, 3.0)'],
  '79AEA9C2': ['058CA1C5', 'def botton_area(', 'volume(1.0, 3.0)'],
  '62E3DE99': ['1E9FFA00', 'writing to a plaintext file', "f.write('final')"],
  '51CB4328': ['65048DF9', 'content of a plaintext file', 'f.readline()'],
  '5B00018F': ['65048DF9', 'content of a plaintext file', 'for line in f.read():'],
  '0E279A68': ['6693EEAC', "dict = {'a':5", "dict['b']"],
  '1F222535': ['4FBD12C6', 'Graph = {4:', 'Graph[5]'],
  '1984F098': ['27D211D8', "dict = {'a':[1", 'for x in dict:'],
  '2235534B': ['561CF959', 'animal_to_locomotion =', 'animal_to_locomotion['],
  '7CB35D96': ['14A89598', 'def is_pickup_hour(', 'Just below lower cutoff'],
  '02E17385': ['3556CF58', 'A booking code is valid', 'Exactly 5 and all conditions met'],
  '6A5E41A9': ['0E10EDEC', 'class Mystery:', 'item = Mystery('],
};

function tablePrompt(rows: LessonRow[], at: number, template: string) {
  const anchor = rows[at].tableAnchor;
  if (!anchor || !Object.hasOwn(tablePrompts, anchor)) return;
  const [first, setup, match] = tablePrompts[anchor];
  if (!template.includes(match)) return;
  // Only the two consecutive file-reading tables share their instruction.
  const end = anchor === '5B00018F' ? at - 1 : at;
  if (end !== at && rows[end]?.tableAnchor !== '51CB4328') return;
  const start = rows.findIndex((row) => row.id === first);
  if (start < 0 || start >= end) return;
  const source = rows.slice(start, end);
  if (source.some((r) => r.picture || r.table || r.code || /^(?:Answer|Solution)\b/i.test(r.text)))
    return;
  const parts: string[] = [];
  let code: string[] = [];
  function flush() {
    const value = code.join('\n').trimEnd();
    if (value) parts.push('~~~python\n' + value + '\n~~~');
    code = [];
  }
  for (const row of source) {
    if (row.python !== undefined || !row.text.trim()) {
      if (row.python?.trim() || code.length) code.push(row.python ?? '');
    } else {
      flush();
      parts.push(row.text);
    }
  }
  flush();
  const prompt = parts.join('\n\n');
  if (prompt.includes(setup)) return prompt;
}

export function handoutPythonContext(problems: LocalProblem[], rows: LessonRow[]): void {
  const earlier = new Map<string, string>();
  const tables = new Map<string, number>();
  rows.forEach((row, index) => {
    if (row.table && row.tableAnchor) tables.set('word-handout:' + (row.id || index), index);
  });
  for (const { id, type, courseId, publicContent: c, grading } of problems) {
    if (!/CSC[\s_-]*108(?!\d)/i.test(courseId)) continue;
    const at = tables.get(id);
    if (
      type === 'fill_blank' &&
      at !== undefined &&
      c.stem === c.stemTemplate &&
      typeof c.stemTemplate === 'string'
    ) {
      const prompt = tablePrompt(rows, at, c.stemTemplate);
      if (prompt) {
        c.stem = prompt;
        c.handoutPrintedPrompt = true;
      }
    }
    if (type !== 'code' || c.language !== 'python' || typeof c.starterCode !== 'string') continue;
    const name = /^(?:def|class) (\w+)\b/m.exec(c.starterCode)?.[1];
    if (!name) continue;
    const matches = (anchor: string) => id === 'word-handout:' + anchor;
    if (Object.hasOwn(readers, name) && matches(readers[name]) && c.files === undefined) {
      const path = /["'](ta?itanic_small\.csv)["']/.exec(c.starterCode)?.[1];
      const file = path && passengerFile(rows, path);
      if (file) c.files = [file];
    }
    if (!Object.hasOwn(helpers, name)) continue;
    const [anchor, needs] = helpers[name];
    if (!matches(anchor)) continue;
    const key = (dependency: string) => JSON.stringify([courseId, dependency]);
    if (needs.length) {
      const setup = needs.map((dep) => earlier.get(key(dep)));
      if (!setup.every(Boolean)) continue;
      grading.pythonSetup = setup.join('\n\n');
    }
    const body = definition(grading.solutionCode, name);
    if (body) earlier.set(key(name), body);
  }
}
