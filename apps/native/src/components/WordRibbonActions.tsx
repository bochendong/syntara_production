import { BookOpen, ClipboardPenLine, FilePenLine, LoaderCircle, Save } from 'lucide-react';
import WordRibbonTip from './WordRibbonTip';

export const wordModeIcons = { 编辑: FilePenLine, 预览: BookOpen, 做题: ClipboardPenLine };

type Action = { disabled?: boolean; onClick: () => void; label?: string };

export function WordModeButton({
  mode,
  label,
  disabled,
  onClick,
}: Action & { mode: keyof typeof wordModeIcons }) {
  const Icon = wordModeIcons[mode];
  return (
    <WordRibbonTip label={label ?? mode}>
      <button type="button" aria-label={mode} disabled={disabled} onClick={onClick}>
        <Icon size={16} aria-hidden />
        <span>{mode}</span>
      </button>
    </WordRibbonTip>
  );
}

export function WordSaveButton({
  actionName = '保存到工作空间',
  label = actionName,
  disabled,
  busy,
  compact,
  onClick,
}: Action & { actionName?: string; busy?: boolean; compact?: boolean }) {
  return (
    <WordRibbonTip label={label}>
      <button type="button" aria-label={actionName} disabled={busy || disabled} onClick={onClick}>
        {busy ? <LoaderCircle /> : <Save />}
        {!compact && <span>保存</span>}
      </button>
    </WordRibbonTip>
  );
}
