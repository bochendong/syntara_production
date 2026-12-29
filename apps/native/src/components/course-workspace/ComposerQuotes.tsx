import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Quote, X } from 'lucide-react';
import { COURSE_DRAFT_LIMIT, quotePrefix, type ChatQuote } from '../../lib/chat-quote';
import { useChatPane } from '../ChatDesk';
import './composer-quotes.css';

export function selectedQuote(name: string, text: string): ChatQuote {
  const selection = window.getSelection();
  const box =
    selection?.rangeCount && !selection.isCollapsed
      ? selection.getRangeAt(0).getBoundingClientRect()
      : undefined;
  const origin = box?.width
    ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    : undefined;
  return { id: crypto.randomUUID(), name, text, origin };
}

export function useQuotedDraft(
  initialDraft: string,
  textarea: RefObject<HTMLTextAreaElement | null>,
  setError: (message: string) => void,
) {
  const pane = useChatPane();
  const [input, setInput] = useState(initialDraft);
  const [quotes, setQuotes] = useState<ChatQuote[]>([]);
  const prefix = quotePrefix(quotes);
  const draft = prefix + input;
  const setDraft = useCallback((text: string) => {
    setInput(text);
    setQuotes([]);
  }, []);
  const addQuote = useCallback(
    (quote: ChatQuote) => {
      if (draft.length + quotePrefix([quote]).length > COURSE_DRAFT_LIMIT) return false;
      setQuotes((current) => [...current, quote]);
      return true;
    },
    [draft.length],
  );

  // Consume a cross-pane delivery once, before the new composer is painted.
  const incoming = pane?.visible ? pane.quote : undefined;
  if (incoming && !quotes.includes(incoming)) addQuote(incoming);
  useLayoutEffect(() => {
    if (!pane || !incoming) return;
    if (!quotes.includes(incoming)) setError('引用超过 4000 字，请缩短草稿。');
    pane.clearQuote(incoming);
  }, [incoming, pane, quotes, setError]);

  const cards = quotes.length ? (
    <div className="composer-quotes" aria-label="已引用的资料" role="group">
      {quotes.map((quote, index) => (
        <QuoteCard
          key={quote.id}
          quote={quote}
          textarea={textarea}
          edit={() => {
            setDraft(draft);
            const start = quotePrefix(quotes.slice(0, index)).length;
            textarea.current?.focus({ preventScroll: true });
            requestAnimationFrame(() =>
              textarea.current?.setSelectionRange(start, start + quotePrefix([quote]).length - 2),
            );
          }}
          remove={() => {
            setQuotes((current) => current.filter((item) => item !== quote));
            textarea.current?.focus({ preventScroll: true });
          }}
        />
      ))}
    </div>
  ) : null;
  return {
    draft,
    setDraft,
    input,
    setInput,
    addQuote,
    cards,
    maxLength: COURSE_DRAFT_LIMIT - prefix.length,
  };
}

function QuoteCard({
  quote,
  textarea,
  remove,
  edit,
}: {
  quote: ChatQuote;
  textarea: RefObject<HTMLTextAreaElement | null>;
  remove: () => void;
  edit: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    textarea.current?.focus({ preventScroll: true });
    const row = card.parentElement!;
    row.scrollLeft = row.scrollWidth;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !card.animate) return;
    const box = card.getBoundingClientRect();
    const from = quote.origin;
    if (!from || !box.width) {
      const appear = card.animate(
        [
          { opacity: 0.3, transform: 'translateY(-6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 180 },
      );
      return () => appear.cancel();
    }
    // The document and composer are clipped by separate scroll containers.
    const flight = card.cloneNode(true) as HTMLElement;
    flight.inert = true;
    flight.setAttribute('aria-hidden', 'true');
    Object.assign(flight.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: 1000,
      left: box.left + 'px',
      top: box.top + 'px',
      width: box.width + 'px',
    });
    document.body.append(flight);
    const dx = from.x - box.left - box.width / 2;
    const dy = from.y - box.top - box.height / 2;
    const travel = flight.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(.68)`, opacity: 0.5 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 350, easing: 'cubic-bezier(.22,.72,.2,1)' },
    );
    const reveal = card.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: 240,
      duration: 110,
      fill: 'backwards',
    });
    travel.onfinish = () => flight.remove();
    return () => {
      travel.cancel();
      reveal.cancel();
      flight.remove();
    };
  }, [quote, textarea]);
  return (
    <div ref={ref} className="composer-quote">
      <button
        type="button"
        onClick={edit}
        title="展开为可编辑的引用文字"
        aria-label={'编辑引用 · ' + quote.name}
      >
        <Quote size={16} aria-hidden />
        <span>
          <strong>{quote.name}</strong>
          <span>{quote.text}</span>
        </span>
      </button>
      <button type="button" onClick={remove} aria-label={'移除引用 · ' + quote.name}>
        <X size={15} aria-hidden />
      </button>
    </div>
  );
}
