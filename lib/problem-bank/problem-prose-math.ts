import { repairMalformedProblemMath } from './repair-malformed-math';

const INLINE_TOKEN =
  /(`+)([^\n]*?)\1|(?<!\\)\$\$(?:\\[\s\S]|[^\\])*?\$\$|(?<!\\)\$(?:\\[\s\S]|[^$\\])+?\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g;
const LATEX_COMMAND =
  /\\(?:d?frac|tfrac|sqrt|log|ln|sin|cos|tan|lim|sum|prod|int|mathbb|mathbf|cdot|times|left|right)(?![A-Za-z])/;

/** Imported prices may have spaces or an extra delimiter after the escape. */
export function normalizeProblemCurrency(text: string) {
  return text.replace(/(\x60+)[^\n]*?\1|\\[ \t]+\$(?=\d)|\\\$[ \t]+\$(?=\d)/g, (value, code) =>
    code ? value : '\\$',
  );
}

// Recover line breaks only in existing lists whose next marker was itself
// typeset as math. A minus sign in the body of an expression is not a bullet.
function repairJoinedList(line: string) {
  const indent = line.match(/^([ \t]*)(?:-|\d+\.) /)?.[1];
  if (indent === undefined || line.includes('`') || !/\. \$(?:-|\d+\.)\$ /.test(line)) return line;
  return line
    .replace(/ +\$\.\$/g, '.')
    .replace(
      /\. +(?:\$(-|\d+\.)\$|(-|\d+\.)) +/g,
      (_, wrapped: string, bare: string) => '.\n' + indent + (wrapped ?? bare) + ' ',
    )
    .replace(
      / (\$?[a-z][a-z0-9'()=-]*\$?) +\$([a-z ]{3,})\$ +([-+<>\da-z=]+)\./g,
      (_, lhs: string, words: string, rhs: string) =>
        ' ' + (lhs.startsWith('$') ? lhs : '$' + lhs + '$') + ' ' + words + ' $' + rhs + '$.',
    )
    .replace(/ ((?:[a-z]\([a-z\d()=-]+\))=-?\d+)\./g, (_, expr: string) => ' $' + expr + '$.');
}

function repairProse(text: string): string {
  // A few imported choice labels have an extra outer dollar pair enclosing
  // a single inline expression and its punctuation. Preserve the expression.
  text = text.replace(
    /^\$[ \t]+(\$[^$\n]+?\$)(?:([.。!?])\$)?$/gm,
    (_, math: string, punctuation?: string) => math + (punctuation ?? ''),
  );
  text = normalizeProblemCurrency(text).replace(
    /^\$\$\s*([A-Z][a-zA-Z ,]+ is)\s+(?=[A-Za-z]\([a-z]\)\s*=\s*\\begin\{cases\})/gm,
    (_, caption: string) => caption + '\n$$\n',
  );
  // Keep the existing legacy dollar-run repair without rewriting valid formulas
  // that contain escaped currency symbols. Fenced programs are handled separately.
  text = text
    .split('\n')
    .map(repairJoinedList)
    .map((line) =>
      /\${3,}|\$[\u3400-\u9fff]/u.test(line)
        ? repairMalformedProblemMath(line.replaceAll('\\$', '\\literalPrice{}')).replaceAll(
            '\\literalPrice{}',
            '\\$',
          )
        : line,
    )
    .join('\n');
  const graphContext = /图[像象形]|变换|\b(?:graphs?|transformations?)\b/i.test(text);
  const plainText = (value: string) =>
    value
      .replace(/\be\^x(?= (?:ante|post)\b|-(?:coupon|dividend)\b)/g, 'ex')
      .replace(/(?<=\d)\{\s*,\s*\}(?=\d{3}(?:\D|$))/g, ',');
  let result = '';
  let cursor = 0;
  for (const match of text.matchAll(INLINE_TOKEN)) {
    result += plainText(text.slice(cursor, match.index));
    const value = match[2]?.trim();
    const isCode = value && /["']|\b(?:print|return|def|import|lambda)\b/.test(value);
    const graphIdentity = graphContext && value && /^[a-z]\s*=\s*[A-Z]\([a-z]\)$/.test(value);
    const inlineMath =
      match[1] === '`' && value && !isCode && (LATEX_COMMAND.test(value) || graphIdentity);
    const token = match[0];
    // Only unwrap code after matching a whole expression. Replacing across
    // tokens would consume the inner two dollars of "$x$ and `name` and $y$".
    const codeLabel = /^\$((?:[a-zA-Z,./ ]*`[^`$\n]+`)+[a-zA-Z,./ ]*)\$$/.exec(token);
    // A bare exchange-rate unit is ordinary text. The math font has no
    // glyph metrics for the euro sign, which can collapse spacing in Word.
    const rate = /^(?:\$|\\\()(\d+(?:\.\d+)?\/€)(?:\$|\\\))$/.exec(token);
    if (codeLabel) result += codeLabel[1];
    else if (rate) result += rate[1];
    // Some imports contain an unmatched opening brace instead of the
    // backslash on an infix operator. Never change balanced TeX or code.
    else if (!match[1] && token.includes('{mod ') && !token.includes('}')) {
      result += token.replace(/(\s)\{mod /g, '$1\\mod ');
    } else
      result += inlineMath
        ? value.startsWith('$') && value.endsWith('$')
          ? value
          : `$${value}$`
        : token;
    cursor = match.index + match[0].length;
  }
  return result + plainText(text.slice(cursor));
}

/** Repair legacy prose markup only; never rewrite stored data or fenced program code. */
export function repairProblemProseMath(text: string): string {
  let result = '';
  let prose = '';
  let fence: { character: string; length: number } | null = null;
  for (const line of text.split(/(?<=\n)/)) {
    const marker = line.match(/^\s*(`{3,}|~{3,})([^\r\n]*)/);
    if (fence) {
      result += line;
      if (
        marker &&
        marker[1][0] === fence.character &&
        marker[1].length >= fence.length &&
        !marker[2].trim()
      )
        fence = null;
    } else if (marker) {
      result += repairProse(prose) + line;
      prose = '';
      fence = { character: marker[1][0], length: marker[1].length };
    } else {
      prose += line;
    }
  }
  return result + repairProse(prose);
}

// Currency signs from PDF imports must not absorb all the prose up to the
// next price or percentage. Keep delimited numbers and expressions intact.
export function escapeProblemPrices(text: string) {
  return text.replace(
    /\x60+[^\x60\n]*?\x60+|(?<![\\$])\$(?![ \t]+\d+\.(?:\s|$)|\d+\.\s*[\u3400-\u9fff])[ \t]*(\d+(?:,\d{3})*(?:\.\d+)?)(?=[ \t]+[a-zA-Z]{2,}\b|[.,;:!?](?:\s|$)|[，。；：！？](?!\$))/g,
    (source, amount: string, offset: number, input: string) =>
      !amount ? source : (/[a-zA-Z]/.test(input[offset - 1] ?? '') ? ' ' : '') + '\\$' + amount,
  );
}

/** Keep explicit math intact while the Markdown parser handles tables, lists and emphasis. */
export function protectProblemMath(text: string, render: (source: string) => string) {
  const expressions: string[] = [];
  // Keep literal prices out of the second LaTeX pass as well. Unlike a
  // formula they must not consume a Word equation index.
  let price = 'SYNPROTECTEDPRICETOKEN';
  while (text.includes(price)) price += 'X';
  const restorePrices = (value: string) => value.replaceAll(price, '$');
  const protectedText = escapeProblemPrices(text).replace(
    /(`+)[^\n]*?\1|\\\$[ \t]*(?=\d)|(?<!\\)\$\$(?:\\[\s\S]|[^\\])*?\$\$|(?<!\\)\$(?:\\[\s\S]|[^$\\])+?\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g,
    (source, _code, offset: number, input: string) => {
      if (source.includes('`')) return source;
      if (source.startsWith('\\$')) return price;
      // Handle monetary prose after finding its boundaries, so it cannot
      // change the interpretation of an adjacent dollar in the first pass.
      if (/^\$[A-Za-z ]+€\d+(?:\.\d+)?\$$/.test(source)) return source.slice(1, -1);
      const token = `SYNPROTECTEDMATH${expressions.length}TOKEN`;
      expressions.push(render(source));
      // PDF imports put spaces just inside delimiters. TeX discards them,
      // so retain a word boundary when the next character is a letter.
      const before = /^\$[ \t]/.test(source) && /[a-zA-Z]/.test(input[offset - 1] ?? '');
      const after = /[ \t]\$$/.test(source) && /[a-zA-Z]/.test(input[offset + source.length] ?? '');
      return (before ? ' ' : '') + token + (after ? ' ' : '');
    },
  );
  return {
    text: protectedText,
    plainText: restorePrices(protectedText),
    restore: (html: string) =>
      restorePrices(html).replace(
        /SYNPROTECTEDMATH(\d+)TOKEN/g,
        (token, index: string) => expressions[Number(index)] ?? token,
      ),
  };
}
