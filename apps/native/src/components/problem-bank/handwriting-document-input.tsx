import { createContext, useContext, useEffect, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2 } from 'lucide-react';
import { InkPageMenu } from './ink-page-menu';
import { HandwritingPageDeleteConfirmation } from './handwriting-page-delete-confirmation';
import {
  appendHandwritingPage,
  removeHandwritingPage,
  handwritingHasContent,
  MAX_HANDWRITING_PAGES,
  readHandwritingDraft,
  saveHandwritingDraft,
  setInkPaper,
  type HandwritingDocument,
  type HandwritingDraft,
  type TemporaryInk,
  type HandwritingPage,
} from '../../data/handwriting-draft';

export type HandwritingPageEditorProps = {
  page: HandwritingPage;
  historyKey?: string;
  disabled: boolean;
  onPageChange: (page: HandwritingPage) => void;
  onWritingChange: (writing: boolean) => void;
  writing: boolean;
};
export const TemporaryInkContext = createContext<TemporaryInk | undefined>(undefined);

// The old lined sheets are stored separately from Word ink. Keep a way back
// to existing answers without starting new drafts in the old editor.
export function SavedHandwritingTool({
  draftKey,
  disabled,
  open,
}: {
  draftKey: string;
  disabled: boolean;
  open: () => void;
}) {
  const temporaryInk = useContext(TemporaryInkContext);
  const [savedKey, setSavedKey] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void readHandwritingDraft(draftKey, temporaryInk)
      .then((draft) => {
        if (!cancelled && handwritingHasContent(draft)) setSavedKey(draftKey);
      })
      .catch(() => {
        // The original editor reports storage errors and lets the user retry.
        if (!cancelled) setSavedKey(draftKey);
      });
    return () => {
      cancelled = true;
    };
  }, [draftKey, temporaryInk]);
  return savedKey === draftKey ? (
    <div className="wr-commands">
      <button type="button" onClick={open} disabled={disabled} title="继续在原来的横线纸上作答">
        旧手写草稿
      </button>
    </div>
  ) : null;
}

export function HandwritingDocumentInput({
  draftKey,
  headerContainerId,
  disabled,
  onHandwritingChange,
  PageEditor,
}: {
  draftKey: string;
  headerContainerId?: string;
  disabled: boolean;
  onHandwritingChange: (document: HandwritingDocument) => void;
  PageEditor: ComponentType<HandwritingPageEditorProps>;
}) {
  const temporaryInk = useContext(TemporaryInkContext);
  const [documentDraft, setDocumentDraft] = useState<HandwritingDraft | null>(null);
  const latest = useRef<HandwritingDraft | null>(null);
  const [header, setHeader] = useState<HTMLElement | null>(null);
  const [error, setError] = useState('');
  const [writing, setWriting] = useState(false);
  const [deletePageId, setDeletePageId] = useState<string | null>(null);
  const pagesHeaderRef = useRef<HTMLDivElement>(null);
  const focusActivePage = useRef(false);
  useEffect(() => {
    if (!focusActivePage.current) return;
    pagesHeaderRef.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    focusActivePage.current = false;
  }, [documentDraft]);
  const saveQueue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const change = useRef(onHandwritingChange);
  useEffect(() => {
    change.current = onHandwritingChange;
  }, [onHandwritingChange]);
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    void readHandwritingDraft(draftKey, temporaryInk)
      .then((stored) => {
        if (cancelled) return;
        latest.current = stored;
        setHeader(headerContainerId ? document.getElementById(headerContainerId) : null);
        setDocumentDraft(stored);
        if (handwritingHasContent(stored)) change.current({ pages: structuredClone(stored.pages) });
      })
      .catch(() => {
        if (!cancelled) setError('本机草稿无法读取，请重新打开手写作答。');
      });
    return () => {
      cancelled = true;
      mounted.current = false;
    };
  }, [draftKey, headerContainerId, temporaryInk]);
  const save = (next: HandwritingDraft) => {
    const snapshot = structuredClone(next);
    latest.current = snapshot;
    setDocumentDraft(snapshot);
    change.current({ pages: structuredClone(snapshot.pages) });
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(async () => {
        try {
          await saveHandwritingDraft(snapshot, temporaryInk);
        } catch {
          if (mounted.current) setError('本机草稿暂未保存，请先提交作答再离开。');
        }
      });
  };
  const deletePage = (imageId: string) => {
    const current = latest.current;
    if (!current || disabled || writing) return;
    const next = removeHandwritingPage(current, imageId);
    if (next === current) return;
    focusActivePage.current = true;
    save(next);
    setDeletePageId(null);
  };
  if (!documentDraft)
    return (
      <div className="ink-document-loading" aria-busy={!error}>
        {error ? <p role="alert">{error}</p> : null}
      </div>
    );
  const activePage =
    documentDraft.pages.find((page) => page.imageId === documentDraft.activePageId) ??
    documentDraft.pages[0];
  const full = documentDraft.pages.length >= MAX_HANDWRITING_PAGES;
  const pagesHeader = (
    <div
      ref={pagesHeaderRef}
      className="ink-pages-header"
      role="group"
      aria-label="手写页面"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="ink-page-tabs" role="group" aria-label="切换手写页面">
        {documentDraft.pages.map((page, index) => (
          <button
            key={page.imageId}
            type="button"
            aria-label={`手写第 ${index + 1} 页`}
            aria-pressed={page.imageId === activePage.imageId}
            disabled={disabled || writing}
            onClick={() => {
              if (latest.current) save({ ...latest.current, activePageId: page.imageId });
            }}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <InkPageMenu
        className="ink-add-page"
        disabled={disabled || writing}
        full={full}
        fullNote={`每份作答最多 ${MAX_HANDWRITING_PAGES} 页`}
        paper={activePage.paper}
        onAdd={(place, paper) => {
          if (latest.current) save(appendHandwritingPage(latest.current, place, paper));
        }}
        onPaper={(paper) => {
          if (latest.current) save(setInkPaper(latest.current, paper));
        }}
      >
        {full ? null : <Plus size={14} />}
        {full ? '纸张' : '新页面'}
      </InkPageMenu>
      <button
        type="button"
        className="ink-delete-page"
        aria-label="删除当前手写页"
        title={documentDraft.pages.length <= 1 ? '至少保留 1 页' : '删除当前页'}
        disabled={disabled || writing || documentDraft.pages.length <= 1}
        onClick={() => {
          if (activePage.strokes.length) setDeletePageId(activePage.imageId);
          else deletePage(activePage.imageId);
        }}
      >
        <Trash2 size={14} />
        删除页面
      </button>
    </div>
  );
  return (
    <>
      {header ? createPortal(pagesHeader, header) : pagesHeader}
      <PageEditor
        page={activePage}
        historyKey={documentDraft.key}
        disabled={disabled}
        onWritingChange={setWriting}
        writing={writing}
        onPageChange={(page) => {
          const current = latest.current;
          if (!current) return;
          save({
            ...current,
            pages: current.pages.map((before) => (before.imageId === page.imageId ? page : before)),
          });
        }}
      />
      {deletePageId ? (
        <HandwritingPageDeleteConfirmation
          pageNumber={documentDraft.pages.findIndex((page) => page.imageId === deletePageId) + 1}
          busy={disabled || writing}
          onCancel={() => setDeletePageId(null)}
          onConfirm={() => deletePage(deletePageId)}
        />
      ) : null}
      {error ? (
        <p role="alert" className="native-problem-practice-error">
          {error}
        </p>
      ) : null}
    </>
  );
}
