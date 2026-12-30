'use client';

import type { NotebookProblemPublicContent } from '@/lib/problem-bank';
import { CodeStatement } from '../../lib/problem-bank/CodeStatement';
import { ProblemRichText } from './problem-rich-text';

export function CodeProblemStatement({
  content,
  locale,
}: {
  content: Extract<NotebookProblemPublicContent, { type: 'code' }>;
  locale: 'zh-CN' | 'en-US';
}) {
  return <CodeStatement content={content} locale={locale} ProblemRichText={ProblemRichText} />;
}
