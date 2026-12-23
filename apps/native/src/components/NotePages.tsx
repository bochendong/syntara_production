import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { FilePlus2 } from 'lucide-react';
import Dexie, { liveQuery } from 'dexie';
import { insertNotePage, type NotePage, type Pen } from '../data/paper-ink';

const db = new Dexie('syntara-paper-pages-v1');
db.version(1).stores({ pages: 'scope' });
const pages = db.table<{ scope: string; notes: NotePage[] }, string>('pages');

export function currentSheet(root: HTMLElement) {
  const box = root.getBoundingClientRect();
  const y = box.top + box.height * 0.36;
  let best: HTMLElement | undefined;
  let distance = Infinity;
  for (const sheet of root.querySelectorAll<HTMLElement>('.word-ink-sheet[data-source]')) {
    const rect = sheet.getBoundingClientRect();
    if (!rect.height || rect.bottom <= box.top || rect.top >= box.bottom) continue;
    const gap = Math.max(rect.top - y, y - rect.bottom, 0);
    if (gap < distance) {
      distance = gap;
      best = sheet;
    }
    if (!gap) break;
  }
  return best;
}

export function useNotePages(
  scope: string | undefined,
  root: RefObject<HTMLDivElement | null>,
  pen: (mode?: Pen) => void,
) {
  const [notes, setNotes] = useState<NotePage[]>([]);
  const [selected, select] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const pending = useRef('');
  useEffect(() => {
    if (!scope) return;
    const subscription = liveQuery(() => pages.get(scope)).subscribe({
      next: (row) => setNotes(row?.notes ?? []),
      error: () => fail('无法读取演算页'),
    });
    return () => subscription.unsubscribe();
  }, [scope]);
  useLayoutEffect(() => {
    if (!pending.current) return;
    const sheet = root.current?.querySelector<HTMLElement>('[data-note="' + pending.current + '"]');
    if (sheet) {
      sheet.scrollIntoView({ block: 'start', inline: 'nearest' });
      pending.current = '';
    }
  }, [root, notes, selected]);
  async function add() {
    if (!scope || !root.current || busy) return;
    const sheet = currentSheet(root.current);
    if (!sheet) {
      fail('请先滚动到正文页');
      return;
    }
    const source = Number(sheet.dataset.source);
    const after = sheet.dataset.note;
    const id = crypto.randomUUID();
    setBusy(true);
    fail('');
    try {
      await db.transaction('rw', pages, async () => {
        const row = await pages.get(scope);
        await pages.put({ scope, notes: insertNotePage(row?.notes ?? [], source, after, id) });
      });
      pending.current = id;
      select(id);
      pen('pen');
    } catch {
      fail('加页失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  const button = scope && (
    <>
      {error && <small role="alert">{error}</small>}
      <button
        type="button"
        aria-label="插入空白页"
        title="在当前页后插入空白页（仅本机）"
        disabled={busy}
        onClick={() => void add()}
      >
        <FilePlus2 />
        <span>加页</span>
      </button>
    </>
  );
  return { notes, selected, select, button };
}
