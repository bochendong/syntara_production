// Word omits soft page boundaries from HTML and RTF. Only infer boundaries
// for sheets padded with many empty lines, never for ordinary flowing text.
export type LineBox = {
  height: number;
  empty: boolean;
  heading: boolean;
  manual: boolean;
  reserve: number;
};

export function sheetStarts(lines: LineBox[], height: number) {
  const starts: number[] = [];
  const stops = lines.flatMap((v, i) => (v.manual && i ? [i] : []));
  const boundaries = [0, ...stops, lines.length];
  for (let section = 1; section < boundaries.length; section++) {
    const start = boundaries[section - 1],
      end = boundaries[section];
    const group = lines.slice(start, end);
    if (
      group.length < 32 ||
      group.filter((l) => l.empty).length < group.length / 3 ||
      group.filter((l, i) => l.empty && group[i - 1]?.empty && group[i - 2]?.empty).length < 4
    )
      continue;
    // Minimize the cumulative deviation from the printable height. Prefer
    // headings and the end of a run of blank lines over breaking within it.
    const score = new Map<number, number>([[start, 0]]);
    const prev = new Map<number, number>();
    for (let j = start + 1; j <= end; j++) {
      if (j !== end && lines[j].empty) continue;
      const penalty =
        j === end
          ? 0
          : (lines[j - 1].empty ? (lines[j - 2]?.empty ? 0 : 0.65) : 1.5) +
            (lines[j].heading ? 0 : 0.35);
      let used = 0;
      for (let i = j - 1; i >= start && j - i <= 512; i--) {
        used += lines[i].height;
        if (used > height * 1.2) break;
        const before = score.get(i);
        if (before == null) continue;
        const diff = (used / height - 0.97) / 0.14;
        const cost = before + penalty + (j === end && diff < 0 ? 0 : diff * diff);
        if (cost < (score.get(j) ?? Infinity)) {
          prev.set(j, i);
          score.set(j, cost);
        }
      }
    }
    if ((score.get(end) ?? Infinity) > group.length / 8) continue;
    for (let i = prev.get(end); i !== undefined && i > start; i = prev.get(i)) starts.push(i);
  }
  return starts.sort((a, b) => a - b);
}
