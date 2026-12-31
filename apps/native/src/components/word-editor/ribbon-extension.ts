import { createContext, type ReactNode, type RefObject } from 'react';
import type { createExamZoom, ExamView } from './exam-zoom';

// Multiple Word sections share a single fixed ribbon above the scrolling paper.
export const ExamSection = createContext<{
  active: boolean;
  zoom: ReturnType<typeof createExamZoom>;
  view: ExamView;
  host: HTMLDivElement | null;
  statusHost: HTMLDivElement | null;
  finish: RefObject<(() => Promise<boolean>) | null>;
} | null>(null);

// The host supplies commands. Word owns tab selection, folding, and the
// contextual formula/table tools so that only one strip can be active.
export type ExtraRibbonTab = '试题' | '答题卡' | '课堂';
export const RibbonExtension = createContext<{
  headerHost: HTMLDivElement | null;
  tabs: ExtraRibbonTab[];
  tools: (tab: ExtraRibbonTab, home: () => void, pageTools?: ReactNode) => ReactNode;
  file: ReactNode;
  layout: ReactNode;
  responseHome: ReactNode;
  inlineBlanks?: boolean;
  fold: (expanded: boolean, toggle: () => void) => ReactNode;
} | null>(null);
