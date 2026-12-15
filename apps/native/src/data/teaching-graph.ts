import { evaluatePlot } from '../components/chat-rich/visual-models';
import { round, slopes, type Graph } from './teaching';
export const chartHeight = 228;
export function geometry(g: Graph, x: number, h: number, inline = false) {
  const bottom = inline ? chartHeight - 29 : 259;
  const height = bottom - 15;
  const X = (u: number) => round(42 + (520 * (u - g.min)) / (g.max - g.min));
  const Y = (v: number) => round(bottom - (height * (v - g.bottom)) / (g.top - g.bottom));
  const { y, tangent, secant } = slopes(g, x, h);
  const path = (f: (u: number) => number, segments = 1) =>
    Array.from({ length: segments + 1 }, (_, i) => {
      const u = g.min + ((g.max - g.min) * i) / segments;
      return (i ? 'L' : 'M') + X(u) + ' ' + Y(f(u));
    }).join(' ');
  const lines = [
    { d: path((u) => evaluatePlot(g, u), 420), color: '#145de2', dash: '', label: '函数' },
    { d: path((u) => y + tangent * (u - x)), color: '#00657a', dash: '9 5', label: '切线' },
  ];
  const dots = [{ x: X(x), y: Y(y), name: 'A' }];
  if (secant !== null && x + h >= g.min && x + h <= g.max) {
    lines.push({
      d: path((u) => y + secant * (u - x)),
      color: '#bf5909',
      dash: '2 4',
      label: '割线',
    });
    dots.push({ x: X(x + h), y: Y(evaluatePlot(g, x + h)), name: 'B' });
  }
  const ticks = (a: number, b: number) => {
    const unit = 10 ** Math.floor(Math.log10((b - a) / 5));
    const size = [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= (b - a) / 7)!;
    return Array.from({ length: 9 }, (_, i) => round((Math.ceil(a / size) + i) * size)).filter(
      (n) => n <= b,
    );
  };
  return { dots, lines, X, Y, height, bottom, xt: ticks(g.min, g.max), yt: ticks(g.bottom, g.top) };
}
// Only bounded numeric coordinates and fixed labels are used in this SVG.
export function plotImage(g: Graph, x: number, h: number, inline = false) {
  const { lines, dots, xt, yt, X, Y, height, bottom } = geometry(g, x, h, inline);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="' +
    (inline ? chartHeight : 318) +
    '" viewBox="0 0 600 ' +
    (inline ? chartHeight : 318) +
    '" font-family="Microsoft YaHei, sans-serif" font-size="13.5" fill="#354253"><rect width="600" height="318" fill="white"/><defs><clipPath id="frame"><rect x="36" y="8" width="534" height="' +
    (height + 14) +
    '"/></clipPath></defs>' +
    xt
      .map(
        (n) =>
          '<path stroke="' +
          (n ? '#dce2ea' : '#515e70') +
          '" d="M' +
          X(n) +
          ' 15v' +
          height +
          '"/><text text-anchor="middle" x="' +
          X(n) +
          '" y="' +
          (bottom + 19) +
          '">' +
          n +
          '</text>',
      )
      .join('') +
    yt
      .map(
        (n) =>
          '<path stroke="' +
          (n ? '#dce2ea' : '#515e70') +
          '" d="M42 ' +
          Y(n) +
          'h520"/><text text-anchor="end" x="33" y="' +
          (Y(n) + 5) +
          '">' +
          n +
          '</text>',
      )
      .join('') +
    (inline && g.min < 0 && g.max > 0 ? '<path fill="#515e70" d="M' + X(0) + ' 7l-3 8h6Z"/>' : '') +
    (inline && g.bottom < 0 && g.top > 0
      ? '<path fill="#515e70" d="M570 ' + Y(0) + 'l-8 -3v6Z"/>'
      : '') +
    '<g clip-path="url(#frame)">' +
    lines
      .map(
        (l) =>
          '<path stroke="' +
          l.color +
          '" stroke-width="2.3" stroke-dasharray="' +
          (l.dash || 'none') +
          '" fill="none" d="' +
          l.d +
          '"/>',
      )
      .join('') +
    dots
      .map(
        (d, i) =>
          (inline
            ? '<path stroke="#8996a8" stroke-width="0.8" stroke-dasharray="5 4" d="M' +
              d.x +
              ' ' +
              d.y +
              'V' +
              bottom +
              '"/><circle cx="' +
              d.x +
              '" cy="' +
              d.y +
              '" r="9" fill="' +
              (i ? '#e07920' : '#2264dc') +
              '" opacity=".20"/>'
            : '') +
          '<circle cx="' +
          d.x +
          '" cy="' +
          d.y +
          '" r="4.8" fill="' +
          (i ? '#bf5909' : '#145de2') +
          '" stroke="white" stroke-width="1.25"/><text font-family="Times New Roman,serif" font-size="16" font-style="italic" fill="#10182b" x="' +
          (d.x + (i ? -4 : -18)) +
          '" y="' +
          (d.y < 28 ? d.y + 18 : d.y - 10) +
          '">' +
          d.name +
          '</text>',
      )
      .join('') +
    '</g>' +
    (inline
      ? (g.min < 0 && g.max > 0
          ? '<text x="' +
            (X(0) - 14) +
            '" y="13" font-family="serif" font-style="italic" font-size="16">y</text>'
          : '') +
        (g.bottom < 0 && g.top > 0
          ? '<text x="572" y="' +
            (Y(0) + 4) +
            '" font-family="serif" font-style="italic" font-size="16">x</text>'
          : '')
      : lines
          .map(
            (l, i) =>
              '<g transform="translate(' +
              (150 + i * 111) +
              ' 303)"><path stroke="' +
              l.color +
              '" stroke-width="2.5" stroke-dasharray="' +
              (l.dash || 'none') +
              '" d="M0 0h32"/><text x="40" y="5">' +
              l.label +
              '</text></g>',
          )
          .join('')) +
    '</svg>'
  );
}
export function plotURL(g: Graph, x: number, h: number, inline = false) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plotImage(g, x, h, inline));
}
export async function graphPNG(g: Graph) {
  const img = new Image();
  img.src = plotURL(g, g.point, g.h);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1500;
  canvas.height = 795;
  canvas.getContext('2d')!.drawImage(img, 0, 0, 1500, 795);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('图像生成失败');
  return { bytes: await blob.arrayBuffer(), width: 420, height: 222.6 };
}
