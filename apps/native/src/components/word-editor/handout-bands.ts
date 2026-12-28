import type JSZip from 'jszip';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/';

function band(kind: 'header' | 'footer', label: string) {
  const header = kind === 'header';
  const tag = header ? 'hdr' : 'ftr';
  const id = header ? 1001 : 1002;
  const name = 'Syntara Speed Up ' + kind;
  // Full-width artwork behind first-class Word text, anchored to the sheet.
  // Clamp to whole twips so the bands fit back into the margins after export.
  const extent = 'cx="7772400" cy="' + (header ? 1288 : 755) * 635 + '"';
  const text = header
    ? `<w:r><w:rPr><w:b/><w:color w:val="0071B9"/><w:sz w:val="24"/></w:rPr><w:t>${label}</w:t></w:r>`
    : `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
       <w:r><w:fldChar w:fldCharType="separate"/></w:r>
       <w:r><w:rPr><w:color w:val="FFFFFF"/><w:sz w:val="20"/></w:rPr><w:t>1</w:t></w:r>
       <w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  return `<w:${tag} xmlns:w="${word}" xmlns:r="${rel}" xmlns:wp="${drawing}wordprocessingDrawing" xmlns:a="${drawing}main" xmlns:pic="${drawing}picture">
  <w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="300" w:lineRule="exact"/><w:jc w:val="right"/></w:pPr>
  <w:r><w:drawing>
  <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="0" allowOverlap="1">
  <wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
  <wp:positionV relativeFrom="page"><wp:align>${header ? 'top' : 'bottom'}</wp:align></wp:positionV>
  <wp:extent ${extent}/><wp:wrapNone/><wp:docPr id="${id}" name="${name}" descr="${name}"/><wp:cNvGraphicFramePr/>
  <a:graphic><a:graphicData uri="${drawing}picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
  <pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
  <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
  </pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>${text}</w:p></w:${tag}>`;
}

// Only the SDK's empty Word template reaches this function. Never apply it
// when opening a file, including a saved draft with its own headers or cover.
export async function addHandoutBands(
  zip: JSZip,
  course: string,
  header: ArrayBuffer,
  footer: ArrayBuffer,
) {
  if (!/^[A-Z]{3}\d{3}$/.test(course)) throw Error('无效的课程编号。');
  const label = course.slice(0, 3) + ' ' + course.slice(3);
  const main = 'word/document.xml';
  const rels = 'word/_rels/document.xml.rels';
  const types = '[Content_Types].xml';
  const get = async (path: string) => (await zip.file(path)?.async('string')) ?? '';
  const [doc, links, content] = await Promise.all([get(main), get(rels), get(types)]);
  if (
    !doc.includes('<w:pgSz ') ||
    !links.includes('</Relationships>') ||
    !content.includes('</Types>')
  )
    throw Error('缺少空白讲义模板。');
  let refs = '',
    parts = '',
    overrides = '';
  let index = 1;
  for (const kind of ['header', 'footer'] as const) {
    const part = kind + '1.xml';
    const picture = 'media/speed-up-' + kind + '.jpg';
    while (links.includes('Id="rId' + index + '"')) index++;
    const id = 'rId' + index++;
    if (zip.file('word/' + part)) throw Error('空白讲义模板已有页眉或页脚。');
    refs += `<w:${kind}Reference w:type="default" r:id="${id}"/>`;
    parts += `<Relationship Id="${id}" Type="${rel}/${kind}" Target="${part}"/>`;
    overrides += `<Override PartName="/word/${part}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;
    zip.file('word/' + part, band(kind, label));
    zip.file('word/' + picture, kind === 'header' ? header : footer);
    zip.file(
      'word/_rels/' + part + '.rels',
      `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/image" Target="${picture}"/></Relationships>`,
    );
  }
  zip.file(
    main,
    doc
      .replace('<w:pgSz ', refs + '<w:pgSz ')
      .replace(
        /<w:pgMar\b[^>]*\/>/,
        '<w:pgMar w:top="1501" w:right="1368" w:bottom="1440" w:left="1516" w:header="403" w:footer="240" w:gutter="0"/>',
      ),
  );
  zip.file(rels, links.replace('</Relationships>', parts + '</Relationships>'));
  zip.file(
    types,
    content
      .replace('<Override ', '<Default Extension="jpg" ContentType="image/jpeg"/><Override ')
      .replace('</Types>', overrides + '</Types>'),
  );
}
