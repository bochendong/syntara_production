import {
  escapeProblemPrices,
  normalizeProblemCurrency,
} from '../../../../../lib/problem-bank/problem-prose-math';

// Some legacy imports put inline dollars around the prose between expressions,
// or end a formula on the next line. Retry only those lines, leaving intact
// expressions, Markdown tables, programs and display equations alone.
const rawCommand =
  /\\(?:[dt]?frac|sqrt|left|right|pi|mathrm|operatorname|sin|cos|int|sum|lim|Delta|Pi|sigma|approx|leq|geq|qquad)(?![a-zA-Z])/;

function unbalanced(value: string) {
  return (
    (value.match(/(?<!\\)\{/g)?.length ?? 0) !== (value.match(/(?<!\\)\}/g)?.length ?? 0) ||
    (value.match(/\\left\b/g)?.length ?? 0) !== (value.match(/\\right\b/g)?.length ?? 0)
  );
}

function containsProse(value: string) {
  const bare = value.replace(
    /\\(?:operatorname|mathrm|text|mathbf|mathcal|mathbb)\{[^{}]*\}|[_^]\{[a-zA-Z]+\}|\\[a-zA-Z]+|\\[%$,;!]/g,
    ' ',
  );
  return /[\u3400-\u9fff]|[a-z]{3,}/.test(bare);
}

function isolatedMath(value: string) {
  return (
    !containsProse(value) &&
    /\\[a-zA-Z%$]+|[=^_<>+\-*/]|^[a-zA-Z](?:,[a-zA-Z])?$|^\d+(?:,\d{3})*(?:\.\d+)?[.,]?$/.test(
      value,
    )
  );
}

function repairLine(line: string, exposed: boolean) {
  if (!line.includes('$') || /^\s*(?:\||\$\|\$)/.test(line)) return line;
  // A damaged closing delimiter can look like a single unmatched brace.
  line = line.replace(
    /(?<!\\)\$([a-zA-Z]\s*[<>]=?\s*-?\d+)\}(?=[.!?]\s*$)/,
    (_, relation: string) => '$' + relation + '$',
  );
  // Year/time labels are not money. Keep actual amounts out of the
  // delimiter-recovery pass, including lines with percentages or formulas.
  line = line.replace(
    /\b(year|time) \$(\d+) ((?:until|to) \1)\$ (\d+)/g,
    (_, unit: string, from: string, span: string, to: string) =>
      unit + ' $' + from + '$ ' + span + ' $' + to + '$',
  );
  if (escapeProblemPrices(line) !== line) return line;
  const parts = line.split(/(?<!\\)\$/);
  const inverted = parts.some(
    (piece, i) =>
      i % 2 &&
      i + 1 < parts.length &&
      !/[=^_<>]/.test(piece) &&
      containsProse(piece) &&
      (isolatedMath(parts[i - 1].trim()) || isolatedMath(parts[i + 1].trim())),
  );
  const odd = parts.length % 2 === 0;
  if (
    !inverted &&
    !(exposed && rawCommand.test(line)) &&
    !(odd && parts.length > 2 && parts.some((part) => isolatedMath(part.trim())))
  )
    return line;
  // A literal amount must not lose its dollar sign on a line with formulas.
  if (/(?<!\\)\$\d+(?:,\d{3})*(?:\.\d+)?(?:[ \t]+[a-zA-Z]|\.?$)/.test(line) && !inverted)
    return line;
  const result: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    let piece = parts[i];
    // A spurious pair of dollar signs may divide one fraction or delimiter.
    if (unbalanced(piece)) {
      if (i + 2 >= parts.length) return line;
      piece += parts[i + 1] + parts[i + 2];
      i += 2;
      if (unbalanced(piece)) return line;
    }
    const math = piece.trim();
    if (isolatedMath(math)) result.push(piece.replace(math, () => '\\(' + math + '\\)'));
    else result.push(piece);
  }
  return result.join('').replace(/[ \t]+(?=[.,;:，。；：])/g, '');
}

// An imported payoff table may have all data rows on one line, interleaving
// literal and math-wrapped pipes. Check the divider's column count before
// splitting, so absolute values and ordinary empty cells are left alone.
function repairTableRow(line: string, divider: string | undefined) {
  if (!line.startsWith('$|$') || !divider || !/^\|(?:\s*:?-+:?\s*\|)+$/.test(divider)) return;
  const width = divider.split('|').length;
  const rows = line.replaceAll('$|$', '|').split(/(?<=\|)[ \t]+(?=\|)/);
  if (rows.length < 2 || rows.some((row) => row.split('|').length !== width)) return;
  return rows
    .map((row) =>
      row
        .split('|')
        .map((cell) => {
          const value = cell.trim();
          // A grouped negative payoff may also occur in full in another row.
          const negative = value.match(/^- +\$([^$]+)\$$/);
          if (negative && line.includes('$-(' + negative[1] + ')$'))
            return ' $-(' + negative[1] + ')$ ';
          return !value.includes('$') && isolatedMath(value) ? ' $' + value + '$ ' : cell;
        })
        .join('|'),
    )
    .join('\n');
}

export function wordSolutionMath(source: string, html: string) {
  // In some imported numbered answers all line breaks (including fenced
  // listings) were stored literally. Preserve escapes in strings and inline code.
  if (/^1\. [^\n]*\\n2\. /.test(source) && !source.includes('\n')) {
    return source
      .replace(/(?<!\\)\\n(?=\d+\. )/g, '\n')
      .replace(
        /\\n(\x60{3}[\w+-]+)(\\n.*?\\n)\x60{3}\\n/g,
        (_, fence: string, body: string) =>
          '\n' +
          fence +
          body.replace(/"[^"]*"|'[^']*'|(?<!\\)\\n/g, (match) => (match === '\\n' ? '\n' : match)) +
          '\x60\x60\x60\n',
      );
  }
  // An extra display opener and a Chinese list separator can break a single
  // logarithm into two inline formulas. Require the entire damaged wrapper.
  const log = source.match(/^\$\$ +\$([a-zA-Z]=\\(?:ln|log))\$ *、 *\$([^$\n]+)\$\.\$$/);
  if (log && isolatedMath(log[2]) && !unbalanced(log[2]))
    return '$' + log[1] + '(' + log[2] + ')$.';
  if (!source.includes('$') || /[\x60]|~~~|(?<!\\)\$\$|\\[([]|\\begin\{/.test(source))
    return source;
  const exposed = rawCommand.test(html.replace(/<[^>]*>/g, ''));
  return (
    normalizeProblemCurrency(source)
      // A discount factor sometimes has dollar signs instead of parentheses
      // around the base, leaving the exponent detached inside the expression.
      .replace(
        /(?<!\\)\$([^$\n]+?)\s*\$(\d+[+-][A-Za-z]_[a-zA-Z])\$\s*(\^\{-?\d+\}[^$\n]*\\\$)/g,
        (raw, start: string, base: string, end: string) =>
          isolatedMath(start.trim()) ? '$' + start + '(' + base + ')' + end : raw,
      )
      // Keep a closing delimiter with its expression, including multi-line sums.
      .replace(
        /(?<!\\)\$[ \t]*((?:[^$\\\n\u3400-\u9fff]|\\.|[\n](?![\n]))+?)\n\$(?=[A-Za-z\d\u3400-\u9fff])/g,
        (original, math: string) =>
          isolatedMath(math.trim()) ? '$' + math.replaceAll('\n', ' ') + '$\n' : original,
      )
      .replace(
        /(?<!\\)\$([^$\n]+\\\$[ \t]*\d[\d{},.]*\d)\.(?= [A-Z][a-z]+ )/g,
        (_, expression: string) => '$' + expression + '$.',
      )
      .split('\n')
      .map((line, i, lines) => repairTableRow(line, lines[i - 1]) ?? repairLine(line, exposed))
      .join('\n')
  );
}
