import { createMathPlugin } from '@streamdown/math';
import { Streamdown } from 'streamdown';
import { code } from '@streamdown/code';
import { cn } from '@/lib/utils';
import { type ReactNode, useState } from 'react';
import {
  Brain,
  BadgeCheck,
  BookOpen,
  ClipboardCheck,
  Database,
  Lock,
  MessageSquareText,
} from 'lucide-react';
import Link from 'next/link';
import { MemoryListDetailLayout } from '@/components/memory/memory-list-detail-layout';
import type {
  CourseFactView,
  PublicMemoryView,
  CourseTemplateView,
  NotebookIndexView,
  SourceReferenceView,
  PrivateMemoryView,
  RecallPreviewSection,
} from './types';
import { formatTime, compactText } from './format';

export const markdownMath = createMathPlugin({ singleDollarTextMath: true });
export function MarkdownDocument({ markdown }: { markdown: string }) {
  return (
    <div className="rounded-[20px] border border-slate-200/85 bg-white/92 p-4 shadow-sm dark:border-white/10 dark:bg-black/18 md:p-5">
      <div className="mb-4 flex min-w-0 items-center justify-between gap-3 border-b border-slate-200/80 pb-3 dark:border-white/10">
        <span className="rounded-full bg-slate-950 px-2.5 py-1 text-[10px] font-bold uppercase tracking-normal text-white dark:bg-white dark:text-slate-950">
          Markdown
        </span>
        <span className="truncate text-[11px] font-semibold text-slate-400 dark:text-slate-500">
          course-memory.md
        </span>
      </div>
      <Streamdown
        mode="static"
        plugins={{ code, math: markdownMath }}
        className={cn(
          'text-sm leading-7 text-slate-700 dark:text-slate-200',
          '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
          '[&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h1]:text-slate-950 dark:[&_h1]:text-white',
          '[&_h2]:mb-3 [&_h2]:mt-8 [&_h2]:border-b [&_h2]:border-slate-200 [&_h2]:pb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:border-white/10 dark:[&_h2]:text-white',
          '[&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100',
          '[&_p]:my-3 [&_p]:text-slate-600 dark:[&_p]:text-slate-300',
          '[&_blockquote]:my-4 [&_blockquote]:rounded-2xl [&_blockquote]:border-l-4 [&_blockquote]:border-emerald-400 [&_blockquote]:bg-emerald-50/70 [&_blockquote]:px-4 [&_blockquote]:py-3 [&_blockquote]:text-sm [&_blockquote]:text-emerald-900 dark:[&_blockquote]:bg-emerald-500/10 dark:[&_blockquote]:text-emerald-100',
          '[&_ul]:my-3 [&_ul]:grid [&_ul]:gap-1.5 [&_ul]:pl-5 [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-slate-950 dark:[&_strong]:text-white',
          '[&_table]:my-4 [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:rounded-xl [&_table]:border [&_table]:border-slate-200 [&_table]:text-left dark:[&_table]:border-white/10',
          '[&_thead]:bg-slate-50 dark:[&_thead]:bg-white/8 [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-slate-200 [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-slate-700 dark:[&_th]:border-white/10 dark:[&_th]:text-slate-200',
          '[&_td]:border-b [&_td]:border-slate-100 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_td]:text-xs [&_td]:leading-5 dark:[&_td]:border-white/8',
        )}
      >
        {markdown}
      </Streamdown>
    </div>
  );
}

export function Panel({
  actions,
  children,
  icon: Icon,
  subtitle,
  title,
}: {
  actions?: ReactNode;
  children: ReactNode;
  icon: typeof Brain;
  subtitle?: string;
  title: string;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-[22px] border border-slate-200/80 bg-white/90 shadow-[0_18px_58px_rgba(15,23,42,0.07)] dark:border-white/10 dark:bg-white/[0.06]">
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-4 dark:border-white/10">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-100">
            <Icon className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      <div className="p-3 md:p-4">{children}</div>
    </section>
  );
}

export function EmptyState({ children }: { children: string }) {
  return (
    <div className="flex min-h-[9rem] items-center justify-center rounded-2xl border border-dashed border-slate-200/90 bg-white/56 px-5 text-center text-sm text-slate-500 dark:border-white/12 dark:bg-white/[0.035] dark:text-slate-400">
      {children}
    </div>
  );
}

export function CourseFactsPanel({ facts }: { facts: CourseFactView[] }) {
  return (
    <Panel icon={BadgeCheck} subtitle="当前课程召回的稳定基线。" title="结构事实">
      <div className="grid gap-2 sm:grid-cols-2">
        {facts.map((fact) => (
          <article
            key={fact.id}
            className="rounded-2xl border border-cyan-100 bg-cyan-50/60 p-3 dark:border-cyan-300/14 dark:bg-cyan-400/8"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-cyan-700 dark:text-cyan-100">{fact.label}</p>
              <span className="rounded-full bg-white/75 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:bg-white/10 dark:text-cyan-100">
                {fact.scope}
              </span>
            </div>
            <p className="mt-2 line-clamp-2 text-sm font-semibold text-slate-950 dark:text-white">
              {fact.value}
            </p>
          </article>
        ))}
      </div>
    </Panel>
  );
}

export function MetricStrip({
  metrics,
}: {
  metrics: Array<{ label: string; value: string | number; hint: string }>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {metrics.map((metric) => (
        <div
          key={metric.label}
          className="rounded-2xl border border-slate-200/85 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.045]"
        >
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{metric.label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
            {metric.value}
          </p>
          <p className="mt-1 truncate text-[10px] font-medium text-slate-400 dark:text-slate-500">
            {metric.hint}
          </p>
        </div>
      ))}
    </div>
  );
}

export function PublicMemoryList({
  memories,
  titlePrefix,
}: {
  memories: PublicMemoryView[];
  titlePrefix?: string;
}) {
  if (memories.length === 0) {
    return <EmptyState>暂无公共记忆。</EmptyState>;
  }

  return (
    <div className="grid gap-2.5">
      {memories.slice(0, 12).map((memory) => (
        <article
          key={memory.id}
          className="rounded-2xl border border-slate-200/85 bg-white/82 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.045]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-300/14 dark:text-emerald-100">
              {memory.sourceLabel}
            </span>
            {memory.notebookName ? (
              <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                {memory.notebookName}
              </span>
            ) : null}
            {formatTime(memory.updatedAt) ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                {formatTime(memory.updatedAt)}
              </span>
            ) : null}
          </div>
          <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-slate-950 dark:text-white">
            {titlePrefix ? `${titlePrefix}${memory.title}` : memory.title}
          </h3>
          <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
            {compactText(memory.text, 260)}
          </p>
        </article>
      ))}
    </div>
  );
}

export function NotebookMemoryAgentDirectory({ memories }: { memories: PublicMemoryView[] }) {
  if (memories.length === 0) {
    return null;
  }

  return (
    <section className="border-t border-slate-200/80 pt-4 dark:border-white/10">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-blue-200/80 bg-blue-50 text-blue-600 shadow-sm dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-200">
          <BookOpen className="size-4" strokeWidth={1.7} />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-950 dark:text-white">笔记本记忆入口</h2>
          <p className="mt-0.5 line-clamp-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            每张卡片代表一个 notebook agent 贡献的课程公共记忆。
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {memories.slice(0, 12).map((memory) => {
          const title = memory.notebookName || memory.title || 'Notebook';
          const initial = title.trim().slice(0, 1).toUpperCase() || 'N';
          return (
            <article
              key={memory.id}
              className="rounded-2xl border border-slate-200/85 bg-white/82 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.045]"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-sm font-bold text-slate-600 dark:bg-white/10 dark:text-slate-200">
                  {initial}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="max-w-full truncate rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-300/14 dark:text-emerald-100">
                      {memory.notebookName || '笔记本'}
                    </span>
                    {formatTime(memory.updatedAt) ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                        {formatTime(memory.updatedAt)}
                      </span>
                    ) : null}
                  </div>
                  <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-slate-950 dark:text-white">
                    {memory.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {compactText(memory.text, 180)}
                  </p>
                </div>
              </div>
              {memory.notebookId ? (
                <Link
                  href={`/classroom/${encodeURIComponent(memory.notebookId)}/memory`}
                  className="mt-3 inline-flex h-8 items-center justify-center rounded-xl border border-slate-200/85 bg-slate-50 px-3 text-xs font-bold text-slate-600 transition-colors hover:border-blue-200 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200"
                >
                  进入记忆页
                </Link>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function TemplateMarkdownBlock({ markdown, title }: { markdown: string; title: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/88 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.045]">
      <p className="text-[11px] font-bold uppercase tracking-normal text-blue-700 dark:text-blue-100">
        {title}
      </p>
      <Streamdown
        mode="static"
        plugins={{ code, math: markdownMath }}
        className={cn(
          'mt-2 text-sm leading-6 text-slate-700 dark:text-slate-200',
          '[&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
          '[&_p]:my-2 [&_ol]:my-2 [&_ol]:grid [&_ol]:gap-1.5 [&_ol]:pl-5',
          '[&_ul]:my-2 [&_ul]:grid [&_ul]:gap-1.5 [&_ul]:pl-5 [&_li]:pl-1',
          '[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-slate-200 [&_pre]:bg-white [&_pre]:p-3 [&_pre]:text-xs dark:[&_pre]:border-white/10 dark:[&_pre]:bg-black/22',
          '[&_code]:font-mono [&_code]:text-[0.92em]',
          '[&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:bg-slate-100 [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 dark:[&_:not(pre)>code]:bg-white/10',
        )}
      >
        {markdown}
      </Streamdown>
    </div>
  );
}

export function TemplateRegistryPanel({ templates }: { templates: CourseTemplateView[] }) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | undefined>();

  return (
    <MemoryListDetailLayout<CourseTemplateView>
      detailClassName="min-h-0 overflow-y-auto pr-1 lg:h-full"
      emptyMessage="暂无可识别的课程模板。"
      eyebrow="模板记忆"
      items={templates}
      layoutClassName="lg:h-[calc(100dvh-7rem)] lg:max-h-[calc(100dvh-7rem)] xl:!grid-cols-[minmax(18rem,0.56fr)_minmax(0,1.44fr)]"
      listClassName="lg:h-full lg:!max-h-none"
      maxItems={18}
      onSelectItem={(templateId) => setSelectedTemplateId(templateId)}
      selectedItemId={selectedTemplateId}
      title="解题模板库"
      renderItemMeta={(template) => (
        <>
          <span className="max-w-full truncate rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-300/14 dark:text-emerald-100">
            {template.category}
          </span>
          <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
            {template.sourceTitle}
          </span>
          {formatTime(template.updatedAt) ? (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
              {formatTime(template.updatedAt)}
            </span>
          ) : null}
        </>
      )}
      renderDetail={(selectedTemplate) =>
        selectedTemplate ? (
          <Panel
            icon={ClipboardCheck}
            subtitle={[selectedTemplate.sourceLabel, selectedTemplate.notebookName]
              .filter(Boolean)
              .join(' · ')}
            title={selectedTemplate.title}
          >
            <div className="grid gap-3">
              <div className="rounded-2xl border border-slate-200/80 bg-white/82 p-3 dark:border-white/10 dark:bg-white/[0.045]">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-300/14 dark:text-emerald-100">
                    {selectedTemplate.category}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                    {selectedTemplate.sourceTitle}
                  </span>
                  {formatTime(selectedTemplate.updatedAt) ? (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                      {formatTime(selectedTemplate.updatedAt)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
                  {selectedTemplate.summary}
                </div>
              </div>
              <TemplateMarkdownBlock markdown={selectedTemplate.templateText} title="模板" />
              <TemplateMarkdownBlock markdown={selectedTemplate.exampleText} title="例子" />
            </div>
          </Panel>
        ) : null
      }
    />
  );
}

export function NotebookIndexPanel({ items }: { items: NotebookIndexView[] }) {
  return (
    <Panel icon={BookOpen} subtitle="每本笔记本贡献的课程记忆入口。" title="笔记本记忆索引">
      {items.length > 0 ? (
        <div className="grid gap-2.5">
          {items.slice(0, 10).map((item) => (
            <article
              key={item.notebook.id}
              className="rounded-2xl border border-slate-200/85 bg-white/82 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.045]"
            >
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="line-clamp-2 text-sm font-semibold leading-5 text-slate-950 dark:text-white">
                    {item.notebook.name}
                  </h3>
                  <p className="mt-1 line-clamp-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.latestTitle || item.notebook.description || '暂无近期记忆摘要'}
                  </p>
                </div>
                <Link
                  href={`/classroom/${encodeURIComponent(item.notebook.id)}/memory`}
                  className="shrink-0 rounded-xl border border-slate-200/85 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600 transition-colors hover:border-blue-200 hover:text-blue-700 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200"
                >
                  进入
                </Link>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-[10px] font-bold text-slate-500 dark:text-slate-300">
                {[
                  ['共有', item.publicCount],
                  ['私有', item.privateCount],
                  ['弱点', item.weakCount],
                  ['来源', item.sourceCount],
                ].map(([label, value]) => (
                  <span key={label} className="rounded-xl bg-slate-100 px-2 py-1 dark:bg-white/10">
                    {label} {value}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState>这门课还没有可索引的笔记本。</EmptyState>
      )}
    </Panel>
  );
}

export function KnowledgeSourcesPanel({ sources }: { sources: SourceReferenceView[] }) {
  return (
    <Panel icon={Database} subtitle="课程召回可用的来源入口。" title="知识来源">
      {sources.length > 0 ? (
        <div className="grid gap-2.5">
          {sources.slice(0, 10).map((source) => (
            <article
              key={source.id}
              className="rounded-2xl border border-slate-200/85 bg-white/82 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.045]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="line-clamp-2 text-sm font-semibold leading-5 text-slate-950 dark:text-white">
                    {source.title}
                  </h3>
                  <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {source.subtitle}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                  {source.count}
                </span>
              </div>
              {source.why ? (
                <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {source.why}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <EmptyState>暂无来源索引。</EmptyState>
      )}
    </Panel>
  );
}

export function PrivateMemoryPanel({ memories }: { memories: PrivateMemoryView[] }) {
  const weakCount = memories.filter((memory) => memory.kindLabel === '弱点').length;
  return (
    <Panel
      icon={Lock}
      subtitle={`${weakCount} 个待复习弱点，${Math.max(0, memories.length - weakCount)} 条私有记忆。`}
      title="我的学习状态"
    >
      {memories.length > 0 ? (
        <div className="grid gap-2.5">
          {memories.slice(0, 16).map((memory) => (
            <article
              key={memory.id}
              className="rounded-2xl border border-slate-200/85 bg-white/82 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.045]"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-bold',
                    memory.kindLabel === '弱点'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-300/14 dark:text-amber-100'
                      : 'bg-violet-100 text-violet-700 dark:bg-violet-300/14 dark:text-violet-100',
                  )}
                >
                  {memory.kindLabel}
                </span>
                <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                  {memory.sourceLabel}
                </span>
                {memory.notebookName ? (
                  <span className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                    {memory.notebookName}
                  </span>
                ) : null}
              </div>
              <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-slate-950 dark:text-white">
                {memory.title}
              </h3>
              <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
                {memory.text}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState>暂无课程私有记忆。聊天、错题或复习产生的卡点会汇总到这里。</EmptyState>
      )}
    </Panel>
  );
}

export function RecallPreviewPanel({ sections }: { sections: RecallPreviewSection[] }) {
  return (
    <Panel
      icon={MessageSquareText}
      subtitle="按聊天召回优先级展示当前可用上下文。"
      title="召回预览"
    >
      <div className="grid gap-3">
        {sections.map((section) => (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-200/85 bg-white/82 p-3 dark:border-white/10 dark:bg-white/[0.045]"
          >
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                  {section.title}
                </h3>
                <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {section.subtitle}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                {section.items.length}
              </span>
            </div>
            {section.items.length > 0 ? (
              <div className="mt-3 grid gap-1.5">
                {section.items.slice(0, 3).map((item) => (
                  <div key={item.id} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/5">
                    <p className="line-clamp-1 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-slate-500 dark:text-slate-400">
                      {item.text}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </Panel>
  );
}
