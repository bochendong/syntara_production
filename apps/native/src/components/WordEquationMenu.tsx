import { useLayoutEffect, useRef, useState } from 'react';
import {
  AArrowDown,
  AArrowUp,
  ChevronRight,
  ChevronLeft,
  Sigma,
  EyeOff,
  Plus,
  Trash2,
  Replace,
} from 'lucide-react';
import type { MathAction, equationHit } from './word-equation-actions';

export type EquationMenuTarget = NonNullable<ReturnType<typeof equationHit>> & {
  highlight: { left: number; top: number; width: number; height: number };
  before: number;
  above: number;
  below: number;
  x: number;
  y: number;
  value: string;
};

export function WordEquationMenu({
  target,
  apply,
  dismiss,
}: {
  target: EquationMenuTarget;
  apply: (item: MathAction) => void;
  dismiss: () => void;
}) {
  const [branch, setBranch] = useState<MathAction | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const position = () => {
      const maxX = parent.clientWidth - el.offsetWidth - 6;
      const flip = target.x > maxX;
      const left = flip ? target.before - el.offsetWidth : target.x;
      const top =
        flip && left < 6
          ? target.below + el.offsetHeight < parent.clientHeight
            ? target.below
            : target.above - el.offsetHeight
          : target.y;
      el.style.left = Math.max(6, Math.min(maxX, left)) + 'px';
      el.style.top = Math.max(6, Math.min(parent.clientHeight - el.offsetHeight - 6, top)) + 'px';
    };
    position();
    const ro = new ResizeObserver(position);
    ro.observe(parent);
    el.querySelector('button')?.focus({ preventScroll: true });
    return () => ro.disconnect();
  }, [target, branch]);
  return (
    <div
      className="we-context"
      ref={root}
      role="menu"
      aria-label={target.kind + '操作'}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        const list = [...e.currentTarget.querySelectorAll('button')];
        const index = list.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          list[(index + (e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length]?.focus();
        } else if (e.key === 'ArrowLeft' && branch) setBranch(null);
        else if (e.key === 'ArrowRight' && list[index]?.hasAttribute('aria-haspopup'))
          list[index].click();
        else if (e.key === 'Tab') dismiss();
      }}
    >
      {branch && (
        <button type="button" role="menuitem" onClick={() => setBranch(null)}>
          <ChevronLeft />
          {branch.label}
        </button>
      )}
      {(branch?.children ?? target.actions).map((item) => {
        const Icon = item.label.startsWith('增大')
          ? AArrowUp
          : item.label.startsWith('减小')
            ? AArrowDown
            : item.label.startsWith('隐藏')
              ? EyeOff
              : item.label.startsWith('删除')
                ? Trash2
                : /插入|添加/.test(item.label)
                  ? Plus
                  : target.kind === '限值'
                    ? Sigma
                    : Replace;
        return (
          <button
            type="button"
            role="menuitem"
            key={item.label}
            data-divider={item.divider || undefined}
            aria-haspopup={item.children ? 'menu' : undefined}
            onClick={() => (item.children ? setBranch(item) : apply(item))}
          >
            <Icon />
            {item.label}
            {item.children && <ChevronRight />}
          </button>
        );
      })}
    </div>
  );
}
