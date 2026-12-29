// PHL245 uses a tilde for negation. A literal ASCII tilde in TeX would
// disappear into a nonbreaking space. Keep the course's predicate notation
// (including F(xy), repeated variables and intentionally unmatched brackets).
function formula(value: string) {
  const tex = value
    .replace(/[{}]/g, '\\$&')
    .replace(/[~∼]/g, '{\\sim}')
    .replace(/([∀∃][a-z]) *(?=[∀∃A-Z(~{])/g, '$1\\,')
    .replace(/∴ */g, '\\therefore\\;')
    .replace(/²/g, '^2');
  return '$' + tex + '$';
}

// Identify a whole argument before looking for shorter formulas in prose.
// Allow wrapping at the premise separators and before the conclusion.
function logicLine(line: string) {
  if (!line || /[$`\\]/.test(line)) return line;
  const argument = /^(\d+\. +)?([a-zA-Z()∀∃∼~∧∨→↔≠=∴，, ]+)$/.exec(line);
  if (argument && /[∴∀∃∧∨→↔]/.test(line) && !/[a-z]{3}|[A-Z]{2}/.test(line)) {
    const pieces = argument[2].trim().split(/(?<=[，,]) *| +(?=∴)/);
    return (argument[1] ?? '') + pieces.map((s) => formula(s.replace('，', ','))).join(' ');
  }

  // Imported countermodels use literal braces. Only accept a numeric
  // extension here, so the {{id}} blanks keep their original boundaries.
  const inline = (text: string) =>
    text
      .replace(
        /(?<![a-zA-Z])([P-Z]) *(->|→|∨|∧) *([P-Z])(?![a-zA-Z])/g,
        (_, a: string, op: string, b: string) => a + (op === '->' ? '→' : op) + b,
      )
      .replace(/([∀∃][a-z]) +(?=[A-Z][a-z]\b|[A-Z]\()/g, '$1')
      .replace(/(?:[A-Z]=)+\{[\d, ]*\}|[a-zA-Z0-9φψ∅ℝℕ()[\]~∼∀∃∈∧∨→←↔∴=≠≤≥<>+−/²|]+/g, (s) => {
        if (/[a-z]{3}|[A-Z]{2}/.test(s)) return s;
        if (/[~∼∀∃∈∧∨→←↔∴≠≤≥²]|[a-zA-Z\d][=<>][a-zA-Z\d∅{]|^[A-Za-z][a-z]?\([a-z]+\)$/.test(s))
          return formula(s);
        return s;
      });
  // The vertical bar in an absolute value is math, but a Word table
  // needs its separators outside the formula delimiters.
  return line.trimStart().startsWith('|') ? line.split('|').map(inline).join('|') : inline(line);
}

export function phlNotation(text: string) {
  if (/```|~~~/.test(text)) return text;
  return text.replace(/[^\n\r]+/g, logicLine);
}
