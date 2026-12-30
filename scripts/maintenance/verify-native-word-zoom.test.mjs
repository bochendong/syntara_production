import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindWordZoom } from '../../apps/native/src/components/word-zoom.ts';

function setup(t, reader = false, exam = false) {
  let frame;
  const values = [];
  const canvas = new EventTarget();
  const host = reader ? canvas : { contains: () => true };
  Object.assign(host, { scrollLeft: 0, scrollTop: 200 });
  const getZoom = () => values.at(-1) ?? 100;
  const page = {
    parentElement: host,
    dataset: { pageIndex: '0' },
    getBoundingClientRect() {
      const height = 10 * getZoom();
      const scroller = paper ?? host;
      const top = -scroller.scrollTop;
      return {
        top,
        left: 80 - scroller.scrollLeft,
        width: height * 0.8,
        height,
        bottom: top + height,
      };
    },
  };
  canvas.querySelectorAll = () => [page];
  canvas.querySelector = (selector) =>
    selector === '.wl-pages' ? page : selector === '.superdoc__sub-document' ? host : null;
  canvas.contains = (target) => target === canvas;
  const paper = exam ? { scrollTop: 200, scrollLeft: 0, contains: () => true } : null;
  canvas.closest = (selector) => (selector.startsWith('.exam-word-') ? paper : null);
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  globalThis.getComputedStyle = () => ({ overflowY: 'auto' });
  globalThis.requestAnimationFrame = (fn) => {
    assert.equal(frame, undefined);
    frame = fn;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {
    frame = undefined;
  };
  const stop = bindWordZoom(canvas, { getZoom, setZoom: (n) => values.push(n) }, reader);
  t.after(() => {
    stop();
    delete globalThis.getComputedStyle;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  function flush() {
    for (let i = 0; frame && i < 6; i++) {
      const fn = frame;
      frame = undefined;
      fn();
    }
    assert.equal(frame, undefined);
  }
  function send(type, props) {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function wheel(deltaY, ctrlKey = true) {
    return send('wheel', { deltaY, ctrlKey, clientX: 280, clientY: 200 });
  }
  return { canvas, values, host, paper, flush, send, wheel, stop };
}

test('exam gestures use the paper scroller and allow a 10% overview', (t) => {
  const { paper, host, wheel, flush, values } = setup(t, false, true);
  wheel(-Math.log(2) / 0.006);
  flush();
  assert.equal(paper.scrollTop, 600);
  assert.equal(host.scrollTop, 200);
  wheel(600);
  flush();
  assert.equal(values.at(-1), 10);
  wheel(-5);
  flush();
  assert.ok(values.at(-1) > 10 && values.at(-1) < 11);
});

test('an overview pinch follows the closest part even across a gutter', (t) => {
  const { canvas, wheel, values, flush } = setup(t, false, true);
  canvas.scrollTop = canvas.scrollLeft = 0;
  canvas.contains = () => true;
  canvas.closest = (selector) => (selector.startsWith('.exam-word-') ? canvas : null);
  canvas.querySelectorAll = () =>
    [0, 1].map((column) => ({
      dataset: { pageIndex: '0' },
      closest: () => canvas,
      getBoundingClientRect() {
        const size = (values.at(-1) ?? 100) * 2.6;
        const top = -canvas.scrollTop;
        const left = column * (size + 30) - canvas.scrollLeft;
        return { left, top, bottom: top + size, width: size, height: size };
      },
    }));
  // x=280 is 10px to the left of the second page and 20px past the first.
  wheel(-Math.log(2) / 0.006);
  flush();
  assert.equal(canvas.scrollLeft, 250);
  assert.equal(canvas.scrollTop, 200);
});

test('a bank pinch and Ctrl+wheel follow the same sheet as rows reflow', (t) => {
  const { canvas, send, wheel, values, flush } = setup(t, true);
  canvas.closest = (selector) => (selector === '.wl-bank' ? canvas : null);
  const sheets = Array.from({ length: 6 }, (_, i) => ({
    getBoundingClientRect() {
      const scale = (values.at(-1) ?? 100) / 100;
      const width = 520 * scale,
        height = 720 * scale;
      const columns = scale <= 0.5 ? 2 : 1;
      const left = (i % columns) * (width + 30) - canvas.scrollLeft;
      const top = Math.floor(i / columns) * (height + 30) - canvas.scrollTop;
      return { left, top, bottom: top + height, width, height };
    },
  }));
  canvas.querySelectorAll = (selector) => (selector === '.word-ink-sheet' ? sheets : []);
  // The midpoint is 400px into page four. It moves from row four to row two.
  canvas.scrollTop = 3 * 750 + 200;
  const touch = (clientX) => ({ target: canvas, clientX, clientY: 200 });
  send('touchstart', { touches: [touch(180), touch(380)] });
  send('touchmove', { touches: [touch(230), touch(330)] });
  send('touchend');
  flush();
  assert.deepEqual(values, [50]);
  assert.equal(canvas.scrollTop, 390);
  // At 50% both columns fit, so horizontal scroll is clamped to zero.
  // x=280 in the gutter is 10px from page four and 20px from page three.
  canvas.scrollLeft = 0;
  wheel(-Math.log(2) / 0.01);
  flush();
  assert.equal(canvas.scrollTop, 3 * 750 + 200);
});

test('a bank without ink sheets falls back to the reader page container', (t) => {
  const { canvas, wheel, flush } = setup(t, true);
  canvas.closest = (selector) => (selector === '.wl-bank' ? canvas : null);
  canvas.querySelectorAll = () => [];
  wheel(-Math.log(2) / 0.01);
  flush();
  assert.equal(canvas.scrollTop, 600);
  assert.equal(canvas.scrollLeft, 200);
});

test('ordinary scroll, single touch and the equation editor leave the zoom untouched', (t) => {
  const { canvas, send, wheel, flush, values } = setup(t);
  assert.equal(wheel(50, false), false);
  assert.equal(send('touchmove', { touches: [{ target: canvas }] }), false);
  canvas.closest = () => canvas;
  assert.equal(wheel(30), false);
  flush();
  assert.deepEqual(values, []);
});

for (const reader of [false, true]) {
  test(`two fingers pan without zoom in ${reader ? 'a handout' : 'Word'}`, (t) => {
    const { canvas, send, host, values } = setup(t, reader);
    const touches = (clientY) =>
      [200, 320].map((clientX) => ({ clientX, clientY, target: canvas }));
    send('touchstart', { touches: touches(350) });
    send('touchmove', { touches: touches(280) });
    assert.equal(host.scrollTop, 270);
    send('touchend');
    assert.equal(
      send('touchstart', {
        touches: [{ ...touches(320)[0], touchType: 'stylus' }, touches(320)[1]],
      }),
      false,
    );
    assert.deepEqual(values, []);
  });
}

test('Pencil never pans the paper or the gutter and a palm cannot initiate zoom', (t) => {
  const { canvas, send, host, values } = setup(t);
  const query = canvas.querySelector;
  canvas.querySelector = (selector) =>
    selector === '.paper-region[data-pen]' ? {} : query(selector);
  const pen = { pointerType: 'pen', pointerId: 3, isPrimary: true, button: 0, clientY: 300 };
  const finger = { target: canvas, clientX: 100, clientY: 200 };
  const stylus = { ...finger, clientX: 200, touchType: 'stylus' };
  assert.equal(send('pointerdown', pen), false);
  assert.equal(send('touchstart', { touches: [stylus] }), true);
  assert.equal(send('pointermove', { ...pen, clientY: 130 }), false);
  assert.equal(send('touchmove', { touches: [finger, stylus] }), true);
  send('gesturestart', { scale: 1 });
  send('gesturechange', { scale: 2 });
  send('gestureend');
  send('pointerup', pen);
  assert.equal(send('touchmove', { touches: [finger] }), false);
  assert.equal(host.scrollTop, 200);
  assert.deepEqual(values, []);
});

test('trackpad events batch into one zoom and keep the same page point under the pointer', (t) => {
  const { wheel, values, host, flush } = setup(t);
  assert.equal(wheel(-50 * Math.log(2)), true);
  wheel(-50 * Math.log(2));
  assert.equal(values.length, 0);
  flush();
  assert.equal(values.length, 1);
  assert.ok(Math.abs(values[0] - 200) < 0.001);
  assert.ok(Math.abs(host.scrollTop - 600) < 0.001);
  assert.ok(Math.abs(host.scrollLeft - 200) < 0.001);
});

test('WebKit cumulative scales over the gutter do not double-count wheel events', (t) => {
  const { send, wheel, flush, host, values } = setup(t);
  send('gesturestart', { scale: 1 });
  for (const scale of [1.25, 1.5]) {
    assert.equal(send('gesturechange', { scale, clientX: 30, clientY: 200 }), true);
    assert.equal(wheel(-20), true);
    flush();
  }
  send('gestureend');
  assert.deepEqual(values, [125, 150]);
  assert.equal(host.scrollTop, 400);
});

test('two contacts take precedence over duplicate WebKit events and reset on release', (t) => {
  const { canvas, send, flush, values } = setup(t);
  const touches = (distance) =>
    [200, 200 + distance].map((clientX) => ({ clientX, clientY: 200, target: canvas }));
  send('gesturestart', { scale: 1 });
  assert.equal(send('touchstart', { touches: touches(100) }), true);
  send('gesturechange', { scale: 0.5 });
  send('touchmove', { touches: touches(50) });
  send('touchend');
  send('gestureend');
  flush();
  assert.deepEqual(values, [50]);
});

test('zoom is bounded and changing document tabs cancels pending work', (t) => {
  const { wheel, flush, stop, values } = setup(t);
  wheel(-500);
  flush();
  wheel(500);
  flush();
  wheel(-80);
  stop();
  assert.equal(wheel(-80), false);
  flush();
  assert.deepEqual(values, [300, 25]);
});

test('handout pinch holds the ink point under the midpoint while a single finger scrolls', (t) => {
  const { canvas, send, flush, values } = setup(t, true);
  const touch = (clientX) => ({ target: canvas, clientX, clientY: 200 });
  assert.equal(send('touchstart', { touches: [touch(230)] }), false);
  assert.equal(send('touchstart', { touches: [touch(230), touch(330)] }), true);
  assert.equal(send('touchmove', { touches: [touch(180), touch(380)] }), true);
  flush();
  assert.deepEqual(values, [200]);
  assert.equal(canvas.scrollLeft, 200);
  assert.equal(canvas.scrollTop, 600);
  send('touchend');
  assert.equal(send('touchmove', { touches: [touch(180)] }), false);
});
