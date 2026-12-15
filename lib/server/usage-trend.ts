import { Prisma } from '@/lib/server/generated-prisma';
import type { DbClient } from '@/lib/server/repositories/types';
import { trendWindow, type UsageInterval, type UsageTrend } from '@/lib/usage-trend';
import {
  estimateTrackedModelUsageBaseCostUsd,
  estimateTrackedModelUsageRetailCostUsd,
} from '@/lib/utils/openai-pricing';

type Scope = { kind: 'cloud' } | { kind: 'models' } | { kind: 'personal'; userId: string };

type ModelBucket = {
  date: string;
  providerId: string;
  modelId: string;
  modelString: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  requestCount: number;
};

export async function readUsageTrend(
  db: DbClient,
  scope: Scope,
  { interval, offset }: { interval: UsageInterval; offset: number },
  now = new Date(),
): Promise<UsageTrend> {
  const { start, end, previousStart, previousEnd, points } = trendWindow(interval, offset, now);
  const buckets = new Map(points.map((point) => [point.date, point]));
  // The log columns store UTC without a time zone. Keep the range predicates indexable.
  const utc = (date: Date) => Prisma.sql`(${date}::timestamptz AT TIME ZONE 'UTC')`;
  const range = Prisma.sql`(
    ("createdAt" >= ${utc(previousStart)} AND "createdAt" < ${utc(previousEnd)})
    OR ("createdAt" >= ${utc(start)} AND "createdAt" < ${utc(end)})
  )`;
  const owner =
    scope.kind === 'personal' ? Prisma.sql`AND "userId" = ${scope.userId}` : Prisma.empty;
  const date = Prisma.sql`to_char(date_trunc(${interval}::text, "createdAt"), 'YYYY-MM-DD')`;
  const rows = await db.$queryRaw<ModelBucket[]>(Prisma.sql`
    SELECT ${date} AS date, "providerId", "modelId", "modelString",
      SUM("inputTokens")::float8 AS "inputTokens", SUM("outputTokens")::float8 AS "outputTokens",
      SUM("totalTokens")::float8 AS "totalTokens", COUNT(*)::float8 AS "requestCount"
    FROM "LLMUsageLog" WHERE ${range} ${owner}
    GROUP BY 1, 2, 3, 4
  `);
  const estimate =
    scope.kind === 'cloud'
      ? estimateTrackedModelUsageRetailCostUsd
      : estimateTrackedModelUsageBaseCostUsd;
  for (const row of rows) {
    const point = buckets.get(row.date)!;
    point.requestCount += row.requestCount;
    point.totalTokens += row.totalTokens;
    point.estimatedCostUsd += estimate(row) ?? 0;
  }

  // Only the App quota includes non-model services such as web search.
  if (scope.kind === 'cloud') {
    const extras = await db.$queryRaw<
      Array<{ date: string; cost: number; requests: number }>
    >(Prisma.sql`
      SELECT ${date} AS date, SUM("estimatedCostUsd")::float8 AS cost, SUM("requestCount")::float8 AS requests
      FROM "CloudUsageCostLog" WHERE ${range} GROUP BY 1
    `);
    for (const row of extras) {
      const point = buckets.get(row.date)!;
      point.requestCount += row.requests;
      point.estimatedCostUsd += row.cost;
    }
  }

  return {
    current: points.slice(points.length / 2),
    previous: points.slice(0, points.length / 2),
    through: new Date(end.getTime() - (offset ? 1 : 0)).toISOString(),
    previousThrough: new Date(previousEnd.getTime() - (offset ? 1 : 0)).toISOString(),
  };
}
