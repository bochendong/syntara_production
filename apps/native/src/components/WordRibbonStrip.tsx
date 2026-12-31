import type { ReactNode, Ref } from 'react';

export default function WordRibbonStrip({
  ref,
  tab,
  label = tab,
  inert,
  hidden,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  tab: string;
  label?: string;
  inert?: boolean;
  hidden?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      ref={ref}
      className={tab === '公式' ? 'wr-strip we-tools' : 'wr-strip'}
      data-tab={tab}
      inert={inert}
      hidden={hidden}
      role="group"
      aria-label={label + '工具'}
    >
      {children}
    </div>
  );
}
