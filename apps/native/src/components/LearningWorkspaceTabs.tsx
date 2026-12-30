import { useId, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import type { CourseLearningPage } from '../lib/native-launch';
import { LearningToolIcon } from './LearningToolIcon';

const tools = {
  problems: { label: '题库', tone: 'blue' },
  notes: { label: '笔记', tone: 'amber' },
  progress: { label: '进度', tone: 'green' },
  memory: { label: '记忆', tone: 'purple' },
  classroom: { label: '课堂', tone: 'pink' },
  materials: { label: '上传', tone: 'blue' },
};

/** 课程聊天不展示标签。打开学习页时显示页名和返回按钮，宽屏题库使用自己的导航。 */
export function LearningWorkspaceTabs({
  compact = false,
  onBack,
  onOpenMenu,
  pages,
  activePage,
  renderPage,
}: {
  compact?: boolean;
  onBack: () => void;
  onOpenMenu: (anchor: HTMLButtonElement) => void;
  pages: CourseLearningPage[];
  activePage: CourseLearningPage | null;
  renderPage: (page: CourseLearningPage) => ReactNode;
}) {
  const id = useId();
  return (
    <aside
      className={activePage ? 'learning-workspace is-page' : 'learning-workspace is-chat'}
      aria-label="学习工作区"
      hidden={!activePage}
    >
      {activePage && (compact || activePage !== 'problems') && (
        <div className="learning-workspace-bar is-compact">
          <button
            type="button"
            className="phone-glass-button learning-workspace-back"
            onClick={onBack}
            aria-label="返回聊天"
            data-onboarding="page-back"
          >
            <ChevronLeft size={22} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            className="learning-workspace-title"
            aria-haspopup="menu"
            data-tone={tools[activePage].tone}
            onClick={(event) => onOpenMenu(event.currentTarget)}
          >
            <LearningToolIcon tool={activePage} />
            <span>{tools[activePage].label}</span>
            <ChevronDown size={14} strokeWidth={2} aria-hidden />
          </button>
        </div>
      )}
      <div className="learning-workspace-body">
        {pages.map((page) => (
          <div
            key={page}
            className="learning-workspace-panel"
            id={id + '-panel-' + page}
            aria-label={tools[page].label}
            hidden={page !== activePage}
            inert={page !== activePage}
          >
            {renderPage(page)}
          </div>
        ))}
      </div>
    </aside>
  );
}
