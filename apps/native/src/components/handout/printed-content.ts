import { renderMathToHtml } from '../../lib/math-engine';
import { styledPromptRuns, wordPromptBlocks } from '../chat-rich/word-prompt-blocks';

export async function diagram(src: string, [x, y, width, height]: number[], maxHeight: number) {
  const image = new Image();
  image.src = src;
  await image.decode();
  if (x < 0 || y < 0 || x + width > image.naturalWidth || y + height > image.naturalHeight) return;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
  image.src = canvas.toDataURL('image/png');
  image.style.cssText = 'display:block;width:100%;height:auto;object-fit:contain;margin:10px auto';
  image.style.maxWidth = Math.min(width, Math.round((maxHeight * width) / height)) + 'px';
  image.alt = '题图';
  return image;
}

export function typeset(text: string, figure?: HTMLImageElement | HTMLImageElement[]) {
  const figures = !figure ? [] : Array.isArray(figure) ? figure : [figure];
  const result = document.createDocumentFragment();
  const heading =
    /^(Example|Exercise|Question|Series by substitution|Series by Differentiation)[:：]?\s*\n/i.exec(
      text,
    );
  if (heading) {
    const label = document.createElement('strong');
    label.className = 'hl-printed-label';
    label.textContent = heading[0].trim();
    result.append(label);
    text = text.slice(heading[0].length);
  }
  for (const [i, section] of text.split('@@figure@@').entries()) {
    if (i && figures[i - 1]) result.append(figures[i - 1]);
    // Match the existing Word table parser so that pipes in formulas stay inside cells.
    if (/^\s*\|\s*:?-{3,}/m.test(section)) {
      for (const block of wordPromptBlocks(section)) {
        if (block.kind !== 'table') {
          const text = block.kind === 'prose' ? block.value : block.lines.join('\n');
          result.append(printedRuns(text));
          continue;
        }
        const table = document.createElement('table');
        table.className = 'hl-printed-table';
        const head = table.createTHead();
        const body = table.createTBody();
        block.rows.forEach((cells, index) => {
          const row = (index ? body : head).insertRow();
          for (const content of cells) {
            const cell = document.createElement(index ? 'td' : 'th');
            cell.append(printedRuns(content));
            row.append(cell);
          }
        });
        result.append(table);
      }
    } else result.append(printedRuns(section.trim()));
  }
  if (!text.includes('@@figure@@')) result.append(...figures);
  return result;
}

function printedRuns(section: string) {
  const result = document.createDocumentFragment();
  const runs = Array.from(styledPromptRuns(section.trim()));
  const display = (i: number) => {
    const r = runs[i];
    return r?.type === 'math' && (r.displayMode || r.delimiter === '$$');
  };
  for (const [index, run] of runs.entries()) {
    const span = document.createElement(
      run.style === '**' ? 'strong' : run.style === '*' ? 'em' : 'span',
    );
    if (run.type === 'math') {
      if (display(index)) span.className = 'hl-printed-equation';
      span.innerHTML = renderMathToHtml(run.value, { displayMode: display(index) });
      span.setAttribute('aria-label', run.value);
    } else {
      let value = run.value;
      if (display(index - 1)) value = value.trimStart();
      if (display(index + 1)) value = value.trimEnd();
      span.textContent = value;
    }
    result.append(span);
  }
  return result;
}
