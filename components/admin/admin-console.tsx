'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  BarChart3,
  Bot,
  Gauge,
  Image as ImageIcon,
  KeyRound,
  Volume2,
  Search,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AdminGlobalLlmConfigCard } from '@/components/admin/admin-global-llm-config-card';
import { AdminLLMSection } from '@/components/admin/admin-llm-section';
import { AdminSiteProvidersSection } from '@/components/admin/admin-site-providers-section';
import { AdminCoursesSection } from '@/components/admin/admin-courses-section';
import { AdminTeachersSection } from '@/components/admin/admin-teachers-section';
import { AdminStudentsSection } from '@/components/admin/admin-students-section';
import { AdminUsageLimitsSection } from '@/components/admin/admin-usage-limits-section';
import { AdminActivationCodesSection } from '@/components/admin/admin-activation-codes-section';

const SECTIONS = [
  { id: 'llm', label: '模型设置', icon: Bot },
  { id: 'usage', label: '用量明细', icon: BarChart3 },
  { id: 'students', label: '学生与助教', icon: Users },
  { id: 'teachers', label: '老师管理', icon: Users },
  { id: 'usage-limits', label: '云端限额', icon: Gauge },
  { id: 'activation-codes', label: 'App 激活码', icon: KeyRound },
  { id: 'courses', label: '课程管理', icon: BookOpen },
  { id: 'image', label: '图像生成', icon: ImageIcon },
  { id: 'tts', label: '语音合成', icon: Volume2 },
  { id: 'web-search', label: '网络搜索', icon: Search },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

export function AdminConsole({
  basePath = '/admin',
  staging = false,
}: {
  basePath?: string;
  staging?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [refreshKey, setRefreshKey] = useState(0);

  const rawSection = searchParams.get('section');
  const section: SectionId = SECTIONS.some((s) => s.id === rawSection)
    ? (rawSection as SectionId)
    : 'llm';

  const setSection = (id: SectionId) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set('section', id);
    router.replace(`${basePath}?${next.toString()}`);
  };

  const title = useMemo(() => {
    const hit = SECTIONS.find((s) => s.id === section);
    return hit?.label ?? '语言模型';
  }, [section]);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1600px] flex-col bg-slate-50/60 px-4 py-6 dark:bg-background md:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {staging ? '管理员控制台 · 测试服' : '管理员控制台'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            {staging ? '测试服管理中心' : '管理中心'}
          </h1>
          {staging ? (
            <p className="mt-2 text-sm text-muted-foreground">
              当前操作作用于测试服的数据和模型配置。
              <Link className="ml-3 underline underline-offset-4" href="/test/app" prefetch={false}>
                返回测试版
              </Link>
            </p>
          ) : null}
        </div>
        <Button
          variant="outline"
          size="sm"
          type="button"
          onClick={() => setRefreshKey((k) => k + 1)}
        >
          <RefreshCw className="mr-1 h-4 w-4" />
          刷新
        </Button>
      </div>

      <div className="flex min-h-0 w-full flex-1 flex-col gap-6 lg:flex-row">
        <div className="flex shrink-0 gap-1 overflow-x-auto rounded-2xl border bg-background p-2 lg:w-48 lg:flex-col lg:self-start lg:sticky lg:top-4">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(s.id)}
                className={cn(
                  'flex shrink-0 items-center gap-3 px-3 py-3 text-sm rounded-xl transition-colors text-left focus-visible:outline-2 lg:w-full',
                  active
                    ? 'bg-primary text-primary-foreground font-medium shadow-sm'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-semibold">{title}</h2>
          </div>

          <div className="min-h-0 min-w-0 flex-1">
            {section === 'llm' ? <AdminGlobalLlmConfigCard key={refreshKey} /> : null}
            {section === 'usage' ? <AdminLLMSection key={refreshKey} /> : null}
            {section === 'teachers' ? <AdminTeachersSection key={refreshKey} /> : null}
            {section === 'usage-limits' ? <AdminUsageLimitsSection key={refreshKey} /> : null}
            {section === 'activation-codes' ? (
              <AdminActivationCodesSection key={refreshKey} />
            ) : null}
            {section === 'students' ? (
              <AdminStudentsSection key={refreshKey} refreshKey={refreshKey} staging={staging} />
            ) : null}
            {section === 'courses' ? <AdminCoursesSection key={refreshKey} /> : null}
            {section === 'image' ? (
              <AdminSiteProvidersSection key={refreshKey} kind="image" />
            ) : null}
            {section === 'tts' ? <AdminSiteProvidersSection key={refreshKey} kind="tts" /> : null}
            {section === 'web-search' ? (
              <AdminSiteProvidersSection key={refreshKey} kind="web-search" />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
