// Course codes, campus codes and extensions are not lecture numbers.
const natural = new Intl.Collator('zh-CN', { numeric: true });
const sections = ['公开课', '正课', '通用', '补充', '附录'] as const;

function lecture(name: string) {
  const title = name
    .normalize('NFKC')
    .trim()
    .replace(/\.(docx?|pdf|pptx?|md|txt)$/i, '')
    .replace(/^\[(EN|中文)\]\s*/i, '')
    .replace(/[\s_·–—-]+/g, ' ')
    .replace(/^(?:(?:UTSG|UTSC|UTM|UBC) )?[A-Z]{2,5}\d{3}[A-Z]{0,2} /i, '')
    .replace(/^(?:UTSG|UTSC|UTM|UBC) /i, '');
  const section = sections.find((label) => title.startsWith(label));
  const heading = title.slice(section?.length ?? 0).trimStart();
  const number =
    /^(?:(?:lecture|lec|week|lesson|chapter|第)\s*)?(\d{1,3})([a-z]?)(?![a-z0-9])/i.exec(heading);
  return {
    section: section ?? '正课',
    number: number ? Number(number[1]) : undefined,
    part: number?.[2].toLowerCase() ?? '',
  };
}

type Handout = { name: string; id: string };

/** Sort after resolving permissions and display names, before taking a page. */
export function compareHandouts(a: Handout, b: Handout) {
  const left = lecture(a.name);
  const right = lecture(b.name);
  return (
    sections.indexOf(left.section) - sections.indexOf(right.section) ||
    (left.number ?? Number.MAX_SAFE_INTEGER) - (right.number ?? Number.MAX_SAFE_INTEGER) ||
    natural.compare(left.part, right.part) ||
    natural.compare(a.name, b.name) ||
    a.id.localeCompare(b.id)
  );
}

// A public introduction or an unpublished lecture must not renumber later classes.
export function handoutBadge(name: string, index: number) {
  const { section, number, part } = lecture(name);
  if (section !== '正课') return section;
  return String(number ?? index + 1).padStart(2, '0') + part;
}
