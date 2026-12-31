import {
  createElement,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithRef,
  type MouseEventHandler,
  type ReactNode,
  type RefObject,
} from 'react';
import { Tooltip } from 'radix-ui';

type FrameProps = { collapsed?: boolean } & (
  | ({ as?: 'header' } & ComponentPropsWithRef<'header'>)
  | ({ as: 'div' } & ComponentPropsWithRef<'div'>)
);

// Portalled tools still need their own provider since React context follows
// the source tree, not the DOM element that receives the portal.
export function WordRibbonFrame({ collapsed, className, children, ...props }: FrameProps) {
  const content = (
    <Tooltip.Provider delayDuration={320} skipDelayDuration={160} disableHoverableContent>
      {children}
    </Tooltip.Provider>
  );
  const shared = {
    className: className ? 'word-ribbon ' + className : 'word-ribbon',
    'data-collapsed': collapsed || undefined,
  };
  const { as: Tag = 'header', ...attrs } = props;
  return createElement(Tag, { ...attrs, ...shared }, content);
}

export function WordRibbonRow({
  start,
  center,
  children,
  onClickCapture,
}: {
  start: ReactNode;
  center?: ReactNode;
  children?: ReactNode;
  onClickCapture?: MouseEventHandler<HTMLDivElement>;
}) {
  return (
    <div className="wr-header" onClickCapture={onClickCapture}>
      {start}
      {center}
      <div className="word-actions">{children}</div>
    </div>
  );
}

export default function WordRibbonHeader<T extends string>({
  tabs,
  active,
  select,
  practice,
  contextual,
  homeLabel,
  inline,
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
  inline?: boolean;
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
    const list = tabList.current?.closest<HTMLElement>('.wr-tabs');
    const selected = tabList.current?.querySelector('[aria-pressed="true"]');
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

  const strip = (
    <div
      ref={tabList}
      className={inline ? 'wr-inline-tabs' : 'wr-tabs'}
      role="group"
      aria-label={inline ? '作答功能区' : practice ? '做题功能区' : '功能区'}
      onClickCapture={inline ? onClickCapture : undefined}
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
  );
  if (inline) return strip;
  return (
    <WordRibbonRow start={strip} onClickCapture={onClickCapture}>
      {children}
    </WordRibbonRow>
  );
}
