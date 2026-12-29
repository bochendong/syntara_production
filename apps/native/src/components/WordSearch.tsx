import { wordKeyLabel, wordShortcut, wordDocumentTarget } from './word-shortcuts';
import WordRibbonTip from './WordRibbonTip';
import { useEffectEvent, useEffect, useState, useRef, type RefObject } from 'react';
import { ChevronUp, ChevronDown, Search, X, Replace } from 'lucide-react';
import type { SuperDocInstance } from '@superdoc/react';

export type FindState = {
  available: boolean;
  open: boolean;
  query: string;
  activeIndex: number;
  total: number;
  canReplace: boolean;
};

export type FindController = {
  getSnapshot: () => FindState;
  observe: (update: (s: FindState) => void) => () => void;
  open: () => void;
  close: () => void;
  find: (query: string) => void;
  previous: () => void;
  next: () => void;
};

export default function WordSearch({
  instance,
  reader,
  canvas,
  replaceable,
}: {
  canvas: RefObject<HTMLDivElement | null>;
} & (
  | { instance: SuperDocInstance; reader?: never; replaceable: boolean }
  | { instance?: never; reader: FindController; replaceable: false }
)) {
  const search: FindController = instance ? instance.ui.search : reader;
  const [result, setResult] = useState(() => search.getSnapshot());
  const [replace, setReplace] = useState(false);
  const [replacement, setReplacement] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  function handleKey(e: KeyboardEvent) {
    const action = wordShortcut(e)?.[0];
    if (action === 'find' || action === 'replace') {
      e.preventDefault();
      e.stopPropagation();
      if (action === 'replace' && replaceable) setReplace(true);
      search.open();
      input.current?.select();
    } else if ((action === 'previous' || action === 'next') && search.getSnapshot().open) {
      e.preventDefault();
      e.stopPropagation();
      if (action === 'previous') search.previous();
      else search.next();
    }
  }
  const onShortcut = useEffectEvent(handleKey);
  useEffect(() => {
    const stop = search.observe(setResult);
    const root = canvas.current;
    function shortcut(e: KeyboardEvent) {
      if (reader || wordDocumentTarget(e.target)) onShortcut(e);
    }
    root?.addEventListener('keydown', shortcut, true);
    return () => {
      stop();
      root?.removeEventListener('keydown', shortcut, true);
      search.close();
    };
  }, [canvas, search, reader]);
  useEffect(() => {
    if (result.open) input.current?.select();
  }, [result.open]);
  function close() {
    search.close();
    instance?.focus();
  }
  async function apply() {
    if (!instance) return;
    setBusy(true);
    try {
      setError(!(await instance.ui.search.replace(replacement)).ok);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wr-search">
      <WordRibbonTip label={wordKeyLabel('查找', 'find')}>
        <button
          type="button"
          aria-label="查找"
          aria-expanded={result.open}
          disabled={!result.available}
          onClick={() => (result.open ? close() : search.open())}
        >
          <Search />
        </button>
      </WordRibbonTip>
      {result.open && (
        <div
          role="search"
          className="wr-find"
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            handleKey(e.nativeEvent);
            if (e.key === 'Escape') close();
          }}
        >
          <div>
            <input
              ref={input}
              aria-label="查找内容"
              placeholder="查找"
              defaultValue={result.query}
              onChange={(e) => {
                setError(false);
                search.find(e.target.value);
              }}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.nativeEvent.isComposing &&
                  e.nativeEvent.keyCode !== 229
                ) {
                  e.preventDefault();
                  if (e.shiftKey) search.previous();
                  else search.next();
                }
              }}
            />
            <small aria-live="polite">
              {result.activeIndex + 1}/{result.total}
            </small>
            <button
              type="button"
              aria-label="上一个匹配"
              disabled={!result.total}
              onClick={() => search.previous()}
            >
              <ChevronUp />
            </button>
            <button
              type="button"
              aria-label="下一个匹配"
              disabled={!result.total}
              onClick={() => search.next()}
            >
              <ChevronDown />
            </button>
            {replaceable && (
              <button
                type="button"
                aria-label="显示替换"
                aria-expanded={replace}
                onClick={() => setReplace(!replace)}
              >
                <Replace />
              </button>
            )}
            <button type="button" aria-label="关闭查找" onClick={close}>
              <X />
            </button>
          </div>
          {replaceable && replace && (
            <div>
              <input
                placeholder="替换为"
                aria-label="替换为"
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
              />
              <button
                type="button"
                disabled={busy || !result.canReplace}
                onClick={() => void apply()}
              >
                替换
              </button>
            </div>
          )}
          {error && <small role="alert">未能替换，请重新查找。</small>}
        </div>
      )}
    </div>
  );
}
