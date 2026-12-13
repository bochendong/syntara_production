import type { LocalMessage } from '../domain/models';
import type { NativeChatPayload } from './types';

function clip(text: string, limit: number) {
  if (text.length <= limit) return text;
  const head = Math.floor((limit - 3) * 0.65);
  return (
    text.slice(0, head).replace(/[\uD800-\uDBFF]$/, '') +
    '\n…\n' +
    text.slice(head + 3 - limit).replace(/^[\uDC00-\uDFFF]/, '')
  );
}

function terms(text: string) {
  return new Set(
    text.toLowerCase().match(/[a-z0-9_]{2,}|[\p{Script=Han}](?=[\p{Script=Han}])/gu) ?? [],
  );
}

// Extract only from this conversation. Never replay old tools, attachment bytes or evidence IDs.
export function compactHistory(past: LocalMessage[], current: LocalMessage) {
  const rows = past.filter(
    (m) =>
      m.conversationId === current.conversationId &&
      m.id !== current.id &&
      (m.role === 'user' || m.role === 'assistant'),
  );
  const messages: NativeChatPayload['messages'] = [
    { role: 'user', text: clip(current.text, 6000) },
  ];
  let left = 12000 - messages[0].text.length;
  let end = rows.length;
  while (end && messages.length < 12 && left >= 240) {
    const { role, text } = rows[--end];
    if (role !== 'assistant' && role !== 'user') continue;
    const excerpt = clip(text, Math.min(left, 6000));
    messages.unshift({ role, text: excerpt });
    left -= excerpt.length;
  }
  if (!end) return { messages };
  const focus = terms(current.text);
  const seen = new Set(messages.map((m) => m.text.trim()));
  const candidates = [];
  for (let i = end - 1; i >= 0; i--) {
    const { role, text } = rows[i];
    const excerpt = clip(
      text
        .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, ' ')
        .replace(/[A-Za-z0-9+/=]{160,}/g, ' ')
        .replace(/\[\^[a-z]*\d+\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim(),
      220,
    );
    if (!excerpt || seen.has(excerpt)) continue;
    seen.add(excerpt);
    const overlap = [...terms(excerpt)].filter((term) => focus.has(term)).length;
    const preference =
      /目标|考试|复习|我想|我希望|不要|只用|请用|不会|不懂|不理解|不太懂|prefer|exam|goal|avoid/i.test(
        excerpt,
      );
    const score = Math.min(5, overlap) + (role === 'user' ? (preference ? 5 : 2) : 0);
    if (score)
      candidates.push({
        i,
        score,
        line: (role === 'user' ? '学生' : 'Agent') + '「' + excerpt + '」',
      });
  }
  const earlier = candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 7)
    .sort((a, b) => a.i - b.i)
    .map((item) => item.line)
    .join('\n');
  return { messages, earlier: earlier || undefined };
}
