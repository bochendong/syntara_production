import { ChevronDown } from 'lucide-react';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { accountStorageKey } from '../../data/browser-runtime';
import { PaperBackground } from '../WordPageMenu';
import { paperLabels, type PaperPage } from '../word-paper';
import './bank-paper-gallery.css';

type Paper = PaperPage['paper'];
const papers: Paper[] = ['blank', 'lined', 'grid', 'dots', 'ruled', 'columns', 'graph', 'cornell'];
const preference = 'syntara.native.word.bank-paper.v1';

export function useBankPaper() {
  const [paper, setPaper] = useState<Paper>(() => {
    try {
      const saved = localStorage.getItem(accountStorageKey(preference));
      return papers.find((id) => id === saved) ?? 'blank';
    } catch {
      return 'blank';
    }
  });
  function choose(next: Paper) {
    setPaper(next);
    try {
      localStorage.setItem(accountStorageKey(preference), next);
    } catch {
      // Keep this reader usable without browser storage.
    }
  }
  return { paper, choose };
}

export function BankPaperGallery({
  paper,
  choose,
  compact,
}: ReturnType<typeof useBankPaper> & { compact?: boolean }) {
  const menu = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const favorites = papers.slice(0, 4);
  if (!favorites.includes(paper)) favorites[3] = paper;

  function tile(id: Paper) {
    return (
      <button
        key={id}
        type="button"
        className="bank-paper-tile"
        aria-pressed={paper === id}
        onClick={() => {
          choose(id);
          menu.current?.close();
        }}
      >
        <span>
          <PaperBackground paper={id} width={320} height={200} preview />
        </span>
        {paperLabels[id]}
      </button>
    );
  }

  return (
    <div
      className={compact ? 'bank-paper-compact' : 'bank-paper-gallery'}
      role="group"
      aria-label="试卷纸面"
    >
      {!compact && favorites.map(tile)}
      <button
        type="button"
        className="bank-paper-more"
        title={'试卷纸面 · ' + paperLabels[paper]}
        aria-label={compact ? '选择试卷纸面' : '更多纸面'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          const dialog = menu.current;
          if (!dialog) return;
          const box = event.currentTarget.getBoundingClientRect();
          const top = Math.min(box.bottom + 7, window.innerHeight / 2);
          dialog.style.top = top + 'px';
          dialog.style.maxHeight = window.innerHeight - top - 8 + 'px';
          dialog.style.left =
            Math.max(8, Math.min(box.right - 300, window.innerWidth - 368)) + 'px';
          dialog.showModal();
          setOpen(true);
        }}
      >
        {compact && '纸面'}
        <ChevronDown size={14} />
      </button>
      {typeof document !== 'undefined' &&
        createPortal(
          <dialog
            className="bank-paper-menu"
            ref={menu}
            aria-label="选择试卷纸面"
            onClose={() => setOpen(false)}
            onClick={(event) => {
              if (event.target === event.currentTarget) event.currentTarget.close();
            }}
          >
            <div>{open && papers.map(tile)}</div>
          </dialog>,
          document.body,
        )}
    </div>
  );
}
