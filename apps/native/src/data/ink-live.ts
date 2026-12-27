import type { InkStroke } from './handwriting-draft';
import {
  InkFeed,
  InkMirror,
  isPeerMessage,
  type PeerMessage,
  type InkSignal,
  type LiveDocument,
} from '../lib/ink-feed';

type Message = PeerMessage | { t: 'join'; name: string } | { t: 'leave' };
export type InkRelay = (
  body: Record<string, unknown>,
  signal?: AbortSignal,
) => Promise<{
  gone?: boolean;
  device?: string;
  others?: { id: string; name: string }[];
  events?: { seq: number; from: string; message: Message }[];
}>;
type Peer = {
  id: string;
  name: string;
  mirror: InkMirror;
  feed: InkFeed | null;
  link?: RTCPeerConnection;
  channel?: RTCDataChannel;
  direct: boolean;
  left: boolean;
  /** When it last sent anything. A device that is asleep cannot say goodbye. */
  heard: number;
  delay?: number;
  signals: Promise<void>;
  retry?: number;
  requested?: number;
};
export type InkSource = {
  name: string;
  document: LiveDocument;
  /** False once that device closed the note or dropped off. */
  online: boolean;
  direct: boolean;
  /** Network round trip in ms. */
  delay?: number;
};
export type InkLiveState = { watchers: string[]; source: InkSource | null };

const PING_MS = 2000;
const SILENT_MS = 9000;
const RELINK_MS = 20_000;
const MAX_ITEMS = 400;
const MAX_OUTBOX = 8_000_000;
const FRAME = 12_000;
const MAX_MESSAGE = 1_900_000;

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = window.setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/**
 * One open note shared live between this account's devices. The relay introduces the devices and
 * always works; a direct connection takes over as soon as the network allows one.
 */
export class InkLiveSession {
  private device = '';
  private readonly peers = new Map<string, Peer>();
  private outbox: { to: string; message: PeerMessage; size: number }[] = [];
  private queued = 0;
  private readonly lifetime = new AbortController();
  private sending = false;
  private closed = false;
  private epoch = 0;
  private document: LiveDocument | null = null;
  private authoring = false;
  private source: Peer | null = null;
  private readonly strokeListeners = new Set<(stroke: InkSourceStroke) => void>();
  private present = 0;
  private readonly timer: number;

  constructor(
    private readonly note: string,
    private readonly name: string,
    private readonly relay: InkRelay,
    private readonly onState: (state: InkLiveState) => void,
  ) {
    void this.run();
    this.timer = window.setInterval(() => {
      const present = this.watchers().length + (this.source && !this.silent(this.source) ? 0.5 : 0);
      if (present !== this.present) this.report();
      this.present = present;
      if (!this.source || this.source.left) return;
      this.post(this.source, [{ t: 'ping', at: performance.now() }]);
    }, PING_MS);
  }

  /** Keep the newest version. Nothing leaves this device until it has actually been written on. */
  publish(document: LiveDocument, edited = true) {
    this.document = document;
    if (!edited && !this.authoring) return;
    const first = !this.authoring;
    this.authoring = true;
    if (first) this.report();
    for (const peer of this.peers.values())
      if (peer.feed) this.post(peer, peer.feed.document(document));
      else this.restart(peer);
  }

  stroke(page: string, stroke: InkStroke | null) {
    if (!this.document) return;
    if (!this.authoring) this.publish(this.document);
    for (const peer of this.peers.values())
      if (peer.feed) this.post(peer, peer.feed.stroke(page, stroke));
  }

  /** Strokes under the other pen arrive too often for React, so the canvas listens directly. */
  onStroke(listener: (stroke: InkSourceStroke) => void) {
    this.strokeListeners.add(listener);
    listener(this.source?.mirror.live ?? null);
    return () => {
      this.strokeListeners.delete(listener);
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.lifetime.abort();
    this.outbox = [];
    this.queued = 0;
    this.strokeListeners.clear();
    window.clearInterval(this.timer);
    for (const peer of this.peers.values()) this.unlink(peer);
    this.peers.clear();
    if (this.device) void this.call({ op: 'leave' }).catch(() => {});
  }

  private call(body: Record<string, unknown>) {
    return this.relay(
      { ...body, note: this.note, device: this.device },
      body.op === 'leave' ? undefined : this.lifetime.signal,
    );
  }

  private async run() {
    let backoff = 1000;
    let after = 0;
    while (!this.closed) {
      try {
        if (!this.device) {
          const joined = await this.relay({ op: 'join', note: this.note, name: this.name });
          if (!joined.device) throw new Error('No place in the room');
          this.device = joined.device;
          after = 0;
          if (this.closed) return void this.call({ op: 'leave' }).catch(() => {});
          for (const other of joined.others ?? []) this.meet(other.id, other.name);
          this.report();
        }
        const { gone, events = [] } = await this.call({ op: 'poll', after });
        if (this.closed) return;
        if (gone) {
          this.forget();
          await pause(backoff, this.lifetime.signal);
          backoff = Math.min(30_000, backoff * 2);
          continue;
        }
        backoff = 1000;
        for (const event of events) {
          if (event.seq <= after) continue;
          after = event.seq;
          this.receive(event.from, event.message);
        }
      } catch {
        // Direct links keep working while the relay cannot be reached.
        await pause(backoff, this.lifetime.signal);
        backoff = Math.min(30_000, backoff * 2);
      }
    }
  }

  private forget() {
    this.device = '';
    this.outbox = [];
    this.queued = 0;
    for (const peer of this.peers.values()) this.drop(peer);
  }

  private meet(id: string, name: string) {
    const peer: Peer = {
      id,
      name,
      mirror: new InkMirror(),
      feed: null,
      direct: false,
      left: false,
      heard: performance.now(),
      signals: Promise.resolve(),
    };
    this.peers.set(id, peer);
    if (this.authoring) this.restart(peer);
    return peer;
  }

  private drop(peer: Peer) {
    peer.left = true;
    peer.feed = null;
    this.unlink(peer);
    this.peers.delete(peer.id);
    this.report();
  }

  private restart(peer: Peer) {
    if (!this.document || peer.left) return;
    peer.feed = new InkFeed(++this.epoch);
    this.post(peer, peer.feed.document(this.document));
  }

  private receive(from: string, message: Message) {
    if (message.t === 'join') {
      this.offer(this.meet(from, message.name));
      this.report();
      return;
    }
    const peer = this.peers.get(from);
    if (peer) this.handle(peer, message);
  }

  private silent(peer: Peer) {
    return performance.now() - peer.heard > SILENT_MS;
  }

  private handle(peer: Peer, message: Message) {
    const back = this.silent(peer);
    if (message.t !== 'leave') peer.heard = performance.now();
    if (back && peer === this.source) this.report();
    switch (message.t) {
      case 'leave':
        this.drop(peer);
        return;
      case 'need':
        if (this.authoring) this.restart(peer);
        return;
      case 'ping':
        this.post(peer, [{ t: 'pong', at: message.at }]);
        return;
      case 'pong':
        peer.delay = Math.round(performance.now() - message.at);
        if (peer === this.source) this.report();
        return;
      case 'rtc':
        peer.signals = peer.signals.then(() => this.signal(peer, message)).catch(() => {});
        return;
      case 'strokes':
      case 'pages':
      case 'live':
      case 'still': {
        const changed = peer.mirror.apply(message);
        if (changed === 'lost') {
          const now = performance.now();
          if (peer.requested === undefined || now - peer.requested > 2000) {
            peer.requested = now;
            this.post(peer, [{ t: 'need' }]);
          }
        } else if (changed) {
          if (peer.mirror.document && this.source !== peer) {
            this.source = peer;
            this.report();
          }
          if (peer !== this.source) return;
          if (changed === 'document') this.report();
          for (const listener of this.strokeListeners) listener(peer.mirror.live);
        }
      }
    }
  }

  private post(peer: Peer, messages: PeerMessage[]) {
    if (!messages.length || this.closed || peer.left || !this.device) return;
    const channel = peer.channel;
    if (peer.direct && channel?.readyState === 'open') {
      try {
        for (const message of messages) {
          const raw = JSON.stringify(message);
          // Ordered data channels have different maximum message sizes on iOS
          // and desktop. A long continuous pen stroke can exceed both limits.
          for (let at = 0; at < raw.length; at += FRAME) {
            channel.send((at + FRAME < raw.length ? '+' : '=') + raw.slice(at, at + FRAME));
          }
        }
        return;
      } catch {
        // Restart from the authoritative local draft over the relay.
        this.unlink(peer);
        if (this.authoring) this.restart(peer);
        this.post(peer, [{ t: 'need' }]);
        return;
      }
    }
    for (const message of messages) {
      const size = new TextEncoder().encode(JSON.stringify(message)).length + 128;
      if (size > MAX_MESSAGE || this.queued + size > MAX_OUTBOX || this.outbox.length >= 4096) {
        // Leave rather than queue unbounded stale events on an offline device.
        void this.call({ op: 'leave' }).catch(() => {});
        this.forget();
        return;
      }
      this.outbox.push({ to: peer.id, message, size });
      this.queued += size;
    }
    void this.flush();
  }

  /** One request at a time keeps the order; whatever is written meanwhile goes in the next one. */
  private async flush() {
    if (this.sending) return;
    this.sending = true;
    let backoff = 500;
    while (this.outbox.length && this.device && !this.closed) {
      const items = [];
      let bytes = 0;
      for (const { size, to, message } of this.outbox) {
        if (items.length >= MAX_ITEMS || (items.length && bytes + size > 500_000)) break;
        items.push({ to, message });
        bytes += size;
      }
      const device = this.device;
      try {
        const { gone } = await this.call({ op: 'send', items });
        if (device !== this.device || this.closed) continue;
        if (gone) break;
        this.outbox.splice(0, items.length);
        this.queued -= bytes;
        backoff = 500;
      } catch {
        await pause(backoff, this.lifetime.signal);
        backoff = Math.min(10_000, backoff * 2);
      }
    }
    this.sending = false;
  }

  private link(peer: Peer) {
    this.unlink(peer);
    const link = new RTCPeerConnection();
    peer.link = link;
    link.onicecandidate = ({ candidate }) => {
      if (candidate?.candidate && link === peer.link)
        this.post(peer, [{ t: 'rtc', candidate: candidate.toJSON() }]);
    };
    link.onconnectionstatechange = () => this.settle(peer, link);
    link.ondatachannel = ({ channel }) => this.attach(peer, link, channel);
    return link;
  }

  private attach(peer: Peer, link: RTCPeerConnection, channel: RTCDataChannel) {
    peer.channel = channel;
    channel.onopen = () => this.settle(peer, link);
    channel.onclose = () => this.settle(peer, link);
    let pending = '';
    channel.onmessage = ({ data }) => {
      if (peer.link !== link || peer.channel !== channel || typeof data !== 'string') return;
      if (data.length > FRAME + 1 || pending.length + data.length > MAX_MESSAGE + 1) {
        pending = '';
        channel.close();
        return;
      }
      pending += data.slice(1);
      if (data.startsWith('+')) return;
      const raw = pending;
      pending = '';
      try {
        const message = JSON.parse(raw);
        if (isPeerMessage(message) && message.t !== 'rtc') this.handle(peer, message);
      } catch {
        // A malformed packet must not interrupt local note editing.
        this.post(peer, [{ t: 'need' }]);
      }
    };
  }

  /** Switching between direct and relay starts a fresh feed, so nothing is missed or repeated. */
  private settle(peer: Peer, link: RTCPeerConnection) {
    if (peer.link !== link) return;
    const direct = peer.channel?.readyState === 'open' && link.connectionState === 'connected';
    if (direct !== peer.direct) {
      peer.direct = direct;
      peer.delay = undefined;
      if (!direct && peer.left) return this.drop(peer);
      if (this.authoring) this.restart(peer);
      this.report();
    }
    const ended =
      link.connectionState === 'failed' ||
      link.connectionState === 'closed' ||
      peer.channel?.readyState === 'closed';
    if (ended && peer.retry !== undefined) {
      window.clearTimeout(peer.retry);
      peer.retry = window.setTimeout(() => this.offer(peer), RELINK_MS);
    }
  }

  private offer(peer: Peer) {
    if (typeof RTCPeerConnection === 'undefined' || !this.peers.has(peer.id)) return;
    peer.retry = 0;
    peer.signals = peer.signals
      .then(async () => {
        if (this.closed || peer.left) return;
        const link = this.link(peer);
        this.attach(peer, link, link.createDataChannel('ink'));
        await link.setLocalDescription(await link.createOffer());
        if (peer.link === link) this.post(peer, [{ t: 'rtc', offer: link.localDescription!.sdp }]);
      })
      .catch(() => {});
  }

  private async signal(peer: Peer, message: InkSignal) {
    if (this.closed || peer.left || typeof RTCPeerConnection === 'undefined') return;
    if ('offer' in message) {
      const { offer } = message;
      const link = this.link(peer);
      await link.setRemoteDescription({ type: 'offer', sdp: offer });
      await link.setLocalDescription(await link.createAnswer());
      if (peer.link === link) this.post(peer, [{ t: 'rtc', answer: link.localDescription!.sdp }]);
    } else if ('answer' in message)
      await peer.link?.setRemoteDescription({ type: 'answer', sdp: message.answer });
    else await peer.link?.addIceCandidate(message.candidate);
  }

  private unlink(peer: Peer) {
    window.clearTimeout(peer.retry);
    const { link, channel } = peer;
    peer.link = undefined;
    peer.channel = undefined;
    peer.direct = false;
    channel?.close();
    link?.close();
  }

  /** Every device showing this one's ink pings it, so a silent one is no longer watching. */
  private watchers() {
    if (!this.authoring) return [];
    const present = [...this.peers.values()].filter((peer) => !this.silent(peer));
    return [...new Set(present.map((peer) => peer.name))];
  }

  private report() {
    if (this.closed) return;
    const { source } = this;
    this.onState({
      watchers: this.watchers(),
      source: source?.mirror.document
        ? {
            name: source.name,
            document: source.mirror.document,
            online: !source.left && !this.silent(source),
            direct: source.direct,
            delay: source.delay,
          }
        : null,
    });
  }
}
type InkSourceStroke = InkMirror['live'];
