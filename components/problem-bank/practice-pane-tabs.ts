import {
  BookOpen,
  CheckSquare,
  ChevronUp,
  Code2,
  Maximize2,
  Sparkles,
  SlidersHorizontal,
  Terminal,
  Type,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AnswerPanelTab,
  ProblemInfoTab,
} from '@/components/problem-bank/course-problem-bank-helpers';

export type PracticePaneId = 'left' | 'right';

export type CodePracticeTab = 'testcase' | 'secret' | 'code' | 'output';

type PracticeAiHelpTab = 'ai-help';

export type PracticePanelTab =
  | ProblemInfoTab
  | AnswerPanelTab
  | CodePracticeTab
  | PracticeAiHelpTab;

export type PracticePaneTabs = Record<PracticePaneId, PracticePanelTab[]>;

export type PracticePaneActive = Record<PracticePaneId, PracticePanelTab>;

const FORMULA_PRACTICE_TAB = 'formula' satisfies PracticePanelTab;

export const AI_HELP_PRACTICE_TAB = 'ai-help' satisfies PracticeAiHelpTab;

const PROBLEM_INFO_TABS = [
  'description',
  FORMULA_PRACTICE_TAB,
  'symbols',
  'edit',
] as const satisfies readonly ProblemInfoTab[];

const ANSWER_PANE_TABS = [
  'answer',
  'preview',
  'solution',
  'history',
] as const satisfies readonly AnswerPanelTab[];

const CODE_PRACTICE_TABS: CodePracticeTab[] = ['testcase', 'secret', 'code', 'output'];

export const PRACTICE_TAB_DRAG_TYPE = 'application/x-syntara-practice-tab';

export const DEFAULT_PRACTICE_PANE_TABS: PracticePaneTabs = {
  left: ['description', FORMULA_PRACTICE_TAB, 'symbols', 'edit'],
  right: ['answer', 'preview', 'history'],
};

type PracticeAiHelpState = {
  problemId: string;
  title: string;
  answer: string;
  status: 'loading' | 'ready' | 'error';
  error?: string;
};

export type PracticeAiHelpController = {
  state: PracticeAiHelpState | null;
  hasHelp: boolean;
  active: boolean;
  onActiveChange: (active: boolean) => void;
};

export const practiceAiHelpMarkdownClassName = cn(
  'max-w-none text-sm leading-7 text-slate-800 dark:text-slate-100',
  '[&_p]:my-3 [&_ul]:my-3 [&_ol]:my-3 [&_li]:my-1',
  '[&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-xl [&_h1]:font-semibold',
  '[&_h2]:mb-3 [&_h2]:mt-5 [&_h2]:text-lg [&_h2]:font-semibold',
  '[&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-base [&_h3]:font-semibold',
  '[&_code]:rounded [&_code]:bg-white [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono dark:[&_code]:bg-slate-900',
  '[&_pre]:my-4 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-slate-200 [&_pre]:bg-white [&_pre]:p-3 dark:[&_pre]:border-slate-800 dark:[&_pre]:bg-slate-950',
);

export function isProblemInfoPracticeTab(tab: PracticePanelTab): tab is ProblemInfoTab {
  return (PROBLEM_INFO_TABS as readonly string[]).includes(tab);
}

export function isAnswerPracticeTab(tab: PracticePanelTab): tab is AnswerPanelTab {
  return (ANSWER_PANE_TABS as readonly string[]).includes(tab);
}

export function isCodePracticeTab(tab: PracticePanelTab): tab is CodePracticeTab {
  return (CODE_PRACTICE_TABS as readonly string[]).includes(tab);
}

export function normalizePracticePaneTabs(
  tabs: PracticePaneTabs,
  supportsFormulaTab: boolean,
  canEditProblems: boolean,
  supportsPreviewTab: boolean,
  codeTabs: CodePracticeTab[],
  hideEditTab = false,
  hideSolutionTab = false,
  supportsAiHelpTab = false,
  supportsSymbolsTab = true,
): PracticePaneTabs {
  const nextTabs: PracticePaneTabs = {
    left: [...tabs.left],
    right: [...tabs.right],
  };

  const removeTab = (tab: PracticePanelTab) => {
    nextTabs.left = nextTabs.left.filter((item) => item !== tab);
    nextTabs.right = nextTabs.right.filter((item) => item !== tab);
  };

  const hasTab = (tab: PracticePanelTab) =>
    nextTabs.left.includes(tab) || nextTabs.right.includes(tab);

  const ensureLeftTabAfter = (tab: PracticePanelTab, anchor: PracticePanelTab) => {
    if (hasTab(tab)) return;
    const anchorIndex = nextTabs.left.indexOf(anchor);
    nextTabs.left =
      anchorIndex >= 0
        ? [...nextTabs.left.slice(0, anchorIndex + 1), tab, ...nextTabs.left.slice(anchorIndex + 1)]
        : [...nextTabs.left, tab];
  };

  const ensureRightTabAfter = (tab: PracticePanelTab, anchor: PracticePanelTab) => {
    if (hasTab(tab)) return;
    const anchorIndex = nextTabs.right.indexOf(anchor);
    nextTabs.right =
      anchorIndex >= 0
        ? [
            ...nextTabs.right.slice(0, anchorIndex + 1),
            tab,
            ...nextTabs.right.slice(anchorIndex + 1),
          ]
        : [...nextTabs.right, tab];
  };

  if (supportsFormulaTab) {
    ensureLeftTabAfter(FORMULA_PRACTICE_TAB, 'description');
    if (supportsSymbolsTab) ensureLeftTabAfter('symbols', FORMULA_PRACTICE_TAB);
    else removeTab('symbols');
  } else {
    removeTab(FORMULA_PRACTICE_TAB);
    removeTab('symbols');
  }

  if (canEditProblems && !hideEditTab) {
    ensureLeftTabAfter('edit', hasTab(FORMULA_PRACTICE_TAB) ? FORMULA_PRACTICE_TAB : 'description');
  } else {
    removeTab('edit');
  }

  if (hideSolutionTab) {
    removeTab('solution');
  }

  if (supportsPreviewTab) {
    ensureRightTabAfter('preview', 'answer');
  } else {
    removeTab('preview');
  }

  if (codeTabs.length > 0) {
    removeTab('answer');
    CODE_PRACTICE_TABS.forEach((tab) => {
      if (!codeTabs.includes(tab)) removeTab(tab);
    });
    const missingCodeTestTabs = codeTabs.filter(
      (tab) => tab !== 'code' && tab !== 'output' && !hasTab(tab),
    );
    missingCodeTestTabs.forEach((tab) => {
      ensureLeftTabAfter(tab, tab === 'secret' ? 'testcase' : 'description');
    });
    const missingCodeActionTabs = codeTabs.filter(
      (tab) => (tab === 'code' || tab === 'output') && !hasTab(tab),
    );
    if (missingCodeActionTabs.length > 0) {
      nextTabs.right = [...missingCodeActionTabs, ...nextTabs.right];
    }
  } else {
    CODE_PRACTICE_TABS.forEach(removeTab);
    if (!hasTab('answer')) {
      nextTabs.right = ['answer', ...nextTabs.right];
    }
  }

  if (supportsAiHelpTab) {
    ensureRightTabAfter(AI_HELP_PRACTICE_TAB, codeTabs.includes('code') ? 'code' : 'answer');
  } else {
    removeTab(AI_HELP_PRACTICE_TAB);
  }

  if (nextTabs.left.length === 0) {
    nextTabs.left = ['description'];
    nextTabs.right = nextTabs.right.filter((tab) => tab !== 'description');
  }
  if (nextTabs.right.length === 0) {
    const fallbackRightTab = codeTabs.includes('code') ? 'code' : 'answer';
    nextTabs.right = [fallbackRightTab];
    nextTabs.left = nextTabs.left.filter((tab) => tab !== fallbackRightTab);
  }
  return nextTabs;
}

export function normalizePracticePaneActive(
  active: PracticePaneActive,
  tabs: PracticePaneTabs,
): PracticePaneActive {
  return {
    left: tabs.left.includes(active.left) ? active.left : (tabs.left[0] ?? 'description'),
    right: tabs.right.includes(active.right) ? active.right : (tabs.right[0] ?? 'answer'),
  };
}

function practiceTabLabel(
  tab: PracticePanelTab,
  locale: 'zh-CN' | 'en-US',
  problemEditPaneActive: boolean,
) {
  switch (tab) {
    case 'description':
      return locale === 'zh-CN' ? '题目描述' : 'Description';
    case 'symbols':
      return locale === 'zh-CN' ? '符号表' : 'Symbols';
    case 'formula':
      return locale === 'zh-CN' ? '公式表' : 'Formula';
    case 'edit':
      return locale === 'zh-CN' ? '编辑题目' : 'Edit';
    case 'testcase':
      return locale === 'zh-CN' ? '测试用例' : 'Testcase';
    case 'secret':
      return locale === 'zh-CN' ? '隐藏测试' : 'Secret Test';
    case 'code':
      return locale === 'zh-CN' ? '代码' : 'Code';
    case 'output':
      return locale === 'zh-CN' ? '运行结果' : 'Output';
    case 'answer':
      return locale === 'zh-CN' ? '作答' : 'Answer';
    case 'preview':
      return problemEditPaneActive
        ? locale === 'zh-CN'
          ? '预览题目'
          : 'Problem preview'
        : locale === 'zh-CN'
          ? '预览'
          : 'Preview';
    case 'solution':
      return locale === 'zh-CN' ? '题解' : 'Solution';
    case 'history':
      return locale === 'zh-CN' ? '提交历史' : 'History';
    case AI_HELP_PRACTICE_TAB:
      return locale === 'zh-CN' ? 'AI 解答' : 'AI answer';
    default:
      return tab;
  }
}

export function practiceTabMeta(
  tab: PracticePanelTab,
  locale: 'zh-CN' | 'en-US',
  problemEditPaneActive: boolean,
) {
  const label = practiceTabLabel(tab, locale, problemEditPaneActive);
  switch (tab) {
    case 'description':
      return {
        label,
        Icon: Type,
        iconClassName: 'text-sky-600 dark:text-sky-300',
      };
    case 'symbols':
    case 'formula':
      return {
        label,
        Icon: BookOpen,
        iconClassName: 'text-indigo-500 dark:text-indigo-300',
      };
    case 'edit':
      return {
        label,
        Icon: SlidersHorizontal,
        iconClassName: 'text-violet-500 dark:text-violet-300',
      };
    case 'testcase':
      return {
        label,
        Icon: CheckSquare,
        iconClassName: 'text-emerald-600 dark:text-emerald-300',
      };
    case 'secret':
      return {
        label,
        Icon: CheckSquare,
        iconClassName: 'text-amber-500 dark:text-amber-300',
      };
    case 'code':
      return {
        label,
        Icon: Code2,
        iconClassName: 'text-cyan-600 dark:text-cyan-300',
      };
    case 'answer':
      return {
        label,
        Icon: CheckSquare,
        iconClassName: 'text-emerald-600 dark:text-emerald-300',
      };
    case 'preview':
      return {
        label,
        Icon: Maximize2,
        iconClassName: 'text-blue-500 dark:text-blue-300',
      };
    case 'solution':
      return {
        label,
        Icon: Sparkles,
        iconClassName: 'text-fuchsia-500 dark:text-fuchsia-300',
      };
    case 'history':
      return {
        label,
        Icon: ChevronUp,
        iconClassName: 'text-slate-500 dark:text-slate-300',
      };
    case AI_HELP_PRACTICE_TAB:
      return {
        label,
        Icon: Sparkles,
        iconClassName: 'text-sky-600 dark:text-sky-300',
      };
    case 'output':
      return {
        label,
        Icon: Terminal,
        iconClassName: 'text-slate-500 dark:text-slate-300',
      };
    default:
      return {
        label,
        Icon: Type,
        iconClassName: 'text-slate-400',
      };
  }
}
