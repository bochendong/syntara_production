import { equation } from '../../apps/native/src/components/word-insert.ts';
import { Stop } from './review.mjs';

function markup(reason = '存在无法可靠排版的标记、表格或链接。') {
  throw new Stop('markup', reason, '检查原文分隔符和代码缩进，补齐对应格式支持。');
}
function formula(source) {
  // As in handout-ai, the MathML bridge otherwise turns ℝ into plain R.
  const symbols = [];
  const latex = source.replace(/\\mathbb\s*\{([NZQRC])\}|[ℕℤℚℝℂ]/gu, (s, k) => {
    symbols.push(k ? 'ℕℤℚℝℂ'['NZQRC'.indexOf(k)] : s);
    return '\\text{SYNTARADOUBLESTRUCK}';
  });
  if (
    /SYNTARADOUBLESTRUCK|\\\\|\\newline\b|\p{Script=Han}/u.test(source) ||
    /\\(?:mathbb|begin|end|def|newcommand|includegraphics|href|html|color|phantom|tag)\b/.test(
      latex,
    )
  )
    markup('公式含多行结构、嵌入文字或尚未验证的命令。');
  const result = equation(latex);
  const omml = result?.omml.replaceAll('SYNTARADOUBLESTRUCK', () => symbols.shift() ?? '');
  if (!omml || symbols.length || /<m:t\b[^>]*>[^<]*<(?!\/m:t>)/.test(omml))
    throw new Stop(
      'formula',
      '公式无法可靠转换为 Word 原生公式。',
      '核对公式语法和符号，禁止退回纯文本。',
    );
  return { omml };
}
function inline(line) {
  const parts = [];
  for (let i = 0; i < line.length; ) {
    const marker = line.startsWith('$$', i) ? '$$' : line[i];
    if (['`', '$', '$$'].includes(marker)) {
      const end = line.indexOf(marker, i + marker.length);
      if (end <= i + marker.length) markup('公式或行内代码的分隔符为空或未配对。');
      const text = line.slice(i + marker.length, end);
      parts.push(marker === '`' ? { text, code: true } : formula(text));
      i = end + marker.length;
    } else {
      const text = /^[^`$]+/.exec(line.slice(i))[0];
      if (/!\[|\]\(|<\/?[a-z][^>]*>|\\[a-zA-Z([]|(?:^|\s)(?:\*\*|~~)|\{\{|\}\}/.test(text))
        markup();
      parts.push({ text });
      i += text.length;
    }
  }
  return parts;
}

export function paragraphs(text) {
  if (!text.isWellFormed() || /[\p{Cc}\uFFFE\uFFFF]/u.test(text.replace(/[\r\n]/g, ''))) markup();
  let fence;
  const rows = [];
  for (const line of text.replaceAll('\r\n', '\n').split('\n')) {
    if (fence) {
      if (line.trim() === fence) {
        if (!rows.at(-1)?.code || rows.at(-1).endCode) markup('代码块没有内容。');
        rows.at(-1).endCode = true;
        fence = undefined;
      } else {
        if (line.length > 80) markup('代码超过 80 列，换行可能改变语义。');
        rows.push({ runs: [{ text: line, code: true }], code: true });
      }
      continue;
    }
    if (!line.trim()) continue;
    const open = /^(```|~~~)(?:[\w+-]+)?\s*$/.exec(line);
    if (open) {
      fence = open[1];
      continue;
    }
    if (/^\s*(?:#{1,6}\s|\||(?:[-:]+\s*\|)|~~~|```)|\|\s*:?-{3,}/.test(line)) markup();
    rows.push({ runs: inline(line), display: /^\$\$.*\$\$$/.test(line) });
  }
  if (fence) markup('代码块没有结束标记。');
  if (!rows.length || !rows[0].runs.some((r) => r.omml || r.text.trim()))
    markup('排版后缺少首段内容。');
  return rows;
}

export function prepare(prompt) {
  const stem = paragraphs(prompt.stem);
  if (prompt.unit)
    stem.push(
      ...paragraphs((/[\p{Script=Han}]/u.test(prompt.stem) ? '单位　' : 'Unit    ') + prompt.unit),
    );
  const options =
    prompt.options?.map((label, i) => {
      try {
        return paragraphs(label);
      } catch (error) {
        if (error instanceof Stop)
          error.issue.reason = '选项 ' + String.fromCharCode(65 + i) + ' ' + error.issue.reason;
        throw error;
      }
    }) ?? [];
  const visible = options.map((blocks) =>
    blocks
      .map((b) => b.runs.map((r) => r.omml ?? r.text).join(''))
      .join('\n')
      .trim(),
  );
  if (new Set(visible).size !== options.length)
    throw new Stop('duplicate_choice', '排版后两个选项无法区分。', '对照原题核对选项文字及格式。');
  return { stem, options };
}
