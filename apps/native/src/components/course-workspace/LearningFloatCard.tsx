import { useState } from 'react';
import { BookOpen, ChevronDown, Plus } from 'lucide-react';
import type { CourseFolder } from '../../lib/course-files';
import type { DrawerLearningAction } from '../PhoneChatDrawer';

/** 学习卡里随上下文出现的一组：没有内容的组不显示。 */
export type LearningFloatSection = {
  id: string;
  title: string;
  count?: number;
  rows: {
    id: string;
    tool: string;
    icon: typeof BookOpen;
    label: string;
    hint?: string;
    open: () => void;
  }[];
};

/** 卡片怎么分：聊天相关一张、提醒一张，课程工具固定在最下面一张。 */
const FLOAT_CARD_GROUPS = [
  { id: 'chat', sections: ['outputs', 'sources'] },
  { id: 'reminders', sections: ['upcoming', 'review'] },
];

function LearningFloatSectionView({ section }: { section: LearningFloatSection }) {
  const { id, title, count, rows } = section;
  const [all, setAll] = useState(false);
  const expandable = id === 'sources' && rows.length > 3;
  return (
    <section className="is-context" data-section={id}>
      <div className="learning-float-section">
        <span>{title}</span>
        {count ? <small>{count}</small> : null}
      </div>
      {(expandable && !all ? rows.slice(0, 3) : rows).map(
        ({ id: rowId, tool, icon: Icon, label, hint, open }) => (
          <button
            type="button"
            key={rowId}
            className="learning-float-row"
            data-tool={tool}
            onClick={open}
            title={label}
          >
            <Icon size={16} strokeWidth={1.65} />
            <span>{label}</span>
            {hint ? <small>{hint}</small> : null}
          </button>
        ),
      )}
      {expandable && (
        <button
          type="button"
          className="learning-float-row"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          <ChevronDown size={16} />
          <span>{all ? '收起' : '查看全部'}</span>
        </button>
      )}
    </section>
  );
}

/**
 * 宽屏聊天页右上角的一叠浮动卡片（像 Codex 的侧卡）。上面的卡片跟着当前聊天和课程出现或消失：
 * 这次聊天的产出和引用一张，接下来的日程和该复习的记忆一张；最下面一张固定是资料和学习工具。
 */
export function LearningFloatCard({
  actions,
  sections: contextSections,
  onOpenFolder,
}: {
  actions: DrawerLearningAction[];
  onOpenFolder: (folder: CourseFolder) => void;
  sections: LearningFloatSection[];
}) {
  const byId = new Map(actions.map((action) => [action.id, action]));
  const tools = [
    { title: '资料', add: byId.get('materials'), ids: ['notes', 'problems'] },
    { title: '学习', ids: ['progress', 'memory', 'classroom'] },
  ];
  const cards = FLOAT_CARD_GROUPS.map(({ id, sections }) => ({
    id,
    sections: contextSections.filter((section) => sections.includes(section.id)),
  })).filter((card) => card.sections.length);
  return (
    <aside className="learning-float-stack" aria-label="课程学习">
      {cards.map((card) => (
        <div key={card.id} className="learning-float-card is-context" data-card={card.id}>
          {card.sections.map((section) => (
            <LearningFloatSectionView key={section.id} section={section} />
          ))}
        </div>
      ))}
      <div className="learning-float-card" data-card="tools">
        {tools.map(({ title: sectionTitle, add, ids }) => (
          <section key={sectionTitle}>
            <div className="learning-float-section">
              <span>{sectionTitle}</span>
              {add ? (
                <button type="button" onClick={add.open} aria-label="上传资料" title="上传资料">
                  <Plus size={14} strokeWidth={2} />
                </button>
              ) : null}
            </div>
            {ids.map((id) => {
              const action = byId.get(id);
              if (!action) return null;
              const { label, icon: Icon, open, count, folder } = action;
              return (
                <button
                  type="button"
                  key={id}
                  className="learning-float-row"
                  data-tool={id}
                  data-marble-target={id === 'memory' ? '2' : undefined}
                  onClick={folder ? () => onOpenFolder(folder) : open}
                >
                  <Icon size={16} strokeWidth={1.65} />
                  <span>{label}</span>
                  {count ? <small>{count}</small> : null}
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </aside>
  );
}
