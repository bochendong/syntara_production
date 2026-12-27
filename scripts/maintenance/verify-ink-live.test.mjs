import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url, {
  alias: { '@': new URL('../../', import.meta.url).pathname },
});
const { InkLiveSession } = await jiti.import('../../apps/native/src/data/ink-live.ts');
const { InkFeed, InkMirror, isPeerMessage } = await jiti.import(
  '../../apps/native/src/lib/ink-feed.ts',
);
const { inkLive } = await jiti.import('../../lib/server/ink-live.ts');

const stroke = (x, n = 5, extra = {}) => ({
  tool: 'pen',
  pen: 'fountain',
  color: '#3b82d0',
  width: 3,
  points: Array.from({ length: n }, (_, i) => ({ x: x + i, y: 20.5, pressure: 0.5 })),
  ...extra,
});
const over = (mirror, messages) =>
  JSON.parse(JSON.stringify(messages)).map((message) => mirror.apply(message));
const doc = (...pages) => ({
  activePageId: pages.at(-1)[0],
  pages: pages.map(([imageId, strokes, paper]) => ({ imageId, strokes, ...(paper && { paper }) })),
});

test('a mirror follows adding, erasing, undoing and turning pages, sending each stroke once', () => {
  const feed = new InkFeed(1);
  const mirror = new InkMirror();
  const [a, b, c, d] = [stroke(1), stroke(50), stroke(90, 4, { shape: true }), stroke(120)];
  const steps = [
    doc(['p1', [a, b]]),
    doc(['p1', [a, b, c]]),
    doc(['p1', [a, d, c]]),
    doc(['p1', [a, b, c]]),
    doc(['p1', []], ['p2', [b], 'grid']),
    doc(['p2', [b, a], 'dots']),
  ];
  let strokes = 0;
  for (const step of steps) {
    const messages = feed.document(step);
    for (const message of messages) if (message.t === 'strokes') strokes += message.s.length;
    over(mirror, messages);
    assert.deepEqual(mirror.document, step);
  }
  assert.equal(strokes, 4);
});

test('saved A4 answers and notebook sheets share a feed without changing the paper template', () => {
  const feed = new InkFeed(1);
  const mirror = new InkMirror();
  const pen = stroke(10, 1, { points: [{ x: 10, y: 1400, pressure: 0.5 }] });
  const mixed = doc(['answer', [pen], 'grid'], ['note', [], 'lined']);
  mixed.pages[0].size = 'A4';
  const packets = feed.document(mixed);
  assert.ok(packets.every(isPeerMessage));
  assert.equal(packets.at(-1).p[1].length, 4);
  over(mirror, packets);
  assert.deepEqual(mirror.document, mixed);
  const update = doc(['answer', [pen], 'grid'], ['note', [], 'lined']);
  over(mirror, feed.document(update));
  assert.deepEqual(mirror.document, update);
  packets.at(-1).p[0][4] = 'A5';
  assert.equal(isPeerMessage(packets.at(-1)), false);
});

test('the stroke under the pen grows by its new points and is replaced when it becomes a shape', () => {
  const feed = new InkFeed(1);
  const mirror = new InkMirror();
  over(mirror, feed.document(doc(['p1', []])));
  const drawing = stroke(1, 3);
  over(mirror, feed.stroke('p1', drawing));
  drawing.points.push({ x: 9, y: 9, pressure: 1 });
  const [more] = feed.stroke('p1', drawing);
  assert.equal(more.s[5].length, 3);
  over(mirror, [more]);
  assert.deepEqual(mirror.live, { page: 'p1', stroke: drawing });
  assert.deepEqual(feed.stroke('p1', drawing), []);
  const line = { ...drawing, shape: true, points: [drawing.points[0], drawing.points[3]] };
  over(mirror, feed.stroke('p1', line));
  assert.deepEqual(mirror.live.stroke, line);
  over(mirror, feed.document(doc(['p1', [line]])));
  assert.equal(mirror.live, null);
  assert.deepEqual(mirror.document.pages[0].strokes, [line]);
});

test('a missing message is noticed and a new feed replaces everything, ignoring late leftovers', () => {
  const mirror = new InkMirror();
  const first = new InkFeed(1);
  const kept = stroke(1);
  first.document(doc(['p1', [kept]]));
  const late = first.document(doc(['p1', [kept, stroke(9)]]));
  assert.ok(over(mirror, late).includes('lost'));
  const fresh = doc(['p1', [stroke(2)]]);
  over(mirror, new InkFeed(2).document(fresh));
  assert.deepEqual(over(mirror, late).filter(Boolean), []);
  assert.deepEqual(mirror.document, fresh);
});

// Real workspace access check with a disposable, in-memory admin and course.
const db = {
  user: { findUnique: ({ where }) => ({ isActive: where.id !== 'inactive', role: 'ADMIN' }) },
  course: { findUnique: ({ where }) => (where.id === 'missing' ? null : { id: where.id }) },
};
const call = (user, body, ms = 30, signal) =>
  inkLive(
    db,
    user,
    {
      action: 'inkLive',
      accountId: user,
      courseId: 'course',
      note: 'n',
      ...body,
    },
    signal,
    ms,
  );
test('the relay only connects devices of one account and keeps events until they are confirmed', async () => {
  const pad = await call('u1', { op: 'join', name: 'iPad' });
  const mac = await call('u1', { op: 'join', name: 'Mac' });
  const stranger = await call('u2', { op: 'join', name: 'Mac' });
  assert.deepEqual(mac.others, [{ id: pad.device, name: 'iPad' }]);
  assert.deepEqual(stranger.others, []);
  const waiting = call('u1', { op: 'poll', device: mac.device, after: 0 }, 5000);
  await call('u1', {
    op: 'send',
    device: pad.device,
    items: [
      { to: mac.device, message: { t: 'ping', at: 10 } },
      { to: stranger.device, message: { t: 'need' } },
    ],
  });
  const { events } = await waiting;
  assert.deepEqual(events, [{ seq: 1, from: pad.device, message: { t: 'ping', at: 10 } }]);
  // The answer was lost on the way: asking again returns it again.
  assert.deepEqual((await call('u1', { op: 'poll', device: mac.device, after: 0 })).events, events);
  assert.deepEqual((await call('u1', { op: 'poll', device: mac.device, after: 1 })).events, []);
  assert.deepEqual(
    (await call('u2', { op: 'poll', device: stranger.device, after: 0 })).events,
    [],
  );
  // Knowing another account's device id is not enough.
  assert.deepEqual(await call('u2', { op: 'poll', device: mac.device, after: 0 }), { gone: true });

  await call('u1', { op: 'leave', device: pad.device });
  const left = await call('u1', { op: 'poll', device: mac.device, after: 1 });
  assert.deepEqual(left.events.at(-1).message, { t: 'leave' });
  assert.deepEqual(await call('u1', { op: 'poll', device: pad.device }), { gone: true });
});

test('a device that stops reading is told to start over instead of filling the server', async () => {
  const a = await call('u3', { op: 'join', name: 'iPad' });
  const b = await call('u3', { op: 'join', name: 'Mac' });
  const message = { t: 'rtc', offer: 'x'.repeat(32_000) };
  for (let i = 0; i < 260; i++)
    await call('u3', { op: 'send', device: a.device, items: [{ to: b.device, message }] });
  assert.deepEqual(await call('u3', { op: 'poll', device: b.device, after: 0 }), { gone: true });
  assert.deepEqual((await call('u3', { op: 'join', name: 'Mac' })).others, [
    { id: a.device, name: 'iPad' },
  ]);
});

test('malformed requests are refused', async () => {
  await assert.rejects(call('u4', { op: 'join', name: '' }));
  const a = await call('u4', { op: 'join', name: 'iPad' });
  await assert.rejects(call('u4', { op: 'send', device: a.device, items: 'x' }));
  await assert.rejects(call('u4', { op: 'dance', device: a.device }));
});

test('account, course and notebook boundaries are enforced for every command', async () => {
  const join = { op: 'join', name: 'iPad' };
  for (const body of [
    { ...join, accountId: 'another' },
    { ...join, courseId: 'missing' },
  ])
    await assert.rejects(call('u5', body), { status: 403 });
  await assert.rejects(call('inactive', join), { status: 403 });
  const device = (await call('u5', join)).device;
  for (const scope of [{ courseId: 'different' }, { note: 'other' }]) {
    assert.deepEqual((await call('u5', { ...join, ...scope })).others, []);
    assert.deepEqual(await call('u5', { op: 'poll', device, ...scope }), { gone: true });
  }
  await assert.rejects(call('u5', { op: 'leave', device, accountId: 'u6' }), { status: 403 });
  const abort = new AbortController();
  const poll = call('u5', { op: 'poll', device }, 60_000, abort.signal);
  abort.abort();
  assert.deepEqual(await poll, { events: [] });
});

test('invalid packets cannot forge a join or deliver half a batch', async () => {
  const a = await call('u6', { op: 'join', name: 'iPhone' });
  const b = await call('u6', { op: 'join', name: 'Mac' });
  const valid = { to: b.device, message: { t: 'need' } };
  for (const message of [
    { t: 'join', name: 'fake' },
    { t: 'leave' },
    { t: 'pages', e: 1, a: 'p', p: [['p', 0, 0, [-1]]] },
    { t: 'live', e: 1, g: 'p', i: 0, s: ['pen', 1, 0, 0, 0, [1, 2]] },
    { t: 'rtc', offer: 'x'.repeat(33_000) },
    null,
  ]) {
    await assert.rejects(
      call('u6', { op: 'send', device: a.device, items: [valid, { to: b.device, message }] }),
      { status: 400 },
    );
  }
  assert.deepEqual(await call('u6', { op: 'poll', device: b.device }, 0), { events: [] });
});

async function until(predicate) {
  for (let i = 0; i < 800; i++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail('live note did not converge');
}

test('two relay sessions mirror ink, erasing, undo, page changes and reconnect after a lost device', async (t) => {
  const previous = globalThis.window;
  globalThis.window = globalThis;
  let latest;
  let live;
  let writerId;
  let joins = 0;
  const relay = async (body, signal) => {
    const result = await call('u7', body, 1000, signal);
    if (body.op === 'join' && body.name === 'iPad') {
      writerId = result.device;
      joins++;
    }
    return result;
  };
  const writer = new InkLiveSession('room', 'iPad', relay, () => {});
  const reader = new InkLiveSession('room', 'Mac', relay, (state) => {
    latest = state.source;
  });
  t.after(() => {
    writer.close();
    reader.close();
    globalThis.window = previous;
  });
  reader.onStroke((value) => {
    live = value;
  });
  const a = stroke(4);
  const first = doc(['p1', [a], 'lined']);
  writer.publish(first);
  await until(() => latest?.online);
  assert.deepEqual(latest.document, first);
  const drawing = stroke(18);
  writer.stroke('p1', drawing);
  await until(() => live?.stroke.points.length === 5);
  assert.deepEqual(live, { page: 'p1', stroke: drawing });
  writer.publish(doc(['p1', [], 'grid']));
  await until(() => latest?.document.pages[0].paper === 'grid' && !live);
  const second = doc(['p1', [a], 'lined'], ['p2', [drawing], 'dots']);
  second.pages[1].size = 'A4';
  writer.publish(second);
  await until(() => latest?.document.activePageId === 'p2');
  assert.deepEqual(latest.document, second);
  await call('u7', { note: 'room', op: 'leave', device: writerId });
  await until(() => joins >= 2 && latest?.online);
  assert.deepEqual(latest.document, second);
  writer.close();
  await until(() => latest?.online === false);
});

test('direct data channel fragments long strokes and falls back to the relay when closed', async (t) => {
  const previous = globalThis.window;
  const previousRTC = globalThis.RTCPeerConnection;
  globalThis.window = globalThis;
  const peers = [];
  let frames = 0;
  class MockPeer {
    connectionState = 'new';
    constructor() {
      peers.push(this);
    }
    createDataChannel() {
      this.channel = {
        readyState: 'connecting',
        send: (data) => {
          frames++;
          assert.ok(data.length <= 12_001);
          const peer = peers.find((other) => other !== this);
          queueMicrotask(() => peer.channel.onmessage({ data }));
        },
        close: () => {
          if (this.channel.readyState === 'closed') return;
          this.channel.readyState = 'closed';
          this.channel.onclose();
        },
      };
      return this.channel;
    }
    createOffer() {
      return { type: 'offer', sdp: 'offer' };
    }
    createAnswer() {
      return { type: 'answer', sdp: 'answer' };
    }
    setLocalDescription(sdp) {
      this.localDescription = sdp;
    }
    setRemoteDescription({ type }) {
      if (type !== 'answer') return;
      const responder = peers.find((other) => other !== this);
      responder.ondatachannel({ channel: responder.createDataChannel() });
      for (const peer of peers) {
        peer.connectionState = 'connected';
        peer.channel.readyState = 'open';
        peer.channel.onopen();
      }
    }
    close() {
      this.connectionState = 'closed';
    }
  }
  globalThis.RTCPeerConnection = MockPeer;
  const relay = (body, signal) => call('u8', body, 1000, signal);
  let latest;
  const writer = new InkLiveSession('direct', 'iPad', relay, () => {});
  const reader = new InkLiveSession('direct', 'Mac', relay, ({ source }) => {
    latest = source;
  });
  t.after(() => {
    writer.close();
    reader.close();
    globalThis.window = previous;
    globalThis.RTCPeerConnection = previousRTC;
  });
  writer.publish(doc(['page', []]));
  await until(() => latest?.direct);
  frames = 0;
  const long = doc(['page', [stroke(0, 2000)]]);
  writer.publish(long);
  await until(() => latest.document.pages[0].strokes.length > 0);
  assert.ok(frames >= 3);
  assert.deepEqual(latest.document, long);
  for (const peer of peers) peer.channel.close();
  const updated = doc(['page', [stroke(4)], 'blank']);
  writer.publish(updated);
  await until(() => !latest?.direct && latest?.document.pages[0].paper === 'blank');
  assert.deepEqual(latest.document, updated);
});
