import { useWordPortal } from './word-editor/word-portal';
import type { ReactElement } from 'react';
import { Tooltip } from 'radix-ui';

export default function WordRibbonTip({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  const host = useWordPortal();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal container={host}>
        <Tooltip.Content className="wr-tooltip" side="bottom" sideOffset={6} collisionPadding={6}>
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
