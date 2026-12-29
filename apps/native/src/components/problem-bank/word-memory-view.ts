import {
  memoryDiagramQuestionView,
  readProblemMemoryDiagram,
  type MemoryDiagramCell,
} from '../../../../../lib/problem-bank/memory-diagram';
import type { ProblemContentLanguage } from '../../lib/problem-language';
import { codeStatementPresentation } from '../../../../../lib/problem-bank/code-statement-presentation';
import type {
  NotebookProblemPublicCode,
  NotebookProblemPublicContent,
} from '../../../../../lib/problem-bank/schema';

// Some imports include both a numbered Markdown marker and an embedded
// question image. Word already places the image and caption below the prompt.
function embeddedFigures(content: Record<string, unknown>) {
  const key = content.type === 'fill_blank' ? 'stemTemplate' : 'stem';
  const source = content[key];
  if (typeof source !== 'string' || !source.includes('![') || content.type === 'code')
    return content;
  const assets = (content as NotebookProblemPublicContent).assets;
  if (!assets?.images?.length || /^\s*(?:\x60{3}|~{3})/m.test(source)) return content;

  const images = [...assets.images];
  const number = (label?: string) => /^(?:figure|图)[ -]*(\d+)$/i.exec(label?.trim() ?? '')?.[1];
  const stem = source.replace(
    /(?<![\\\x60])!\[([^\]\r\n]+)\]\(([^()\r\n]+)\)(?=[ \t]*$)/gm,
    (marker: string, label: string, target: string) => {
      const id = number(target.replace(/^figure:/i, ''));
      if (!id || number(label.split(/[:：]/, 1)[0]) !== id) return marker;
      const matches = images.filter(
        (image) => image.role === 'question' && number(image.caption || image.alt) === id,
      );
      if (matches.length !== 1) return marker;
      const [image] = matches;
      if (
        !/^data:image\/(?:png|webp|jpeg|gif|svg\+xml)(?:;charset=[\w-]+)?(?:;base64)?,./i.test(
          image.src,
        )
      )
        return marker;
      // Preserve descriptive text that appears only in the Markdown label.
      if (!image.caption || /[:：]/.test(label))
        images[images.indexOf(image)] = { ...image, caption: label };
      return '';
    },
  );
  // Keep the existing fallback for ambiguous, external or missing figures.
  if (stem.includes('![')) return content;
  return { ...content, [key]: stem.trim(), assets: { ...assets, images } };
}

// Materialize only given references. A diagram that collects answers still needs
// its own per-cell controls and must never be converted to a solved illustration.
export function wordMemoryView(
  content: Record<string, unknown>,
  language: ProblemContentLanguage,
  layout: 'text' | 'paper' = 'text',
): Record<string, unknown> {
  const model = readProblemMemoryDiagram(content);
  if (!model) return embeddedFigures(content);
  const { content: shown } = memoryDiagramQuestionView(content, language);
  // The reader can paint a given diagram above any response. Flattening it
  // into a blank template loses frame scopes and repeats it inside each review.
  if (model.editable || layout === 'paper') return embeddedFigures(shown);
  const key = shown.type === 'fill_blank' ? 'stemTemplate' : 'stem';
  const stem = shown[key];
  if (typeof stem !== 'string' || !stem.trim()) return content;

  const { variables, objects, listCount } = model.diagram;
  const zh = language === 'zh-CN';
  const title = zh ? '内存模型' : 'Memory model';
  const lines: string[] = [];
  let compatible = true;
  function literal(cell: MemoryDiagramCell) {
    // Keep code, dollar signs and pipes literal inside the Word prompt's tabbed rows.
    if (typeof cell !== 'string' || /[`\r\n]|\{\{/.test(cell)) {
      compatible = false;
      return '';
    }
    return '``' + cell + '``';
  }
  if (variables.length) {
    lines.push(zh ? '变量 | 引用' : 'Variable | Reference', '--- | ---');
    for (const { name, reference } of variables)
      lines.push(literal(name) + ' | ' + literal(reference));
    lines.push('');
  }
  lines.push(zh ? '对象 ID (类型) | 值' : 'Object ID (type) | Value', '--- | ---');
  for (const { id, pythonType, value } of objects) {
    const label = literal(id) + ' (' + literal(pythonType) + ')';
    const text = Array.isArray(value)
      ? value.map((cell, i) => '[' + i + '] → ' + literal(cell)).join('    ') || '[]'
      : literal(value);
    lines.push(label + ' | ' + text);
  }
  if (listCount !== undefined)
    lines.push('', (zh ? '不同列表的数量  ' : 'Distinct lists  ') + literal(listCount));
  if (!compatible) return content;

  const result = { ...shown };
  const body = lines.join('\n');
  // Code questions with visible statement sections render those instead of the raw stem.
  if (
    shown.type === 'code' &&
    Array.isArray(shown.statementSections) &&
    codeStatementPresentation(shown as NotebookProblemPublicCode, language).sections.length
  ) {
    result.statementSections = [
      ...shown.statementSections,
      { id: 'word-memory-model', title, kind: 'overview', body, items: [] },
    ];
  } else result[key] = stem + '\n\n**' + title + '**\n' + body;
  delete result.memoryDiagram;
  delete result.memoryDiagramView;
  return embeddedFigures(result);
}
