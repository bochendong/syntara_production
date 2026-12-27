// Some legacy imports put inline dollars around the prose between expressions,
// or end a formula on the next line. Only retry a Word reference if the first
// render still exposed a mathematical command to the reader.
const rawCommand =
  /\\(?:[dt]?frac|sqrt|left|right|pi|mathrm|operatorname|sin|cos|int|sum|lim)(?![a-zA-Z])/;

function unbalanced(value: string) {
  return (
    (value.match(/(?<!\\)\{/g)?.length ?? 0) !== (value.match(/(?<!\\)\}/g)?.length ?? 0) ||
    (value.match(/\\left\b/g)?.length ?? 0) !== (value.match(/\\right\b/g)?.length ?? 0)
  );
}

function isolatedMath(value: string) {
  const bare = value.replace(
    /\\(?:operatorname|mathrm|text|mathbf|mathcal|mathbb)\{[^{}]*\}|\\[a-zA-Z]+|\\[%$,;!]/g,
    ' ',
  );
  return (
    !/[\u3400-\u9fff]|[a-z]{3,}/.test(bare) &&
    /\\[a-zA-Z%$]+|[=^_<>+\-*/]|^[a-zA-Z]$|^\d+(?:\.\d+)?$/.test(value)
  );
}

function repairLine(line: string) {
  if (line.trimStart().startsWith('|')) return line;
  if (
    !rawCommand.test(line) &&
    ((line.match(/(?<!\\)\$/g)?.length ?? 0) % 2 === 0 ||
      /\$\d+(?:[.,]\d+)?(?:[ \t]+[a-zA-Z]|\.?$)/.test(line))
  )
    return line;
  // Keep escaped currency and the original numbers, operators and punctuation.
  const parts = line.replace(/\\[ \t]+\$(?=\d)/g, '\\$').split(/(?<!\\)\$/);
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

export function wordSolutionMath(source: string, html: string) {
  if (
    !source.includes('$') ||
    !rawCommand.test(source) ||
    !rawCommand.test(html) ||
    /[\x60]|~~~|(?<!\\)\$\$|\\[([]|\\begin\{/.test(source)
  )
    return source;
  return source.split('\n').map(repairLine).join('\n');
}
