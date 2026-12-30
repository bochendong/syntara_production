import { createContext, useMemo, useState } from 'react';
import { accountStorageKey } from '../../data/browser-runtime';

type Scope = 'document' | 'answer' | 'handout' | 'bank';

function storageKey(scope: Scope) {
  const base = 'syntara.native.word.paragraph-marks.v1';
  return accountStorageKey(scope === 'document' ? base : base + '.' + scope);
}

export function readParagraphMarks(scope: Scope) {
  const defaultVisible = scope === 'handout' || scope === 'bank';
  try {
    const value = localStorage.getItem(storageKey(scope));
    return value === 'true' || (value !== 'false' && defaultVisible);
  } catch {
    return defaultVisible;
  }
}

export function saveParagraphMarks(scope: Scope, visible: boolean) {
  try {
    localStorage.setItem(storageKey(scope), String(visible));
  } catch {
    // The toggle still works when storage is unavailable.
  }
}

// One paper can contain several independent Word answer editors and HTML prompts.
export const PaperParagraphMarks = createContext<{
  visible: boolean;
  setVisible: (value: boolean) => void;
} | null>(null);

export function useBankParagraphMarks() {
  const [visible, setPreference] = useState(() => readParagraphMarks('bank'));
  return useMemo(
    () => ({
      visible,
      setVisible(value: boolean) {
        setPreference(value);
        saveParagraphMarks('bank', value);
      },
    }),
    [visible],
  );
}
