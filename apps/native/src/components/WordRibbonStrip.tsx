import type { ReactNode, Ref } from 'react';

export default function WordRibbonStrip({
  ref,
  tab,
  inert,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  tab: string;
  inert?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      className={tab === '公式' ? 'wr-strip we-tools' : 'wr-strip'}
      data-tab={tab}
      inert={inert}
      role="group"
      aria-label={tab + '工具'}
    >
      {children}
    </div>
  );
}
