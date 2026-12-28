import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Exercise the same rich-text renderer the learner sees. No browser network,
// script execution or HTML from a student or model is included in the report.
export async function createRenderCheck() {
  const load = createJiti(import.meta.url, {
    jsx: { runtime: 'automatic' },
    alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
  });
  const hooks = registerHooks({
    load(url, context, next) {
      return /\.(css|webp|svg|png)$/.test(url)
        ? { format: 'module', source: 'export default ""', shortCircuit: true }
        : next(url, context);
    },
  });
  let ChatRichText;
  try {
    ({ ChatRichText } = await load.import(
      '../../apps/native/src/components/chat-rich/ChatRichText.tsx',
    ));
  } finally {
    hooks.deregister();
  }
  return function check(result, citations) {
    const { notes = [], memories = [], results = [] } = result.evidence ?? {};
    const workspace = results.flatMap((r, i) =>
      r.unavailable
        ? []
        : [
            {
              title: r.title,
              metadata: { workspaceFolder: r.folder, workspaceNumber: i + 1 },
            },
          ],
    );
    let html;
    try {
      html = renderToStaticMarkup(
        createElement(ChatRichText, {
          text: result.answer,
          workspace,
          sources: notes,
          memories,
        }),
      );
    } catch {
      return ['render-failure'];
    }
    const issues = [];
    if (!html || /<(?:script|iframe)\b|class="katex-error|@@SYN(?:WORK|MEM|CITE)\d+@@/i.test(html))
      issues.push('invalid-render');
    const buttons = new Set();
    for (const [, kind, id] of html.matchAll(
      /<button\b[^>]*\bdata-(cite|memory|workspace-index)="([0-9]+)"/g,
    )) {
      if (kind === 'workspace-index') {
        const row = workspace[Number(id)];
        if (row) buttons.add('w' + row.metadata.workspaceNumber);
      } else buttons.add((kind === 'memory' ? 'm' : '') + id);
    }
    if (citations.some((key) => !buttons.has(key))) issues.push('missing-citation-button');
    return issues;
  };
}
