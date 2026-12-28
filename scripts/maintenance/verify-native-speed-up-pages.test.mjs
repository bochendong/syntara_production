import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { createJiti } from 'jiti';
import JSZip from 'jszip';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const load = createJiti(import.meta.url, { jsx: { runtime: 'automatic' } });
const { extensions } = createRequire(import.meta.url);
const { restoreSubtitleRuns, speedUpPages, SpeedUpCover, SpeedUpRunning } = (() => {
  const css = extensions['.css'];
  try {
    extensions['.css'] = () => {};
    return load('../../apps/native/src/components/handout/SpeedUpPages.tsx');
  } finally {
    if (css) extensions['.css'] = css;
    else delete extensions['.css'];
  }
})();

const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const ns = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
  xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${rel}"`;
const parse = (xml) => new DOMParser().parseFromString(xml, 'application/xml');
const run = (text) =>
  `<w:r><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="0870B9"/></w:rPr><w:t>${text}</w:t></w:r>`;
const link = (id, kind, path) =>
  `<Relationship Id="${id}" Type="${rel}/${kind}" Target="${path}"/>`;

test('a Word subtitle can end mid-paragraph before plain body text and equations', () => {
  const body = '<w:rPr><w:b w:val="0"/><w:color w:val="000000"/><w:u w:val="none"/></w:rPr>';
  const line = '<w:r><w:br/></w:r>';
  const formula =
    '<m:oMathPara><m:oMath><m:r><m:rPr/>' + body + '<m:t>T∨R→S</m:t></m:r></m:oMath></m:oMathPara>';
  function restore(word, html) {
    const paragraph = parse(
      '<w:p ' + ns + ' xmlns:m="urn:math">' + word + '</w:p>',
    ).documentElement;
    const row = parse('<p>' + html + '</p>').documentElement;
    restoreSubtitleRuns(paragraph, row);
    return row;
  }
  const mixed = restore(
    run('Example：') + line + '<w:r>' + body + '<w:t>在规定了优先级之后</w:t></w:r>',
    '<span>Example：</span><span><br/></span><span>在规定了优先级之后</span>',
  );
  assert.ok(mixed.hasAttribute('data-subtitle-overrides'));
  assert.ok(mixed.firstChild.hasAttribute('data-subtitle-label'));
  assert.ok(!mixed.lastChild.hasAttribute('data-subtitle-label'));
  const math = '<span><math>T∨R→S</math></span>';
  const plain = restore(
    '<w:r>' + body + '<w:t>化简为</w:t></w:r>' + line + formula,
    '<span>化简为</span><span><br/></span>' + math,
  );
  assert.ok(plain.hasAttribute('data-subtitle-overrides'));
  assert.doesNotMatch(plain.toString(), /data-subtitle-label/);
  assert.ok(restore(formula, math).hasAttribute('data-subtitle-overrides'));
  const title = restore(run('Example：') + line, '<span>Example：</span><span><br/></span>');
  assert.ok(!title.hasAttribute('data-subtitle-overrides'));
  assert.ok(
    !restore(formula.replace('w:val="none"', 'w:val="single"'), math).hasAttribute(
      'data-subtitle-overrides',
    ),
  );
});

function picture(cx, cy, align = 'top') {
  return `<w:drawing><wp:anchor><wp:positionV relativeFrom="page"><wp:align>${align}</wp:align></wp:positionV>
    <wp:extent cx="${cx}" cy="${cy}"/><a:blip r:embed="img"/></wp:anchor></w:drawing>`;
}

function sample() {
  const zip = new JSZip();
  const boxes = ['导师：林', 'An example &amp; more', 'XYZ 107', 'Week 8']
    .map(
      (label, i) =>
        `<w:drawing><wp:anchor><wp:positionH relativeFrom="margin"><wp:posOffset>6350</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="paragraph"><wp:posOffset>${i * 500000}</wp:posOffset></wp:positionV>
      <wp:extent cx="3000000" cy="400000"/><w:txbxContent><w:p>${run(label)}</w:p></w:txbxContent>
      <a:bodyPr anchor="ctr" lIns="91440"/></wp:anchor></w:drawing>`,
    )
    .join('');
  const doc =
    parse(`<w:document ${ns}><w:body><w:p>${picture(7772400, 10058400)}</w:p>${'<w:p/>'.repeat(6)}
    <w:p>${boxes}<w:txbxContent>${run('legacy duplicate')}</w:txbxContent><w:br w:type="page"/></w:p>
    <w:sectPr><w:headerReference w:type="default" r:id="h"/><w:footerReference w:type="default" r:id="f"/>
    <w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1501" w:left="1516" w:bottom="1440" w:header="403" w:footer="412"/>
    <w:pgNumType w:start="0"/><w:titlePg/></w:sectPr></w:body></w:document>`);
  const body = doc.documentElement.firstChild;
  const links = (part, items) =>
    zip.file('word/_rels/' + part + '.rels', '<Relationships>' + items + '</Relationships>');
  links(
    'document.xml',
    link('h', 'header', 'header6.xml') +
      link('f', 'footer', 'footer3.xml') +
      link('img', 'image', 'media/front.png'),
  );
  links(
    'header6.xml',
    link('watermark', 'image', 'media/ignore.png') + link('img', 'image', 'media/brand.jpg'),
  );
  links('footer3.xml', link('img', 'image', 'media/bottom.jpg'));
  zip.file(
    'word/header6.xml',
    `<w:hdr ${ns}><w:p>${picture(8000000, 600000)}${run('WEEK 8 | XYZ 107')}</w:p></w:hdr>`,
  );
  zip.file(
    'word/footer3.xml',
    `<w:ftr ${ns}><w:sdt><w:p>${run('999')}</w:p></w:sdt>
    <w:p>${picture(7900000, 460000, 'bottom')}${run('导师：林 | Campus')}</w:p></w:ftr>`,
  );
  zip.file('word/media/front.png', Buffer.from('89504e470d0a1a0a', 'hex'));
  zip.file('word/media/brand.jpg', Buffer.from('ffd8ff01', 'hex'));
  zip.file('word/media/bottom.jpg', Buffer.from('ffd8ff02', 'hex'));
  return { body, zip, read: async (path) => parse(await zip.file(path).async('string')) };
}

test('reads the three different images and cover text boxes from their own Word parts', async () => {
  const layout = await speedUpPages(sample());
  assert.ok(layout);
  assert.equal(layout.cover.style.width, '100%');
  assert.equal(layout.boxes.length, 4);
  assert.ok(parseFloat(layout.boxes[1].style.top) > parseFloat(layout.boxes[0].style.top));
  assert.equal(layout.header.src, 'data:image/jpeg;base64,/9j/AQ==');
  assert.equal(layout.footer.src, 'data:image/jpeg;base64,/9j/Ag==');
  const cover = renderToStaticMarkup(createElement(SpeedUpCover, { layout }));
  assert.match(cover, /data:image\/png;base64/);
  assert.match(cover, /XYZ 107/);
  assert.match(cover, /An example &amp; more/);
  assert.doesNotMatch(cover, /legacy duplicate/);
  const band = (page) => renderToStaticMarkup(createElement(SpeedUpRunning, { layout, page }));
  assert.equal(band(1), '');
  assert.match(band(2), /speed-up-number">1</);
  assert.match(band(8), /speed-up-number">7</);
  assert.match(band(8), /WEEK 8 \| XYZ 107/);
  assert.match(band(8), /导师：林 \| Campus/);
  assert.doesNotMatch(band(8), />999</);
});

test('new Speed Up handouts show page one without inventing a cover or a teacher', async () => {
  const { addHandoutBands } = load('../../apps/native/src/components/word-editor/handout-bands.ts');
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<w:document ${ns}><w:body><w:p/>` +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1400"/></w:sectPr></w:body></w:document>',
  );
  zip.file(
    'word/_rels/document.xml.rels',
    '<Relationships><Relationship Id="rId1" Type="styles" Target="styles.xml"/></Relationships>',
  );
  zip.file(
    '[Content_Types].xml',
    '<Types><Override PartName="/word/document.xml" ContentType="test"/></Types>',
  );
  await addHandoutBands(
    zip,
    'MAT102',
    Buffer.from('ffd8ff01', 'hex'),
    Buffer.from('ffd8ff02', 'hex'),
  );
  const read = async (path) => parse(await zip.file(path).async('string'));
  const body = (await read('word/document.xml')).documentElement.firstChild;
  const layout = await speedUpPages({ body, zip, read });
  assert.ok(layout);
  assert.equal(layout.cover, undefined);
  const band = (page) => renderToStaticMarkup(createElement(SpeedUpRunning, { layout, page }));
  assert.match(band(1), /MAT 102/);
  assert.match(band(1), /speed-up-number">1</);
  assert.match(band(4), /speed-up-number">4</);
  assert.doesNotMatch(band(1), /导师/);
  assert.match(await zip.file('word/footer1.xml').async('string'), / PAGE /);
  const header = zip.file('word/header1.xml');
  zip.file(
    'word/header1.xml',
    (await header.async('string')).replaceAll('Syntara Speed Up header', 'Other'),
  );
  assert.equal(await speedUpPages({ body, zip, read }), undefined);
});

test('leaves ordinary documents, malformed parts and unsafe image targets to the standard reader', async () => {
  const ordinary = sample();
  ordinary.body.removeChild(ordinary.body.firstChild);
  assert.equal(await speedUpPages(ordinary), undefined);
  const missing = sample();
  missing.zip.remove('word/header6.xml');
  assert.equal(await speedUpPages(missing), undefined);
  const overlapping = sample();
  overlapping.zip.file(
    'word/header6.xml',
    `<w:hdr ${ns}><w:p>${picture(8000000, 4000000)}</w:p></w:hdr>`,
  );
  assert.equal(await speedUpPages(overlapping), undefined);
  for (const target of [
    '../media/brand.jpg',
    'https://example.invalid/photo.jpg',
    'media/brand.jpg" TargetMode="External',
  ]) {
    const file = sample();
    file.zip.file(
      'word/_rels/header6.xml.rels',
      '<Relationships>' + link('img', 'image', target) + '</Relationships>',
    );
    assert.equal(await speedUpPages(file), undefined);
  }
  const mislabeled = sample();
  mislabeled.zip.file('word/media/front.png', '<svg></svg>');
  assert.equal(await speedUpPages(mislabeled), undefined);
});
