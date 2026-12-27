import { lazy, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ExamSection, RibbonExtension } from '../word-editor/ribbon-extension';
import { createExamZoom, type ExamView } from '../word-editor/exam-zoom';
import { bindWordZoom } from '../word-zoom';
import { AnswerTableContext, type AnswerTableSession } from '../word-editor/answer-table-session';
import { wordFilename } from '../../lib/course-files';
import { WordSurface } from '../WordOpening';
import type { WordQuestion } from '../chat-rich/word-question';
import { tableDraftKey, type useExamWord } from './use-exam-word';
import './exam-word-sheet.css';

const PracticeWord = lazy(() => import('../chat-rich/PracticeWord'));

type Session = ReturnType<typeof useExamWord>;
export type ExamPage = {
  draftKey: string;
  prompt: WordQuestion;
  text: string;
  response?: ReactNode;
  scratchpad: boolean;
  solution?: ReactNode;
  explanation?: ReactNode;
  changed: Session['changed'];
  draw: () => void;
};

export function ExamWordSheet({
  session: { root, error, documents, scratch, flush },
  pages,
  current,
  replayId,
  activate,
  tools,
  footer,
  fallback,
  busy,
}: {
  session: Session;
  pages: ExamPage[];
  current?: string;
  replayId?: string;
  activate: (label: string) => void;
  tools: ReactNode;
  footer: ReactNode;
  fallback: () => void;
  busy: boolean;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [commands, setCommands] = useState<HTMLDivElement | null>(null);
  const [session, attach] = useState<AnswerTableSession | null>(null);
  const ribbon = useContext(RibbonExtension);
  const continuous = pages.length > 1;
  const flow = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ExamView>('width');
  const [zoom] = useState(() => createExamZoom(setView));
  useLayoutEffect(() => {
    const paper = flow.current;
    if (!continuous || !paper) return;
    const unmount = zoom.mount(paper);
    // At overview scale a pinch can span two pages or start in the gutter.
    const unbind = bindWordZoom(paper, zoom);
    return () => {
      unbind();
      unmount();
    };
  }, [continuous, zoom]);
  // The same editors stay mounted. Keep the reader's place on a multi-part
  // paper and return to the draft's original scroll position when leaving.
  const reviewing = !!pages[0]?.solution;
  useLayoutEffect(() => {
    if (!reviewing) return;
    const viewport = continuous
      ? flow.current
      : root.current?.querySelector<HTMLElement>('.superdoc__sub-document');
    if (!viewport) return;
    const { scrollTop, scrollLeft } = viewport;
    if (!continuous) viewport.scrollTo(0, 0);
    return () => viewport.scrollTo(scrollLeft, scrollTop);
  }, [continuous, reviewing, root]);

  const finish = useRef<(() => Promise<boolean>) | null>(null);
  const active = pages.find((page) => page.prompt.part?.label === current) ?? pages[0];

  // Word also listens for double clicks in the blank margin around the header.
  // Install this before the lazy editor mounts, scoped to this exam only.
  useLayoutEffect(() => {
    const sheet = root.current;
    if (!sheet) return;
    const protectHeader = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !sheet.contains(event.target)) return;
      const page = event.target.closest('.superdoc-page');
      if (!page) return;
      const header = page.querySelector('.superdoc-page-header');
      if (!header) return;
      const first = page.querySelector('.ts-para[data-layout-story="body"]');
      const bodyTop = first?.getBoundingClientRect().top ?? header.getBoundingClientRect().bottom;
      if (event.clientY >= bodyTop) return;
      event.preventDefault();
      // Let the first click select its question part and reach the ribbon.
      // Keep pointer selection, repeated clicks and header editing blocked.
      if (event.type === 'click' && event.button === 0 && event.detail <= 1) return;
      event.stopImmediatePropagation();
    };
    const abort = new AbortController();
    for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu'] as const)
      window.addEventListener(type, protectHeader, { capture: true, signal: abort.signal });
    return () => abort.abort();
  }, [root]);

  // A formula can span several keystrokes. Leave its tools in place until
  // it is committed, even when the next click is on a different sheet.
  const switching = useRef(false);
  function select(page: ExamPage) {
    const label = page.prompt.part?.label;
    if (reviewing || !label || page === active || switching.current || busy) return;
    if (!finish.current) return activate(label);
    switching.current = true;
    void finish.current().then((ok) => {
      switching.current = false;
      if (ok && root.current) activate(label);
    });
  }

  function renderPage(page: ExamPage) {
    const { draftKey, prompt, text, response, changed, draw } = page;
    const scratchLabel = prompt.language === 'en-US' ? 'Scratch work' : '草稿';
    const panel = page.explanation ? (
      <section
        key={replayId ?? 'explanation'}
        className="exam-explanation"
        aria-label={replayId ? '批改结果' : prompt.language === 'en-US' ? 'Explanation' : '解析'}
        contentEditable={false}
        onPointerDown={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {page.explanation}
      </section>
    ) : null;
    const saved = documents.get(draftKey);
    const value = prompt.table ? tableDraftKey(prompt.table.content, prompt.table.cells) : text;
    const name = wordFilename(
      [prompt.course, prompt.title, String(prompt.number), prompt.part?.label]
        .filter(Boolean)
        .join(' · '),
    );
    const surface = (
      <WordSurface name={name}>
        {reviewing && (
          <div className="sr-only">
            {!prompt.continuation && prompt.question}
            {prompt.part && ' (' + prompt.part.label + ') ' + prompt.part.prompt}
          </div>
        )}
        <PracticeWord
          active
          draft={saved?.text === value ? saved : { text }}
          name={name}
          prompt={{ ...prompt, pageHeader: true, reserveResponse: !!response }}
          response={response}
          solution={page.solution}
          scratch={
            page.scratchpad ? (
              <>
                <label
                  className="exam-scratchpad"
                  key={draftKey}
                  hidden={reviewing}
                  contentEditable={false}
                  onPointerDown={(event) => event.stopPropagation()}
                  onMouseDown={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                  onPaste={(event) => event.stopPropagation()}
                >
                  <span>
                    {scratchLabel}
                    <small>{prompt.language === 'en-US' ? 'Not submitted' : '不提交'}</small>
                  </span>
                  <textarea
                    aria-label={scratchLabel}
                    defaultValue={scratch.get(draftKey) ?? ''}
                    onChange={({ currentTarget: { value } }) => {
                      if (value) scratch.set(draftKey, value);
                      else scratch.delete(draftKey);
                    }}
                  />
                </label>
                {panel}
              </>
            ) : (
              panel
            )
          }
          changed={changed}
          save={() => void flush()}
          draw={draw}
          tools={ribbon ? ribbon.headerHost : host}
          onFailure={fallback}
        />
      </WordSurface>
    );
    if (!continuous) return surface;
    return (
      <ExamSection.Provider
        key={draftKey}
        value={{ active: page === active, host: commands, finish, zoom, view }}
      >
        <AnswerTableContext.Provider value={page === active ? { session, attach } : null}>
          <PaperSection
            label={prompt.part!.label}
            active={page === active}
            select={() => select(page)}
          >
            {surface}
          </PaperSection>
        </AnswerTableContext.Provider>
      </ExamSection.Provider>
    );
  }

  return (
    <AnswerTableContext.Provider value={{ session, attach }}>
      <div
        className="exam-word-sheet"
        data-review={reviewing ? (replayId ? 'history' : 'solution') : undefined}
        data-answer-grid={!!active.prompt.table || undefined}
        ref={root}
      >
        {!ribbon && (
          <div className="exam-word-bar">
            <div className="exam-word-tools word-ribbon" ref={setHost} />
            <div className="exam-word-actions">{tools}</div>
          </div>
        )}
        {continuous && <div ref={setCommands} className="exam-word-commands" inert={busy} />}
        {error && (
          <p className="exam-word-warning" role="alert">
            {error}
          </p>
        )}
        <div ref={flow} className={continuous ? 'exam-word-flow' : 'exam-word-page'} inert={busy}>
          {continuous ? pages.map(renderPage) : renderPage(active)}
        </div>
        {ribbon && tools && <div className="exam-word-actions">{tools}</div>}
        {footer && <div className="exam-word-footer">{footer}</div>}
      </div>
    </AnswerTableContext.Provider>
  );
}

// Each part retains its own document, edit boundaries and undo stack.
// Fit the canvas to all of its rendered A4 pages so only the whole paper
// scrolls. Begin loading the next editor before its first page comes into view.
function PaperSection({
  label,
  active,
  select,
  children,
}: {
  label: string;
  active: boolean;
  select: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(active);
  const frame = useRef(0);
  // The SDK scrolls its own viewport. Here the viewport is the full document,
  // so keyboard edits must reveal the new line in the outer paper scroller.
  function revealCaret() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => {
        const section = ref.current;
        const flow = section?.parentElement;
        if (!section || !flow || !section.contains(document.activeElement)) return;
        const caret = section
          .querySelector('[data-v2-local-selection-caret]')
          ?.getBoundingClientRect();
        if (!caret?.height) return;
        const bounds = flow.getBoundingClientRect();
        if (caret.bottom > bounds.bottom - 24) flow.scrollTop += caret.bottom - bounds.bottom + 24;
        else if (caret.top < bounds.top + 24) flow.scrollTop += caret.top - bounds.top - 24;
      });
    });
  }
  useLayoutEffect(() => {
    const section = ref.current;
    if (!section || opened) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setOpened(true);
      },
      { root: section.parentElement, rootMargin: '100% 0px' },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [opened]);
  useLayoutEffect(() => {
    const section = ref.current;
    if (!section || !opened) return;
    const input = new AbortController();
    const edited = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-v2-ime-host]'))
        revealCaret();
    };
    for (const type of ['keydown', 'beforeinput', 'paste', 'compositionend'])
      section.addEventListener(type, edited, { capture: true, signal: input.signal });
    const size = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.height) return;
      // The shared page height takes effect immediately during zoom. Only
      // expanded answers and continuations require a per-section override.
      const page = section.querySelector('.superdoc-page');
      if (!page) return;
      const height = Math.ceil(entry.contentRect.height);
      if (height > page.getBoundingClientRect().height + 2)
        section.style.setProperty('--exam-height', height + 'px');
      else section.style.removeProperty('--exam-height');
    });
    const observe = () => {
      const box = section.querySelector('.ts-zoom-box');
      if (!box) return;
      size.observe(box);
      mount.disconnect();
    };
    const mount = new MutationObserver(observe);
    mount.observe(section, { childList: true, subtree: true });
    observe();
    return () => {
      input.abort();
      cancelAnimationFrame(frame.current);
      mount.disconnect();
      size.disconnect();
    };
  }, [opened]);
  return (
    <div
      ref={ref}
      className="exam-word-part"
      data-part={label}
      data-active={active || undefined}
      role="group"
      aria-label={'小问 ' + label}
      onPointerDownCapture={(event) => {
        if (event.button === 0) select();
      }}
      onFocusCapture={select}
      onClickCapture={select}
    >
      {opened ? children : null}
    </div>
  );
}
