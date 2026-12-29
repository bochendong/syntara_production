import {
  assembleCodeFromSlots,
  parseCodeTemplate,
  restoreSlotDraft,
  type CodeSlotTemplate,
} from '../../../../../lib/problem-bank/code-slots';

// Some written exam questions end in a Python template. Keep their text
// submission and rubric, including legacy free-form answers. Only the last
// fenced block is eligible. Earlier examples are part of the locked prompt.
export function writtenCode(stem: string, answer: string) {
  const block = [...stem.matchAll(/^```(?:python|py)[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm)].at(-1);
  if (!block || stem.slice(block.index + block[0].length).trim()) return;
  const prompt = stem.slice(0, block.index).trim();
  if (!prompt || /\{\{[\w-]+\}\}/.test(prompt)) return;
  const slots: CodeSlotTemplate['slots'] = [];
  const template = block[1].trim().replace(/\{\{([\w-]+)\}\}/g, (_marker, name: string) => {
    // Different methods can have the same printed blank name.
    const id = 'blank_' + (slots.length + 1);
    slots.push({ id, kind: name === 'methods' ? 'block' : 'expr' });
    return '{{' + id + '}}';
  });
  if (!slots.length || !parseCodeTemplate(template, slots)) return;
  const spec: CodeSlotTemplate = { template, slots, derived: true, initialValues: {} };
  const code = /^```python\r?\n([\s\S]*)\r?\n```$/.exec(answer)?.[1] ?? answer;
  const assembled = (values: Record<string, string>) =>
    assembleCodeFromSlots(template, slots, values);
  if (answer && assembled(restoreSlotDraft(spec, code)) !== code) return;
  return {
    prompt,
    printedTemplate: block[0].replace(/\{\{[\w-]+\}\}/g, '____'),
    spec,
    code,
    save(next: string) {
      return !next.trim() || next === assembled({}) ? '' : '```python\n' + next + '\n```';
    },
  };
}
