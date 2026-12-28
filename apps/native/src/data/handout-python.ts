import {
  type CodeSlotTemplate,
  deriveTemplateFromStarter,
  initialCodeForSlots,
} from '../../../../lib/problem-bank/code-slots';
import type { LessonRow } from './handout-exam';
import type { PracticeEntry } from './handout-practice-map';

// Only accept a call on the current function and literal data. Fold Word line
// wraps and inline the explicitly printed numeric matrix, never run setup text.
function examples(lines: string[], name: string) {
  const tests = [];
  const literal = (s: string) =>
    !s
      .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:True|False|None)\b/g, '')
      .replace(/[\s\d.,+:\-()[\]{}]/g, '');
  const joined: string[] = [];
  for (const row of lines) {
    const last = joined.at(-1);
    const part = row.trim();
    if (last?.startsWith('>>> ') && (/^\.\.\.\s/.test(part) || last.endsWith('\\'))) {
      joined[joined.length - 1] =
        last.replace(/\\$/, '').trimEnd() + ' ' + part.replace(/^\.\.\.\s+/, '');
    } else joined.push(part);
  }
  let matrix: [string, string] | undefined;
  for (let i = 0; i + 1 < joined.length && tests.length < 24; i++) {
    const setup = /^>>> (case1|sample_map) = (\[\[[\d,\[\] ]+\]\])$/.exec(joined[i]);
    if (setup) {
      matrix = [setup[1], setup[2]];
      continue;
    }
    const call = /^>>>\s+(?:(\w+) = )?(\w+)[ \t]*\((.*)\)$/.exec(joined[i]);
    if (!call || call[2] !== name) {
      if (joined[i].startsWith('>>>')) matrix = undefined;
      continue;
    }
    const args =
      matrix && (call[3] === matrix[0] || call[3].startsWith(matrix[0] + ','))
        ? matrix[1] + call[3].slice(matrix[0].length)
        : call[3];
    let expected = joined[i + 1];
    if (call[1]) {
      const comparison = '>>> ' + call[1] + ' == ';
      if (!expected.startsWith(comparison) || joined[i + 2] !== 'True') continue;
      expected = expected.slice(comparison.length);
    }
    if (!literal(args) || !expected || !literal(expected)) continue;
    tests.push({
      id: 'docstring-example-' + (tests.length + 1),
      expression: args === call[3] && !call[1] ? call[0].slice(3).trim() : name + '(' + args + ')',
      expected,
    });
  }
  return tests;
}

// Confirm the source paragraph and the printed example together. The same
// corrected lines feed the locked prompt, reference solution and test panel.
function correctedExamples(anchor: string, name: string, body: string[], header: string) {
  const original = body.join('\n');
  let text = original;
  if (anchor === '2CE8A5A8' && name === 'count_longest_chain_wrap')
    text = text.replace(
      '>>> count_longest_chain_wrap([1, 7, 7, 7, 3, 3, 5, 1, 3, 3, 3, 3], 3)\n    3\n',
      '>>> count_longest_chain_wrap([1, 7, 7, 7, 3, 3, 5, 1, 3, 3, 3, 3], 3)\n    4\n',
    );
  if (
    anchor === '05AFAAE3' &&
    name === 'substring_with_largest_sum' &&
    original.includes('>>> substring_with_largest_sum("0")\n    \'\'')
  )
    text = text.replace(
      '>>> substring_with_largest_sum("000")\n    \'0\'\n',
      '>>> substring_with_largest_sum("000")\n    \'\'\n',
    );
  if (anchor === '3843ED14' && name === 'read_survival_data')
    text = text.replace(
      '>>> get_data("taitanic_small.csv")\n    [[0, male], [1, famale], [1, famale]]',
      ">>> read_survival_data(\"taitanic_small.csv\")\n    [[0, 'male'], [1, 'female'], [1, 'female']]",
    );
  if (anchor === '5E5862D1' && name === 'calculate_survival_rate')
    text = text.replace(
      /(>>> calculate_survival_rate\(\[.+,\n) +(?=\[1, 'female'\]\],)/g,
      '$1    ...     ',
    );
  if (
    anchor === '0774B049' &&
    name === 'express_checkout' &&
    header.startsWith('EXPRESS_LIMIT = 8\n')
  ) {
    const small = ">>> express_checkout({'banana': 3, 'soy milk': 1, 'peanut butter': 1})";
    const large = ">>> express_checkout({'banana': 3, 'soy milk': 1, 'twinkie': 5})";
    text = text.replace(
      [small, large, '"""'].join('\n    '),
      [small, 'True', large, 'False', '"""'].join('\n    '),
    );
  }
  if (
    anchor === '60535120' &&
    name === 'words_frequency' &&
    original.includes(">>> d == {'ab': 2, 'bc': 2, 'cd': 1}")
  )
    text = text.replace(
      ">>> words_frequency(['ab', 'Ab', 'bc', 'cd', 'bc'])",
      ">>> d = words_frequency(['ab', 'Ab', 'bc', 'cd', 'bc'])",
    );
  return text === original ? body : text.split('\n');
}

// The practice map holds a corrected function signature, but many Word
// originals print the docstring and examples only in the question paragraphs.
// Match the same function at the end of the question, never the answer range.
export function handoutFunction(rows: LessonRow[], { start, end, code }: PracticeEntry) {
  const header = code?.trimEnd();
  if (!header || !header.endsWith(':')) return;
  const signature = header.split('\n').at(-1)!;
  const name = /^def\s+(\w+)\s*\(/.exec(signature)?.[1];
  if (!name || header.match(/^def\s/gm)?.length !== 1) return;
  let first = end - 1;
  while (first >= start && /^def\s+(\w+)\s*\(/.exec(rows[first].python ?? '')?.[1] !== name)
    first--;
  if (first < start) return;
  const lines: string[] = [];
  for (let i = first; i < end; i++) {
    const row = rows[i];
    if (
      row.picture ||
      row.table ||
      row.code ||
      row.list ||
      (row.python === undefined && row.text.trim())
    )
      return;
    lines.push(row.python ?? '');
  }
  const headerEnd = lines.findIndex((s) => s.trimEnd().endsWith(':'));
  if (headerEnd < 0) return;
  const body = lines.slice(headerEnd + 1);
  let todo = false;
  while (body.length && /^(?:pass|\.\.\.|#\s*TODO\b.*)?$/i.test(body.at(-1)!.trim())) {
    if (body.pop()!.trimStart().startsWith('#')) todo = true;
  }
  // An explicit TODO may follow teacher-supplied initial assignments. Keep
  // those lines in the fixed part of the function, above the editable block.
  const setup: string[] = [];
  while (todo && /^    \w+(?:,\s*\w+)*\s*=(?!=).+/.test(body.at(-1) ?? ''))
    setup.unshift(body.pop()!);
  // Do not swallow a second function, a partially supplied implementation,
  // a table, or additional instructions following the closing delimiter.
  const quote = body
    .find((s) => s.trim())
    ?.trim()
    .match(/^[rRuU]?("""|''')/)?.[1];
  if (
    body.length &&
    (!quote || !body.at(-1)?.trimEnd().endsWith(quote) || body.join('\n').split(quote).length !== 3)
  )
    return;
  const corrected = correctedExamples(rows[first].id, name, body, header);
  const imports = [];
  for (let i = first - 1; i >= start; i--) {
    const row = rows[i];
    if (row.picture || row.table || row.list || row.code) break;
    if (!row.text.trim()) continue;
    const line = row.python?.trim();
    if (!line) break;
    if (!header.split('\n').includes(line)) {
      if (!/^(?:from [\w.]+ import |import )[\w., ]+$/.test(line)) break;
      imports.unshift(line);
    }
    first = i;
  }
  // The printed Titanic setup already imports Any alongside TextIO.
  // Keep the teacher's import, without repeating the generated one.
  const merged =
    imports.includes('from typing import TextIO, Any') &&
    header.split('\n').includes('from typing import Any');
  const signatureBlock = [
    ...imports,
    merged ? header.replace(/^from typing import Any\n/m, '') : header,
  ].join('\n');
  const source = [signatureBlock, ...corrected].join('\n');
  const slot: CodeSlotTemplate | null = body.length
    ? deriveTemplateFromStarter(source)
    : {
        template: signatureBlock + '\n    {{body}}',
        slots: [{ id: 'body', kind: 'block' }],
        initialValues: {},
        derived: true,
      };
  if (!slot || slot.initialValues.body || [source, ...setup].some((s) => s.includes('{{'))) return;
  // Older drafts kept just the doctests in the editor for long descriptions.
  // Reconstruct that exact locked prefix for migration. The current editor
  // continues across pages and can keep the complete original docstring.
  const opening = body.findIndex((s) => s.trim() === quote);
  const example = body.findIndex((s) => s.trimStart().startsWith('>>>'));
  const previousExamplePrefix =
    opening >= 0 && example > opening + 1 && body.at(-1)?.trim() === quote
      ? [signatureBlock, body[opening], ...body.slice(example), ...setup, ''].join('\n')
      : undefined;
  if (setup.length)
    slot.template = slot.template.replace(/    \{\{body\}\}$/, () =>
      [...setup, '    {{body}}'].join('\n'),
    );
  const starterCode = initialCodeForSlots(slot);
  return {
    first,
    name,
    content: {
      starterCode,
      template: slot.template,
      slots: slot.slots,
      publicTests: examples(corrected, name),
      previousStarterCode: code,
      ...(previousExamplePrefix ? { previousExamplePrefix } : {}),
      ...(merged || corrected !== body
        ? {
            previousFullPrefix: [merged ? header : signatureBlock, ...body, ...setup, ''].join(
              '\n',
            ),
          }
        : {}),
      ...(setup.length ? { fixedSetup: setup.join('\n') + '\n' } : {}),
    },
  };
}

export type HandoutFunction = NonNullable<ReturnType<typeof handoutFunction>>;

// Use the same locked prefix as the student's editor. A teacher may supply
// just the body or repeat the signature with a shorter example docstring.
export function functionSolution(program: HandoutFunction, answer: string) {
  const key = answer
    .replace(/^\s*Answer[ \t]*[:：]?[ \t]*\n/i, '')
    .replace(/\r\n/g, '\n')
    .trimEnd();
  const header = program.content.previousStarterCode?.trimEnd();
  if (!header || !key) return key;
  const body = key.startsWith(header + '\n')
    ? key.slice(header.length + 1).replace(/^\s*[rRuU]?("""|''')[\s\S]*?\1[ \t]*\n/, '')
    : key;
  if (!body.trim() || /^[^\s]/m.test(body)) return key;
  return restoreHandoutCode(program.content, header + '\n' + body);
}

// Upgrade only drafts based on the original skeleton. Never rewrite saved
// attempts or discard edits to the imports or signature.
export function restoreHandoutCode(content: Record<string, unknown>, code: string) {
  const { previousStarterCode: previous, starterCode } = content;
  if (typeof previous !== 'string' || typeof starterCode !== 'string') return code;
  for (const old of [content.previousExamplePrefix, content.previousFullPrefix]) {
    if (typeof old === 'string' && old && code.startsWith(old)) {
      return starterCode.slice(0, starterCode.lastIndexOf('\n') + 1) + code.slice(old.length);
    }
  }
  const header = previous.trimEnd();
  if (code.trimEnd() === header) return starterCode;
  if (!code.startsWith(header + '\n')) return code;
  const body = code.slice(header.length + 1);
  if (/^\s*(?:[rRuU]?"""|[rRuU]?''')/.test(body) || /^[^\s]/m.test(body)) return code;
  const prefix = starterCode.slice(0, starterCode.lastIndexOf('\n') + 1);
  const setup = content.fixedSetup;
  if (typeof setup === 'string' && body.startsWith(setup)) return prefix + body.slice(setup.length);
  return prefix + body;
}
