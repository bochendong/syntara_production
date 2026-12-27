import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { createJiti } from 'jiti';

const { createExamZoom, paperLayout } = createJiti(import.meta.url)(
  '../../apps/native/src/components/word-editor/exam-zoom.ts',
);

// SuperDoc emits zoomChange synchronously, including for writes by the controller.
function editor(initial = 100) {
  const events = new EventEmitter();
  const writes = [];
  return Object.assign(events, {
    writes,
    getZoom: () => writes.at(-1) ?? initial,
    setZoom(zoom) {
      writes.push(zoom);
      events.emit('zoomChange', { zoom, mode: 'manual' });
    },
  });
}

function sheet(t) {
  const styles = new Map();
  const paper = {
    childElementCount: 7,
    children: [],
    clientWidth: 1024,
    clientHeight: 768,
    scrollTop: 0,
    scrollLeft: 0,
    style: {
      setProperty: (name, value) => styles.set(name, value),
      getPropertyValue: (name) => styles.get(name) ?? '',
    },
    getBoundingClientRect() {
      return {
        top: 0,
        left: 0,
        bottom: this.clientHeight,
        right: this.clientWidth,
        height: this.clientHeight,
        width: this.clientWidth,
      };
    },
  };
  const original = globalThis.ResizeObserver;
  let measure;
  globalThis.ResizeObserver = class {
    constructor(callback) {
      measure = callback;
    }
    observe(target) {
      assert.equal(target, paper);
    }
    disconnect() {
      measure = undefined;
    }
  };
  const modes = [];
  const zoom = createExamZoom((mode) => modes.push(mode));
  const unmount = zoom.mount(paper);
  t.after(() => {
    unmount();
    if (original) globalThis.ResizeObserver = original;
    else delete globalThis.ResizeObserver;
  });
  function resize(width, height) {
    paper.clientWidth = width;
    paper.clientHeight = height;
    measure([{ target: paper, contentRect: paper.getBoundingClientRect() }]);
  }
  return { paper, zoom, resize, styles, modes };
}

test('the multiple-page layout fits seven small A4 sheets at 10% and wraps at 20%', () => {
  const layout = (percent) => paperLayout(1024, 768, 7, 'multiple', percent);
  assert.deepEqual(layout(10), { zoom: 10, columns: 7, pageWidth: 82, pageHeight: 113 });
  assert.deepEqual(layout(20), { zoom: 20, columns: 6, pageWidth: 161, pageHeight: 225 });
  assert.deepEqual(layout(5), layout(10));
  assert.equal(paperLayout(1024, 768, 7, 'manual', 10).columns, 1);
});

test('a zoom gesture on one part updates its neighbors and newly opened parts without feedback', (t) => {
  const { zoom, modes, resize } = sheet(t);
  const c = editor();
  const d = editor(110);
  zoom.connect(c);
  zoom.connect(d);
  assert.deepEqual(c.writes, [110]);
  assert.deepEqual(d.writes, []);
  d.setZoom(85);
  const g = editor();
  zoom.connect(g);
  resize(500, 730);
  assert.deepEqual(g.writes, [85]);
  assert.deepEqual(c.writes, [110, 85]);
  assert.deepEqual(d.writes, [85]);
  g.setZoom(110);
  assert.deepEqual(c.writes, [110, 85, 110]);
  assert.deepEqual(d.writes, [85, 110]);
  assert.deepEqual(g.writes, [85, 110]);
  assert.deepEqual(modes, ['manual']);
});

test('whole-page and fit-width modes follow the viewport after manual zoom', (t) => {
  const { zoom, modes, resize } = sheet(t);
  const a = editor();
  zoom.connect(a);
  a.setZoom(85);
  zoom.select('page');
  const b = editor();
  zoom.connect(b);
  resize(1024, 640);
  zoom.select('width');
  resize(704, 680);
  assert.deepEqual(a.writes, [110, 85, 65, 54, 110, 85]);
  assert.deepEqual(b.writes, [65, 54, 110, 85]);
  assert.deepEqual(modes, ['manual', 'page', 'width']);
});

test('multiple-page zoom keeps its scale and reflows the grid on resize', (t) => {
  const { zoom, modes, resize, styles } = sheet(t);
  const a = editor();
  zoom.connect(a);
  zoom.select('multiple');
  assert.equal(styles.get('--exam-columns'), '2');
  a.setZoom(10);
  assert.equal(styles.get('--exam-columns'), '7');
  const b = editor();
  zoom.connect(b);
  assert.equal(b.getZoom(), 10);
  b.setZoom(20);
  assert.equal(styles.get('--exam-columns'), '6');
  resize(704, 680);
  assert.equal(styles.get('--exam-columns'), '4');
  assert.equal(styles.get('--exam-page-height'), '225px');
  assert.deepEqual(a.writes, [110, 62, 10, 20]);
  assert.deepEqual(b.writes, [10, 20]);
  assert.deepEqual(modes, ['multiple']);
});

test('disconnected editors neither drive the paper nor receive zoom changes', (t) => {
  const { zoom, modes } = sheet(t);
  const a = editor();
  const b = editor();
  zoom.connect(a);
  const detach = zoom.connect(b);
  detach();
  assert.equal(b.listenerCount('zoomChange'), 0);
  b.setZoom(85);
  for (const value of [NaN, Infinity, 0, -10]) a.emit('zoomChange', { zoom: value });
  assert.deepEqual(a.writes, [110]);
  assert.deepEqual(modes, []);
  zoom.select('page');
  assert.equal(a.getZoom(), 65);
  assert.deepEqual(b.writes, [110, 85]);
});

test('pinching between parts changes the shared scale and leaving overview retains the chosen part', (t) => {
  const { paper, zoom, styles } = sheet(t);
  const a = editor();
  zoom.connect(a);
  zoom.select('multiple');
  zoom.setZoom(10);
  assert.equal(zoom.getZoom(), 10);
  assert.equal(a.getZoom(), 10);
  paper.children = Array.from({ length: 7 }, (_, index) => ({
    matches: () => false,
    hasAttribute: (attribute) => attribute === 'data-active' && index === 3,
    getBoundingClientRect() {
      const height = parseFloat(styles.get('--exam-page-height'));
      const top = styles.get('--exam-columns') === '7' ? 327 : index * (height + 8);
      return { top, height, bottom: top + height };
    },
  }));
  zoom.select('page');
  assert.equal(styles.get('--exam-columns'), '1');
  const height = parseFloat(styles.get('--exam-page-height'));
  assert.equal(paper.scrollTop, 3 * (height + 8) + (height - paper.clientHeight) / 2);
});

test('whole-page fit centers the page when reading near its top', (t) => {
  const { paper, zoom, styles } = sheet(t);
  paper.scrollTop = 2400;
  paper.children = [
    {
      matches: () => false,
      getBoundingClientRect() {
        const height = parseFloat(styles.get('--exam-page-height'));
        const top = 2 * (height + 8) - paper.scrollTop;
        return { top, height, bottom: top + height };
      },
    },
  ];
  zoom.select('page');
  const { top, bottom } = paper.children[0].getBoundingClientRect();
  assert.ok(top > 0);
  assert.equal(paper.clientHeight - bottom, top);
});
