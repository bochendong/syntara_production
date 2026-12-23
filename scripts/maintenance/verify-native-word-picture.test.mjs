import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paintWordPictures,
  splitAtPicture,
  cropSize,
  cropBackground,
  uncropped,
  turn,
  localDelta,
  resized,
} from '../../apps/native/src/components/word-picture.ts';
import { fitPicture } from '../../apps/native/src/components/word-insert.ts';

test('Word images fit body, narrow cells and merged cells without applying screen zoom', () => {
  for (const width of [624, 193.8, 401.3, 85]) {
    const fitted = fitPicture(2172, 724, width, 864);
    assert.equal(fitted.width, Math.floor(width));
    assert.ok(Math.abs(fitted.height - width / 3) <= 0.5);
  }
  assert.deepEqual(fitPicture(128, 128, 194, 864), { width: 128, height: 128 });
  assert.deepEqual(fitPicture(500, 2000, 624, 864), { width: 216, height: 864 });
});

test('Crop percentages from Word preserve original framing and scale when trimming again', () => {
  const source = { size: { width: 372.2666666667, height: 184.533333 }, crop: { right: 15.204 } };
  const old = { ...uncropped, ...source.crop };
  const { backgroundPosition, backgroundSize } = cropBackground(old);
  assert.equal(backgroundPosition, '0% 0%');
  assert.ok(Math.abs(parseFloat(backgroundSize) - 100 / 0.84796) < 0.001);
  const next = { ...old, right: 25.354 };
  const size = cropSize(source, next);
  assert.ok(Math.abs(size.width - 327.71) < 0.1);
  assert.equal(size.height, source.size.height);
  const restored = cropSize({ size, crop: next }, old);
  assert.ok(Math.abs(restored.width - source.size.width) < 0.001);
  assert.equal(cropBackground({ ...uncropped, left: 20, right: 20 }).backgroundPosition, '50% 0%');
});

test('Handles retain aspect on corners and change only the requested axis on edges', () => {
  assert.deepEqual(resized(480, 160, -120, -40, 'se'), { width: 360, height: 120 });
  assert.deepEqual(resized(480, 160, 120, 40, 'nw'), { width: 360, height: 120 });
  assert.deepEqual(resized(480, 160, -60, 40, 'e'), { width: 420, height: 160 });
  assert.deepEqual(resized(480, 160, -60, 40, 'n'), { width: 480, height: 120 });
  assert.equal(turn(-90), 270);
  assert.equal(turn(450), 90);
  const delta = localDelta(0, 54, 90);
  assert.equal(delta.x, 54);
  assert.ok(Math.abs(delta.y) < 0.001);
});

test('Word splits before an inline drawing, after a final picture and before trailing text', async () => {
  const item = { blockId: 'p1', offset: 2, id: 'i1' };
  const calls = [];
  const doc = {
    create: {
      paragraph: ({ at }) => {
        calls.push([at.kind, at.target.nodeId]);
        return { success: true, paragraph: { nodeId: 'p2' } };
      },
    },
    blocks: {
      split: ({ offset }) => {
        calls.push(['split', offset]);
        return { success: true, inserted: { nodeId: 'p2' } };
      },
    },
    images: {
      move: ({ imageId, to }) => {
        calls.push(['move', imageId, to.target.nodeId, to.offset]);
        return { success: true };
      },
    },
  };
  for (const [before, last, sequence] of [
    [true, false, [['split', 2]]],
    [false, true, [['after', 'p1']]],
    [
      false,
      false,
      [
        ['split', 2],
        ['move', 'i1', 'p1', 2],
      ],
    ],
  ]) {
    calls.length = 0;
    assert.equal(await splitAtPicture(doc, item, before, last), 'p2');
    assert.deepEqual(calls, sequence);
  }
  doc.images.move = () => ({ success: false, failure: { code: 'INVALID_TARGET' } });
  await assert.rejects(splitAtPicture(doc, item, false, false), /保留图片位置/);
});

test('Word drawing paint shares geometry across pages and forgets it on edit, undo and teardown', async (t) => {
  const frames = new Map();
  let frame = 0,
    notify,
    edited,
    reads = 0;
  class Image {
    dataset = { sdImageMutationId: 'repeated' };
    style = {};
    src = 'photo.png';
  }
  const globals = {
    HTMLImageElement: Image,
    MutationObserver: class {
      constructor(fn) {
        notify = fn;
      }
      observe() {}
      disconnect() {
        notify = null;
      }
    },
    requestAnimationFrame(fn) {
      frames.set(++frame, fn);
      return frame;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const images = [new Image(), new Image()];
  const root = Object.assign(new EventTarget(), {
    querySelectorAll: () => images,
    contains: (el) => images.includes(el),
  });
  let properties = { crop: { right: 20 }, transform: { rotation: 90 } };
  const instance = {
    activeEditor: {
      doc: {
        images: {
          get() {
            reads++;
            return { properties };
          },
        },
      },
    },
    ui: {
      document: {
        onChange(fn) {
          edited = fn;
          return () => {
            edited = null;
          };
        },
      },
    },
  };
  async function paint() {
    for (const [id, fn] of frames) {
      frames.delete(id);
      fn();
    }
    await new Promise((resolve) => setImmediate(resolve));
  }
  const stop = paintWordPictures(root, instance);
  await paint();
  assert.equal(reads, 1);
  assert.equal(images[0].style.rotate, '90deg');
  assert.equal(images[1].style.backgroundSize, '125% 100%');
  images.push(new Image());
  notify([{ addedNodes: [images[2]] }]);
  await paint();
  assert.equal(reads, 1);
  assert.equal(images[2].style.rotate, '90deg');
  images[2].src = 'update.png';
  notify([{ attributeName: 'src', target: images[2] }]);
  await paint();
  assert.match(images[2].style.backgroundImage, /update.png/);
  properties = {};
  edited();
  await paint();
  assert.equal(reads, 2);
  assert.equal(images[0].style.rotate, '');
  assert.equal(images[0].style.objectPosition, '');
  properties = { transform: { rotation: 180 } };
  root.dispatchEvent(new Event('word-picture-change'));
  await paint();
  assert.equal(images[0].style.rotate, '180deg');
  edited();
  stop();
  await paint();
  assert.equal(reads, 3);
  assert.equal(edited, null);
  assert.equal(notify, null);
});
