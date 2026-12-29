import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { ImagePlus } from 'lucide-react';
import {
  MAX_PHOTO_SOURCE_BYTES,
  preparePhotoAnswer,
} from '../../../../../lib/problem-bank/photo-answer';
import type { PhotoAnswerImage } from '../../data/local-problem-grading';

type BankParts = {
  root: RefObject<HTMLElement | null>;
  active: string;
  eligible: string[];
  select: (label: string) => void;
};

// A prompt, its figures and its answer box can span several sheets. Keep a
// visible selection. When it leaves the viewport, never guess between parts.
export function visiblePhotoPart(
  pane: HTMLElement,
  { active, eligible }: Pick<BankParts, 'active' | 'eligible'>,
) {
  const viewport = pane.getBoundingClientRect();
  const visible = new Set<string>();
  for (const item of pane.querySelectorAll<HTMLElement>(
    '.bank-part[data-part], .bank-figure[data-part], .wl-response-unit[data-part]',
  )) {
    // Pagination adds margins inside the response wrapper. Only count
    // the visible answer box, not the white space from the previous page.
    const bounds = (item.querySelector('.hl-box') ?? item).getBoundingClientRect();
    if (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom || bounds.height <= 0)
      continue;
    if (item.dataset.part) visible.add(item.dataset.part);
  }
  if (visible.has(active)) return active;
  if (visible.size === 1) return eligible.find((label) => visible.has(label));
}

type Props = {
  disabled: boolean;
  bankParts?: BankParts;
  draftPreview?: boolean;
  submissionLabel?: string;
  maxImageBytes?: number;
  onSubmit: (images: PhotoAnswerImage[]) => Promise<void>;
  onError: (message: string | null) => void;
  onBusyChange: (busy: boolean) => void;
};

export function PhotoAnswerInput({
  disabled,
  bankParts,
  draftPreview,
  submissionLabel,
  maxImageBytes,
  onSubmit,
  onError,
  onBusyChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'submitting'>('idle');
  const [needsPart, setNeedsPart] = useState(false);
  const root = bankParts?.root;
  const refreshPart = useEffectEvent((pane: HTMLElement) => {
    if (!bankParts || disabled || phase !== 'idle') return;
    const label = visiblePhotoPart(pane, bankParts);
    setNeedsPart(!label);
    if (label && label !== bankParts.active && !pane.querySelector('.hl-entry:focus-within'))
      bankParts.select(label);
  });
  // This control unmounts when editing in the Word ribbon. Following a page
  // must never move focus, flush the active document or select an editor.
  useEffect(() => {
    const pane = root?.current?.querySelector<HTMLElement>('.wl-scroll');
    if (!pane || disabled || phase !== 'idle') return;
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => refreshPart(pane), 120);
    };
    update();
    pane.addEventListener('scroll', update, { passive: true });
    return () => {
      window.clearTimeout(timer);
      pane.removeEventListener('scroll', update);
    };
  }, [root, disabled, phase]);
  function chooseImage() {
    // A click can beat the scroll debounce. Never open a picker for a stale label.
    const pane = root?.current?.querySelector<HTMLElement>('.wl-scroll');
    if (bankParts && (!pane || visiblePhotoPart(pane, bankParts) !== bankParts.active)) {
      setNeedsPart(true);
      return;
    }
    inputRef.current?.click();
  }
  const label = needsPart ? '请先点选小问' : submissionLabel;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onBusyChange(false);
    };
  }, [onBusyChange]);
  return (
    <div className="pp-photo-answer">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        aria-label="选择作答图片"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file || disabled || phase !== 'idle') return;
          setPhase('preparing');
          onBusyChange(true);
          onError(null);
          try {
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
              throw new Error('请选择 JPG、PNG 或 WebP 图片。');
            if (file.size > MAX_PHOTO_SOURCE_BYTES) throw new Error('原图不能超过 12 MB。');
            const image = await preparePhotoAnswer(file, maxImageBytes);
            if (!alive.current) return;
            setPhase('submitting');
            // Submit the prepared image itself, without waiting for a React state update.
            await onSubmit([image]);
          } catch (cause) {
            if (alive.current) onError(cause instanceof Error ? cause.message : String(cause));
          } finally {
            if (alive.current) {
              setPhase('idle');
              onBusyChange(false);
            }
          }
        }}
      />
      <button
        type="button"
        className="pp-run-button pp-photo-upload"
        aria-label={phase === 'idle' ? label : undefined}
        disabled={disabled || needsPart || phase !== 'idle'}
        title={
          needsPart
            ? '请点击要附图的小问题干或作答框'
            : draftPreview
              ? '选择一张图片，仅在本次试做中暂存'
              : '选择一张图片，直接提交评分'
        }
        onClick={chooseImage}
      >
        <ImagePlus size={14} />
        {phase === 'preparing' ? (
          '处理图片…'
        ) : phase === 'submitting' ? (
          draftPreview ? (
            '暂存中…'
          ) : (
            '评分中…'
          )
        ) : label ? (
          <span>{label}</span>
        ) : (
          '图片'
        )}
      </button>
    </div>
  );
}
