export const usageIntervals = {
  day: { label: '日', count: 14 },
  week: { label: '周', count: 12 },
  month: { label: '月', count: 12 },
  year: { label: '年', count: 5 },
} as const;

export type UsageInterval = keyof typeof usageIntervals;
export type UsagePoint = {
  date: string;
  estimatedCostUsd: number;
  requestCount: number;
  totalTokens: number;
};
export type UsageTrend = {
  current: UsagePoint[];
  previous: UsagePoint[];
  through: string;
  previousThrough: string;
};

export function parseTrendQuery(params: URLSearchParams) {
  const interval = params.get('trend');
  const page = params.get('offset') ?? '0';
  if (!interval || !Object.hasOwn(usageIntervals, interval) || !/^\d{1,2}$/.test(page)) return null;
  return { interval: interval as UsageInterval, offset: Number(page) };
}

// Calendar boundaries in UTC, including Monday as the first day of a week.
export function trendWindow(interval: UsageInterval, offset: number, now: Date) {
  const { count } = usageIntervals[interval];
  const anchor = new Date(now);
  anchor.setUTCHours(0, 0, 0, 0);
  if (interval === 'week') anchor.setUTCDate(anchor.getUTCDate() - ((anchor.getUTCDay() + 6) % 7));
  if (interval === 'month' || interval === 'year') anchor.setUTCDate(1);
  if (interval === 'year') anchor.setUTCMonth(0);

  function boundary(index: number) {
    const date = new Date(anchor);
    if (interval === 'year') date.setUTCFullYear(date.getUTCFullYear() + index);
    else if (interval === 'month') date.setUTCMonth(date.getUTCMonth() + index);
    else date.setUTCDate(date.getUTCDate() + index * (interval === 'week' ? 7 : 1));
    return date;
  }

  const endIndex = 1 - offset * count;
  const start = boundary(endIndex - count);
  const end = offset ? boundary(endIndex) : now;
  const previousStart = boundary(endIndex - 2 * count);
  // A live period is compared only up to the same time in the previous window.
  let previousEnd = new Date(start);
  if (!offset) {
    if (interval === 'year' || interval === 'month') {
      previousEnd = new Date(now);
      previousEnd.setUTCFullYear(now.getUTCFullYear() - (interval === 'year' ? count : count / 12));
      if (previousEnd.getUTCMonth() !== now.getUTCMonth()) previousEnd.setUTCDate(0);
    } else {
      previousEnd = new Date(now.getTime() - (start.getTime() - previousStart.getTime()));
    }
  }
  const points = Array.from({ length: count * 2 }, (_, i) => ({
    date: boundary(endIndex - 2 * count + i)
      .toISOString()
      .slice(0, 10),
    estimatedCostUsd: 0,
    requestCount: 0,
    totalTokens: 0,
  }));
  return { previousStart, previousEnd, start, end, points };
}
