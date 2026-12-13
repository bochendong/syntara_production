/** The model supplies only the starting list. Every frame is derived locally. */
export type SelectionOrder = 'min' | 'max';

export interface SelectionExample {
  values: number[];
  order: SelectionOrder;
}

export interface SelectionFrame {
  items: { id: number; value: number }[];
  pass: number;
  target: number;
  candidate: number;
  scan: number | null;
  comparisons: number;
  swaps: number;
  phase: 'start' | 'compare' | 'place';
  explanation: string;
  line: number;
}

export function selectionValues(input: string): number[] | null {
  if (input.length > 160 || !/^\s*\[\s*-?\d{1,3}(?:\s*,\s*-?\d{1,3}){1,7}\s*\]\s*$/.test(input))
    return null;
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

export function selectionCode(order: SelectionOrder) {
  const min = order === 'min';
  const index = order + '_index';
  return [
    'def selection_sort(a):',
    '    for i in ' + (min ? 'range(len(a) - 1):' : 'range(len(a) - 1, 0, -1):'),
    '        ' + index + ' = i',
    '        for j in ' + (min ? 'range(i + 1, len(a)):' : 'range(i):'),
    '            if a[j] ' + (min ? '<' : '>') + ' a[' + index + ']:',
    '                ' + index + ' = j',
    '        if ' + index + ' != i:',
    '            a[i], a[' + index + '] = a[' + index + '], a[i]',
  ].join('\n');
}

export function selectionFrames({ values, order }: SelectionExample): SelectionFrame[] {
  const items = values.map((value, id) => ({ value, id }));
  const min = order === 'min';
  const label = min ? '最小值' : '最大值';
  const frames: SelectionFrame[] = [];
  let comparisons = 0;
  let swaps = 0;
  for (let pass = 1; pass < items.length; pass++) {
    const target = min ? pass - 1 : items.length - pass;
    let candidate = target;
    const push = (
      phase: SelectionFrame['phase'],
      scan: number | null,
      line: number,
      explanation: string,
    ) => {
      frames.push({
        items: items.slice(),
        pass,
        target,
        candidate,
        scan,
        comparisons,
        swaps,
        phase,
        explanation,
        line,
      });
    };
    if (pass === 1) {
      push(
        'start',
        null,
        3,
        `先把 ${items[target].value} 当作${label}，再逐个检查${min ? '右边' : '左边'}的数。猜猜第一轮会交换哪两个数？`,
      );
    }
    for (let j = min ? target + 1 : 0; j < (min ? items.length : target); j++) {
      const value = items[j].value;
      const best = items[candidate].value;
      const better = min ? value < best : value > best;
      comparisons++;
      if (better) candidate = j;
      const comparison = value === best ? '=' : value < best ? '<' : '>';
      push(
        'compare',
        j,
        better ? 6 : 5,
        `${value} ${comparison} ${best}，${better ? `把 ${order}_index 更新为 ${j}，先不交换` : `保持 ${order}_index = ${candidate}`}。`,
      );
    }
    const best = items[candidate].value;
    const previous = items[target].value;
    const swap = target !== candidate;
    if (swap) {
      [items[target], items[candidate]] = [items[candidate], items[target]];
      swaps++;
    }
    const note = swap
      ? `这一轮的${label}是 ${best}，把它和 ${previous} 交换。`
      : `${best} 已在下标 ${target}，无需交换。`;
    push(
      'place',
      null,
      swap ? 8 : 7,
      note + (pass === items.length - 1 ? '最后一个数也就位了，排序完成。' : ''),
    );
  }
  return frames;
}

// Upgrade only a verified sequence of whole passes. Keep custom traces and notes intact.
export function selectionFromTrace(title: string, states: string[]): SelectionExample | null {
  if (
    !/(?:选择排序|\bselection[ _-]*sort\b)/i.test(title) ||
    /(?:降序|最大|descending|\bmax\b)/i.test(title) ||
    states.length < 2 ||
    states.length > 9
  )
    return null;
  const arrays = states.map((state) =>
    selectionValues(
      state
        .replace(/\[\s*\|/, '[')
        .replace(/\|\s*\]/, ']')
        .replace(/(\d)\s*\|\s*(?=-?\d)/, '$1,'),
    ),
  );
  const values = arrays[0];
  if (!values || (arrays.length !== values.length && arrays.length !== values.length + 1))
    return null;
  const example: SelectionExample = { values, order: 'min' };
  const passes = selectionFrames(example).filter((frame) => frame.phase !== 'compare');
  return arrays.every((array, i) => {
    const frame = passes[Math.min(i, passes.length - 1)];
    return (
      array?.length === values.length && array.every((value, k) => frame.items[k].value === value)
    );
  })
    ? example
    : null;
}
