'use client';

import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { UsageContentDialog } from '@/components/admin/usage-content-dialog';
import { Button } from '@/components/ui/button';
import { getCloudUsageWeekWindow, parseCloudUsageWeek } from '@/lib/cloud-usage-week';
import { UsageTrendPanel } from '@/components/usage-trend';
import type { UsageInterval, UsageTrend } from '@/lib/usage-trend';
import { backendJson } from '@/lib/utils/backend-api';
import { formatUsdLabel } from '@/lib/utils/credits';

type LLMUsageResponse = {
  summary: {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  rows: Array<{
    id: string;
    userId: string | null;
    userEmail: string | null;
    userName: string | null;
    route: string;
    modelString: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number | null;
    createdAt: string;
  }>;
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
};

async function loadTrend(interval: UsageInterval, offset: number) {
  const { trend } = await backendJson<{ trend: UsageTrend }>(
    `/api/admin/llm-usage?trend=${interval}&offset=${offset}`,
  );
  return trend;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value);
}

export function AdminLLMSection() {
  const [week, setWeek] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const now = new Date();
  const thisWeek = getCloudUsageWeekWindow(now);
  const lastWeek = getCloudUsageWeekWindow(new Date(thisWeek.start.getTime() - 1));
  const selectedWeek = week ? getCloudUsageWeekWindow(new Date(week)) : null;
  const lastDay = selectedWeek ? new Date(selectedWeek.end.getTime() - 1) : null;
  const choices = [
    { label: '全部时间', value: null },
    { label: '本周', value: thisWeek.start.toISOString().slice(0, 10) },
    { label: '上周', value: lastWeek.start.toISOString().slice(0, 10) },
  ];

  return (
    <div className="space-y-6">
      <UsageTrendPanel title="全站模型趋势" load={loadTrend} />
      <div className="space-y-2">
        <h2 className="text-base font-semibold">明细时间范围</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="用量时间范围">
            {choices.map(({ label, value }) => (
              <Button
                key={label}
                type="button"
                variant={week === value ? 'default' : 'outline'}
                size="sm"
                aria-pressed={week === value}
                onClick={() => setWeek(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const period = parseCloudUsageWeek(date);
              if (period) setWeek(period.start.toISOString().slice(0, 10));
            }}
          >
            <label className="grid gap-1 text-xs text-muted-foreground">
              周内任意日期
              <input
                type="date"
                value={date}
                min="0001-01-01"
                max={now.toISOString().slice(0, 10)}
                onChange={(event) => setDate(event.target.value)}
                required
                className="h-8 rounded-md border bg-background px-2 text-sm text-foreground"
              />
            </label>
            <Button type="submit" variant="outline" size="sm" disabled={!date}>
              查看该周
            </Button>
          </form>
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {selectedWeek && lastDay
            ? `${selectedWeek.start.toISOString().slice(0, 10)} 至 ${lastDay.toISOString().slice(0, 10)}（UTC）`
            : '显示全部时间 · 每周按 UTC 周一至周日统计'}
        </p>
      </div>
      <AdminLLMUsageResults key={week ?? 'all'} week={week} />
    </div>
  );
}

function AdminLLMUsageResults({ week }: { week: string | null }) {
  const [loading, setLoading] = useState(true);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [usage, setUsage] = useState<LLMUsageResponse | null>(null);
  const [usagePage, setUsagePage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(usagePage) });
    if (week) params.set('week', week);

    const loadUsage = async () => {
      setLoading(true);
      setUsageError(null);
      try {
        const usageResp = await backendJson<LLMUsageResponse>(`/api/admin/llm-usage?${params}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setUsage(usageResp);
        if (usagePage > usageResp.pagination.totalPages) {
          setUsagePage(usageResp.pagination.totalPages);
        }
      } catch (usageLoadError) {
        if (controller.signal.aborted) return;
        setUsage(null);
        setUsageError(
          usageLoadError instanceof Error ? usageLoadError.message : String(usageLoadError),
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadUsage();
    return () => controller.abort();
  }, [usagePage, week]);

  const usageRows = usage?.rows ?? [];
  const usageTotalPages = usage?.pagination.totalPages ?? 1;
  const usageTotal = usage?.pagination.total ?? 0;

  if (loading) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        加载用量明细…
      </p>
    );
  }

  if (usageError) {
    return (
      <Alert>
        <AlertTitle>用量数据暂不可用</AlertTitle>
        <AlertDescription>{usageError}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" />
            用量汇总
          </CardTitle>
          <CardDescription>
            按 OpenAI GPT 公开价估算模型成本，供管理员观察全站用量。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-lg border bg-background/70 p-3">
            <div className="text-xs text-muted-foreground">调用次数</div>
            <div className="mt-1 text-xl font-semibold">
              {formatNumber(usage?.summary.totalRequests || 0)}
            </div>
          </div>
          <div className="rounded-lg border bg-background/70 p-3">
            <div className="text-xs text-muted-foreground">输入 Tokens</div>
            <div className="mt-1 text-xl font-semibold">
              {formatNumber(usage?.summary.totalInputTokens || 0)}
            </div>
          </div>
          <div className="rounded-lg border bg-background/70 p-3">
            <div className="text-xs text-muted-foreground">输出 Tokens</div>
            <div className="mt-1 text-xl font-semibold">
              {formatNumber(usage?.summary.totalOutputTokens || 0)}
            </div>
          </div>
          <div className="rounded-lg border bg-background/70 p-3">
            <div className="text-xs text-muted-foreground">总 Tokens</div>
            <div className="mt-1 text-xl font-semibold">
              {formatNumber(usage?.summary.totalTokens || 0)}
            </div>
          </div>
          <div className="rounded-lg border bg-background/70 p-3">
            <div className="text-xs text-muted-foreground">预估模型成本</div>
            <div className="mt-1 text-xl font-semibold">
              {formatUsdLabel(usage?.summary.estimatedCostUsd || 0)}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>调用明细</CardTitle>
          <CardDescription>按调用时间倒序（UTC），每页最多 20 条。</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">时间</th>
                  <th className="px-3 py-2 font-medium">用户</th>
                  <th className="px-3 py-2 font-medium">路由</th>
                  <th className="px-3 py-2 font-medium">模型</th>
                  <th className="px-3 py-2 font-medium">输入</th>
                  <th className="px-3 py-2 font-medium">输出</th>
                  <th className="px-3 py-2 font-medium">总计</th>
                  <th className="px-3 py-2 font-medium">预估成本</th>
                  <th className="px-3 py-2 font-medium">内容</th>
                </tr>
              </thead>
              <tbody>
                {usageRows.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="px-3 py-2 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString('zh-CN', { timeZone: 'UTC' })}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">
                        {row.userName ||
                          row.userEmail ||
                          (row.userId ? '未设置姓名' : '系统任务（未关联用户）')}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {row.userEmail && row.userEmail !== row.userName
                          ? row.userEmail
                          : row.userId || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2">{row.route}</td>
                    <td className="px-3 py-2 font-mono text-xs">{row.modelString}</td>
                    <td className="px-3 py-2">{formatNumber(row.inputTokens)}</td>
                    <td className="px-3 py-2">{formatNumber(row.outputTokens)}</td>
                    <td className="px-3 py-2 font-medium">{formatNumber(row.totalTokens)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {row.estimatedCostUsd != null ? formatUsdLabel(row.estimatedCostUsd) : '—'}
                    </td>
                    <td className="px-3 py-2">
                      <UsageContentDialog id={row.id} model={row.modelString} />
                    </td>
                  </tr>
                ))}
                {usageRows.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-center text-muted-foreground" colSpan={9}>
                      暂无用量数据。
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {usageTotal > 0 ? (
            <div className="mt-3 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                第 {usagePage} / {usageTotalPages} 页 · 共 {formatNumber(usageTotal)} 条 · 每页最多
                20 条
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={usagePage <= 1}
                  onClick={() => setUsagePage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={usagePage >= usageTotalPages}
                  onClick={() => setUsagePage((p) => Math.min(usageTotalPages, p + 1))}
                >
                  下一页
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
