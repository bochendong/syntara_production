import { pythonLineTokens } from '../problem-bank/python-tokens';
import { wordPromptBlocks, wordPromptInline } from './word-prompt-blocks';
import type { WordQuestion } from './word-question';

// A continuation omits the shared introduction, so it needs its own copy of
// the conditions and figures. Never shorten partial matches or program text.
export function printedPart({ question, part, images, continuation }: WordQuestion) {
  if (!part || continuation) return part;
  const intro = question.trim();
  const full = part.prompt.trim();
  const suffix = full.slice(intro.length);
  const repeated =
    /[.!?。！？][”"’']?$/.test(intro) &&
    !/```|~~~/.test(intro) &&
    full.startsWith(intro) &&
    /^\s+\S/.test(suffix);
  return {
    ...part,
    prompt: repeated ? suffix.trimStart() : part.prompt,
    images: part.images?.filter(
      (image) =>
        !images?.some((original) => {
          const keys = Object.keys({ ...original, ...image }) as (keyof typeof image)[];
          return keys.every((key) => original[key] === image[key]);
        }),
    ),
  };
}

function hintBreak(value: string) {
  if (!value.includes('\\n\\n**')) return value;
  for (const run of wordPromptInline(value))
    if (run.type !== 'text' && run.value.includes('\\n\\n**')) return value;
  return value.replace(/([.!?。！？])\\n\\n(?=\*\*(?:Hint:|提示：)\*\*)/g, '$1\n\n');
}

// Quoted statements in logic exercises are sentences, unlike a comparison
// operator or an R console prompt. Leave code fences untouched.
function printedQuote(value: string) {
  return value.replace(/^> ([“"‘']?[A-Z][^\n]*[.?!][”"’']?)[ \t]*$/gm, (line, sentence: string) => {
    if (!sentence.includes(' ') || sentence.includes('<-')) return line;
    return /^[“"‘']/.test(sentence) ? sentence : '“' + sentence + '”';
  });
}

// These are printed blanks in a written-response prompt. Keep the template
// and any literal Python examples (including docstrings and comments) intact.
function printedPython(lines: string[]) {
  let triple: string | null = null;
  let count = 0;
  const printed = lines.map((line) => {
    const parsed = pythonLineTokens(line, triple);
    triple = parsed.tripleStringMarker;
    if (
      parsed.tokens.some(
        (token) =>
          (token.kind === 'string' || token.kind === 'comment') && token.text.includes('{{'),
      )
    )
      return line;
    return line.replace(/(^|\s|\(|\belse)\{\{[a-z]\w+\}\}(?=\s|:|\)|$)/g, (_, before: string) => {
      count++;
      return (before === 'else' ? 'else ' : before) + '______';
    });
  });
  return count >= 2 ? printed : lines;
}

export function printedPromptBlocks(source: string, prompt: WordQuestion) {
  const blocks = wordPromptBlocks(source);
  const written =
    prompt.answerBox && !prompt.table && !prompt.reserveResponse && source.includes('{{');
  const instructions = written
    ? blocks.flatMap((block) => (block.kind === 'prose' ? [block.value] : [])).join('\n')
    : '';
  for (const block of blocks) {
    if (block.kind === 'prose') block.value = printedQuote(hintBreak(block.value));
    if (
      block.kind === 'code' &&
      block.language === 'python' &&
      /\b(?:fill(?:ing)? in (?:only )?the blanks?|(?:indicated by|each of) the (?:\w+ )?boxes|complete (?:only the|the unit test))\b/i.test(
        instructions,
      )
    )
      block.lines = printedPython(block.lines);
    if (block.kind === 'table' && /\bgive the values\b/i.test(instructions)) {
      const marker = /^\{\{[a-z]\w*_[a-z0-9]+\}\}$/;
      block.rows = block.rows.map((row, index) =>
        index && row.filter((cell) => marker.test(cell)).length >= 2
          ? row.map((cell) => cell.replace(marker, '______'))
          : row,
      );
    }
  }
  return blocks;
}
