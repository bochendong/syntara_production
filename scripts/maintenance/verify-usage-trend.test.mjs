import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
const { parseTrendQuery, trendWindow } = jiti('../../lib/usage-trend.ts');
const { readUsageTrend } = jiti('../../lib/server/usage-trend.ts');
const now = new Date('2026-12-14T12:30:00Z');

test('trend query accepts only calendar units and bounded history', () => {
  const read = (input) => parseTrendQuery(new URLSearchParams(input));
  assert.deepEqual(read('trend=month'), { interval: 'month', offset: 0 });
  assert.deepEqual(read('trend=year&offset=2'), { interval: 'year', offset: 2 });
  for (const query of [
    'trend=hour',
    'trend=constructor',
    'trend=day&offset=-1',
    'trend=year&offset=100',
    'trend=day&offset=2.5',
  ])
    assert.equal(read(query), null);
});

test('UTC windows fill calendar gaps, start weeks on Monday and compare at the same time', () => {
  for (const [interval, count, first, last, cutoff] of [
    ['day', 14, '2026-12-01', '2026-12-14', '2026-11-30'],
    ['week', 12, '2026-09-28', '2026-12-14', '2026-09-21'],
    ['month', 12, '2026-01-01', '2026-12-01', '2025-12-14'],
    ['year', 5, '2022-01-01', '2026-01-01', '2021-12-14'],
  ]) {
    const live = trendWindow(interval, 0, now);
    const history = trendWindow(interval, 1, now);
    assert.equal(live.points.length, 2 * count);
    assert.equal(live.points[count].date, first);
    assert.equal(live.points.at(-1).date, last);
    assert.equal(live.previousEnd.toISOString(), cutoff + 'T12:30:00.000Z');
    assert.deepEqual(history.end, live.start);
    assert.deepEqual(history.previousEnd, history.start);
    assert.deepEqual(history.points.slice(count), live.points.slice(0, count));
  }
  const sunday = trendWindow('week', 0, new Date('2027-01-03T23:59Z'));
  assert.equal(sunday.points.at(-1).date, '2026-12-28');
  const leap = trendWindow('month', 0, new Date('2024-02-29T09:30Z'));
  assert.equal(leap.previousEnd.toISOString(), '2023-02-28T09:30:00.000Z');
});

test('personal results filter by authenticated user, model and cloud pricing stay distinct', async () => {
  const calls = [];
  const db = {
    async $queryRaw(sql) {
      calls.push(sql);
      if (sql.text.includes('CloudUsageCostLog'))
        return [{ date: '2026-12-14', cost: 0.5, requests: 3 }];
      return ['gpt-5.6-luna', 'unknown'].map((modelId) => ({
        date: '2026-12-14',
        providerId: 'openai',
        modelId,
        modelString: 'openai:' + modelId,
        inputTokens: 10000,
        outputTokens: 1000,
        totalTokens: 11000,
        requestCount: 2,
      }));
    },
  };
  const load = (scope) => readUsageTrend(db, scope, { interval: 'day', offset: 0 }, now);
  const personal = await load({ kind: 'personal', userId: 'only-this-user' });
  assert.equal(calls.length, 1);
  assert.match(calls[0].text, /AND "userId" = \$\d+/);
  assert.ok(calls[0].values.includes('only-this-user'));
  assert.ok(personal.previous.every((p) => p.requestCount === 0));
  assert.equal(personal.current[0].estimatedCostUsd, 0);
  const models = await load({ kind: 'models' });
  assert.equal(calls.length, 2);
  assert.deepEqual(models, personal);
  const point = models.current.at(-1);
  assert.ok(point.estimatedCostUsd > 0);
  assert.equal(point.requestCount, 4);
  assert.equal(point.totalTokens, 22000);
  const cloud = (await load({ kind: 'cloud' })).current.at(-1);
  assert.equal(calls.length, 4);
  assert.equal(cloud.requestCount, 7);
  assert.equal(cloud.estimatedCostUsd, point.estimatedCostUsd * 1.5 + 0.5);
  assert.equal(cloud.totalTokens, point.totalTokens);
});
