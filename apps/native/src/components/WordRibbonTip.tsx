import type { ReactElement } from 'react';
import { Tooltip } from 'radix-ui';

export default function WordRibbonTip({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="wr-tooltip" side="bottom" sideOffset={6} collisionPadding={6}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
