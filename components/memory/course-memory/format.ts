export function isActive(record: { status?: string | null }) {
  return record.status !== 'archived';
}

export function formatTime(value?: number): string {
  if (!value) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function compactText(input: string, maxLength: number): string {
  const text = input
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#>*|`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
}
