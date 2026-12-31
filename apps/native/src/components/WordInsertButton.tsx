import type { ComponentPropsWithRef } from 'react';
import { Pi, ImagePlus } from 'lucide-react';
import { TableIcon, Down } from './WordTableIcon';
import { wordKeyLabel } from './word-shortcuts';

export type QuickInsert = 'formula' | 'image' | 'table';

export default function WordInsertButton({
  kind,
  large,
  ...props
}: ComponentPropsWithRef<'button'> & { kind: QuickInsert; large?: boolean }) {
  const title = { formula: '公式', image: '图片', table: '表格' }[kind];
  const Icon = kind === 'formula' ? Pi : ImagePlus;
  return (
    <button
      type="button"
      aria-label={title}
      title={kind === 'table' ? '插入表格' : wordKeyLabel(title, kind)}
      aria-haspopup={kind === 'formula' ? undefined : 'dialog'}
      {...props}
    >
      {kind === 'table' ? (
        <i className="wt-launch">
          <TableIcon name="table" />
          <Down />
        </i>
      ) : large ? (
        <i>
          <Icon className="wib-icon" />
        </i>
      ) : (
        <Icon />
      )}
      {title}
    </button>
  );
}
