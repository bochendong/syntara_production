import {
  useLayoutEffect,
  useRef,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
} from 'react';

export default function WordRibbonHeader<T extends string>({
  tabs,
  active,
  select,
  practice,
  contextual,
  homeLabel,
  expanded,
  children,
  extraTabs,
  tabList: external,
  onClickCapture,
}: {
  tabs: readonly T[];
  active: string;
  select: (name: T) => void;
  practice?: boolean;
  contextual?: string;
  homeLabel?: string;
  expanded?: boolean;
  children?: ReactNode;
  extraTabs?: ReactNode;
  tabList?: RefObject<HTMLDivElement | null>;
  onClickCapture?: MouseEventHandler<HTMLDivElement>;
}) {
  const internal = useRef<HTMLDivElement>(null);
  const tabList = external ?? internal;
  // Reveal contextual tabs in a split pane without scrolling the document.
  useLayoutEffect(() => {
    const list = tabList.current;
    const selected = list?.querySelector('[aria-pressed="true"]');
    if (!list || !selected) return;
    const reveal = () => {
      const bounds = list.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      if (item.left < bounds.left) list.scrollLeft += item.left - bounds.left;
      else if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, tabList, tabs.length]);

  return (
    <div className="wr-header" onClickCapture={onClickCapture}>
      <div
        ref={tabList}
        className="wr-tabs"
        role="group"
        aria-label={practice ? '做题功能区' : '功能区'}
      >
        {tabs.map((name) => (
          <button
            type="button"
            key={name}
            data-contextual={name === contextual || undefined}
            data-table-tab={
              name === '表格设计' || name === '表格布局' || name === '图片格式' || undefined
            }
            data-equation-tab={name === '公式' || undefined}
            aria-pressed={name === active}
            aria-expanded={expanded === undefined ? undefined : name === active && expanded}
            onClick={() => select(name)}
          >
            {practice && name === '绘图'
              ? '手写'
              : contextual === '开始' && name === '开始'
                ? (homeLabel ?? '简答')
                : name}
          </button>
        ))}
        {extraTabs}
      </div>
      <div className="word-actions">{children}</div>
    </div>
  );
}
