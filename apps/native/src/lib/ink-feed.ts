import type {
  HandwritingDocument,
  HandwritingPage,
  InkPaper,
  InkStroke,
} from '../data/handwriting-draft';

/**
 * The live handwriting wire format. A writer keeps one feed per watching device and sends only
 * what that device does not have yet: finished strokes once, page order when it changes, and the
 * newest few points of the stroke under the pen.
 */
export type LiveDocument = HandwritingDocument & { activePageId: string };
type StrokeWire = [
  tool: InkStroke['tool'],
  width: number,
  color: string | 0,
  pen: InkStroke['pen'] | 0,
  shape: 0 | 1,
  points: number[],
];
// Ordinary notebook pages keep the original four fields. A saved answer also carries its size.
type PageWire = [id: string, paper: InkPaper | 0, keep: number, strokes: number[], size?: 'A4'];
export type InkMessage =
  | { t: 'strokes'; e: number; s: [number, StrokeWire][] }
  | { t: 'pages'; e: number; a: string; p: PageWire[] }
  | { t: 'live'; e: number; g: string; i: number; s: StrokeWire }
  | { t: 'still'; e: number };

/** Keeps a message well under the size every browser accepts on a data channel. */
const CHUNK_NUMBERS = 6000;

const flat = (points: InkStroke['points'], from = 0) => {
  const out: number[] = [];
  for (let i = from; i < points.length; i++) {
    const { x, y, pressure } = points[i];
    out.push(Math.round(x * 10), Math.round(y * 10), Math.round(pressure * 100));
  }
  return out;
};
const toWire = (stroke: InkStroke, from = 0): StrokeWire => [
  stroke.tool,
  stroke.width,
  stroke.color ?? 0,
  stroke.pen ?? 0,
  stroke.shape ? 1 : 0,
  flat(stroke.points, from),
];
const pointsOf = (numbers: number[]) => {
  const points: InkStroke['points'] = [];
  for (let i = 0; i + 2 < numbers.length; i += 3)
    points.push({ x: numbers[i] / 10, y: numbers[i + 1] / 10, pressure: numbers[i + 2] / 100 });
  return points;
};
const fromWire = ([tool, width, color, pen, shape, points]: StrokeWire): InkStroke => ({
  tool,
  width,
  ...(color && { color }),
  ...(pen && { pen }),
  ...(shape && { shape: true as const }),
  points: pointsOf(points),
});

/** Strokes are replaced rather than edited, so each object can keep one number for its lifetime. */
const numbers = new WeakMap<InkStroke, number>();
let lastNumber = 0;
const numberOf = (stroke: InkStroke) => {
  let number = numbers.get(stroke);
  if (!number) numbers.set(stroke, (number = ++lastNumber));
  return number;
};

export class InkFeed {
  private sent = new Set<number>();
  private pages = new Map<string, InkStroke[]>();
  private live: { points: InkStroke['points']; count: number } | null = null;

  /** A higher epoch tells the other side to forget everything it had from this device. */
  constructor(private readonly epoch: number) {}

  document({ pages, activePageId }: LiveDocument): InkMessage[] {
    const messages: InkMessage[] = [];
    let batch: [number, StrokeWire][] = [];
    let size = 0;
    const flush = () => {
      if (batch.length) messages.push({ t: 'strokes', e: this.epoch, s: batch });
      batch = [];
      size = 0;
    };
    const wire = pages.map(({ imageId, strokes, paper, size: pageSize }): PageWire => {
      const known = this.pages.get(imageId) ?? [];
      let keep = 0;
      while (keep < known.length && known[keep] === strokes[keep]) keep++;
      const rest = strokes.slice(keep);
      for (const stroke of rest) {
        const number = numberOf(stroke);
        if (this.sent.has(number)) continue;
        this.sent.add(number);
        const cost = 15 + stroke.points.length * 3;
        if (size + cost > CHUNK_NUMBERS) flush();
        batch.push([number, toWire(stroke)]);
        size += cost;
      }
      const row: PageWire = [imageId, paper ?? 0, keep, rest.map(numberOf)];
      if (pageSize) row.push(pageSize);
      return row;
    });
    flush();
    this.pages = new Map(pages.map((page) => [page.imageId, page.strokes]));
    this.live = null;
    messages.push({ t: 'pages', e: this.epoch, a: activePageId, p: wire });
    return messages;
  }

  /** Points are appended while drawing; a tidied shape replaces them and is sent whole. */
  stroke(page: string, stroke: InkStroke | null): InkMessage[] {
    if (!stroke) {
      if (!this.live) return [];
      this.live = null;
      return [{ t: 'still', e: this.epoch }];
    }
    const from = this.live?.points === stroke.points ? this.live.count : 0;
    if (from && from === stroke.points.length) return [];
    this.live = { points: stroke.points, count: stroke.points.length };
    return [{ t: 'live', e: this.epoch, g: page, i: from, s: toWire(stroke, from) }];
  }
}

/** What another device is showing, rebuilt from its feed. */
export class InkMirror {
  document: LiveDocument | null = null;
  live: { page: string; stroke: InkStroke } | null = null;
  private epoch = 0;
  private pointCount = 0;
  private strokes = new Map<number, InkStroke>();

  /** Returns what changed, or 'lost' when the feed no longer adds up and must start over. */
  apply(message: InkMessage): 'document' | 'live' | 'lost' | null {
    if (message.e < this.epoch) return null;
    if (message.e > this.epoch) {
      this.epoch = message.e;
      this.strokes.clear();
      this.pointCount = 0;
      this.document = null;
      this.live = null;
    }
    if (message.t === 'strokes') {
      for (const [number, stroke] of message.s) {
        if (this.strokes.has(number)) continue;
        this.pointCount += stroke[5].length / 3;
        // Undo can refer to earlier strokes. Request a fresh snapshot after
        // enough edits to bound how much unused history one device retains.
        if (this.pointCount > 1_000_000 || this.strokes.size >= 100_000) return 'lost';
        this.strokes.set(number, fromWire(stroke));
      }
      return null;
    }
    if (message.t === 'still') {
      this.live = null;
      return 'live';
    }
    if (message.t === 'live') {
      const { g: page, i: from, s } = message;
      const known = this.live?.page === page ? this.live.stroke.points : [];
      if (from > known.length || from + s[5].length / 3 > 100_000) return 'lost';
      const stroke = fromWire(s);
      stroke.points = [...known.slice(0, from), ...stroke.points];
      if (!stroke.points.length) return null;
      this.live = { page, stroke };
      return 'live';
    }
    const before = new Map(this.document?.pages.map((page) => [page.imageId, page]));
    const pages: HandwritingPage[] = [];
    let count = 0;
    for (const [imageId, paper, keep, added, size] of message.p) {
      count += keep + added.length;
      if (count > 100_000) return 'lost';
      const old = before.get(imageId);
      if (keep > (old?.strokes.length ?? 0)) return 'lost';
      if (
        old &&
        !added.length &&
        keep === old.strokes.length &&
        (old.paper ?? 0) === paper &&
        old.size === size
      ) {
        pages.push(old);
        continue;
      }
      const strokes = old?.strokes.slice(0, keep) ?? [];
      for (const number of added) {
        const stroke = this.strokes.get(number);
        if (!stroke) return 'lost';
        strokes.push(stroke);
      }
      pages.push({ imageId, strokes, ...(paper && { paper }), ...(size && { size }) });
    }
    if (!pages.length) return 'lost';
    this.document = {
      pages,
      activePageId: pages.some((page) => page.imageId === message.a) ? message.a : pages[0].imageId,
    };
    this.live = null;
    return 'document';
  }
}

export type InkSignal =
  | { t: 'rtc'; offer: string }
  | { t: 'rtc'; answer: string }
  | { t: 'rtc'; candidate: RTCIceCandidateInit };

export type PeerMessage =
  | InkMessage
  | InkSignal
  | { t: 'need' }
  | { t: 'ping' | 'pong'; at: number };

const uint = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const label = (v: unknown, max = 400) => typeof v === 'string' && v.length > 0 && v.length <= max;
const wireStroke = (s: unknown) => {
  if (!Array.isArray(s) || s.length !== 6) return false;
  const [tool, width, color, pen, shape, pts] = s;
  return (
    ['pen', 'eraser', 'highlighter'].includes(tool) &&
    typeof width === 'number' &&
    width > 0 &&
    width <= 200 &&
    (color === 0 || (typeof color === 'string' && /^#[a-f\d]{6}$/i.test(color))) &&
    [0, 'fountain', 'ball', 'pencil'].includes(pen) &&
    (shape === 0 || shape === 1) &&
    Array.isArray(pts) &&
    pts.length > 0 &&
    pts.length <= 300_000 &&
    pts.length % 3 === 0 &&
    pts.every(
      (v, i) =>
        Number.isSafeInteger(v) && (i % 3 === 2 ? v >= 0 && v <= 100 : Math.abs(v) <= 30_000),
    )
  );
};

// RTC peers and the relay share the same boundary. Only the server can announce
// membership changes, so a data message cannot impersonate a join or departure.
export function isPeerMessage(input: unknown): input is PeerMessage {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const m = input as Record<string, unknown>;
  switch (m.t) {
    case 'need':
      return true;
    case 'ping':
    case 'pong':
      return typeof m.at === 'number' && Number.isFinite(m.at);
    case 'rtc': {
      if (Object.keys(m).length !== 2) return false;
      const c = m.candidate;
      return (
        label(m.offer, 32_768) ||
        label(m.answer, 32_768) ||
        (!!c && typeof c === 'object' && 'candidate' in c && label(c.candidate, 4096))
      );
    }
  }
  if (!uint(m.e) || m.e === 0) return false;
  switch (m.t) {
    case 'still':
      return true;
    case 'live':
      return label(m.g) && uint(m.i) && m.i <= 100_000 && wireStroke(m.s);
    case 'strokes':
      return (
        Array.isArray(m.s) &&
        m.s.length > 0 &&
        m.s.length <= 2048 &&
        m.s.every(
          (entry) =>
            Array.isArray(entry) && entry.length === 2 && uint(entry[0]) && wireStroke(entry[1]),
        )
      );
    case 'pages': {
      if (!label(m.a) || !Array.isArray(m.p) || !m.p.length || m.p.length > 4096) return false;
      const ids = new Set<string>();
      for (const page of m.p) {
        if (!Array.isArray(page) || (page.length !== 4 && !(page.length === 5 && page[4] === 'A4')))
          return false;
        const [id, paper, keep, added] = page;
        if (
          !label(id) ||
          ids.has(id) ||
          ![0, 'lined', 'grid', 'dots', 'blank'].includes(paper) ||
          !uint(keep) ||
          !Array.isArray(added) ||
          keep + added.length > 100_000 ||
          !added.every(uint)
        )
          return false;
        ids.add(id);
      }
      return ids.has(String(m.a));
    }
    default:
      return false;
  }
}
