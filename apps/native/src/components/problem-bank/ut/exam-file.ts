import { examPaper, examMarksPosition } from './paper-size';
import { tangentImage } from './tangent';
import JSZip from 'jszip';
import type { NotebookProblemPublicContent as Content } from '../../../../../../lib/problem-bank/schema';
import { codeStatementPresentation } from '../../../../../../lib/problem-bank/code-statement-presentation';
import { marksText, type PaperEdition } from './edition';
import { WordBody, paragraph, run, table } from './word-xml';

const ns = 'http://schemas.openxmlformats.org/';
const rel = ns + 'officeDocument/2006/relationships';
const main = ns + 'wordprocessingml/2006/main';
const packageRel = ns + 'package/2006/relationships';
const drawing = ns + 'drawingml/2006/';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

async function png(src: string) {
  if (src !== tangentImage && !/^data:image\/(?:png|webp|jpeg);base64,/.test(src))
    throw Error('Unsupported picture');
  const im = new Image();
  im.src = src;
  await im.decode();
  const canvas = document.createElement('canvas');
  canvas.width = im.naturalWidth;
  canvas.height = im.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw Error('图片转换失败');
  context.drawImage(im, 0, 0);
  return {
    data: canvas.toDataURL('image/png').split(',')[1],
    width: canvas.width,
    height: canvas.height,
  };
}

function picture(id: number, width: number, height: number) {
  const scale = Math.min((5.5 * 914400) / width, (3.2 * 914400) / height, 12700);
  const size = `cx="${Math.round(width * scale)}" cy="${Math.round(height * scale)}"`;
  return paragraph(
    `<w:r><w:drawing><wp:inline><wp:extent ${size}/><wp:docPr id="${id}" name="Figure ${id}"/><a:graphic><a:graphicData uri="${drawing}picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Figure ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
    '<w:jc w:val="center"/>',
  );
}

// Accept only public statement data. Never serialize the problem object,
// answer key, progress, tests, or a rendered page into a student document.
export async function examFile(
  content: Content,
  edition: PaperEdition,
  zh: boolean,
  convert = png,
) {
  const doc = new WordBody(),
    zip = new JSZip(),
    images: string[] = [];
  const response = zh ? '作答' : 'Answer';
  const header = paragraph(
    run(edition.course, undefined, false, true) +
      run('     ' + edition.source) +
      (edition.marks
        ? '<w:r><w:tab/></w:r>' + run(marksText(edition.marks, zh), undefined, false, true)
        : ''),
    `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="7" w:space="6" w:color="38404C"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${examMarksPosition}"/></w:tabs>`,
    340,
  );
  async function question(c: Content, shared = false, followsFigure = false): Promise<string> {
    let body = '';
    if (c.type === 'code') {
      const p = codeStatementPresentation(c, zh ? 'zh-CN' : 'en-US');
      if (!p.sections.length) body += doc.prose(p.stem);
      for (const s of p.sections) {
        if (s.body) body += doc.prose(s.body);
        if (s.code) body += paragraph(doc.python(s.code));
        for (const t of s.items) body += doc.prose('• ' + t);
      }
      for (const example of p.samples)
        body +=
          paragraph(doc.python('>>> ' + example.input + '\n' + example.output)) +
          (example.explanation ? doc.prose(example.explanation) : '');
      if (p.starterDescription) body += doc.prose(p.starterDescription);
      for (const constraint of p.constraints) body += doc.prose('• ' + constraint);
    } else body = doc.prose(c.type === 'fill_blank' ? c.stemTemplate : c.stem);
    for (const im of c.assets?.images ?? []) {
      const pic = await convert(im.src);
      const id = images.length + 1;
      zip.file(`word/media/image${id}.png`, pic.data, { base64: true });
      images.push(
        `<Relationship Id="rId${id}" Type="${rel}/image" Target="media/image${id}.png"/>`,
      );
      body += picture(id, pic.width, pic.height);
    }
    if (c.type === 'multipart') {
      for (const [index, part] of c.parts.entries()) {
        const page =
          index > 0 &&
          (['proof', 'code', 'short_answer'].includes(part.content.type) ||
            (part.content.type === 'table' && part.content.rows.length >= 6));
        body +=
          paragraph(
            run('(' + part.label + ')', undefined, false, true),
            '<w:keepNext/>' + (page ? '<w:pageBreakBefore/>' : ''),
            60,
          ) +
          (await question(part.content, index === 0, index === 0 && !!c.assets?.images?.length));
      }
    } else if (c.type === 'choice') {
      for (const option of c.options) {
        const label = option.id.replace(/^\d+(?=[A-Z]$)/, '');
        const choice = doc.field(label, run('☐'), true) + run('  (' + label + ')   ');
        const block = option.label.match(/^\x60{3}(?:py|python)?\s*\n([\s\S]*?)\n\x60{3}$/);
        if (block) body += paragraph(choice + doc.python(block[1]));
        else if (option.label.includes('\x60\x60\x60'))
          body += paragraph(choice, '<w:keepNext/>') + doc.prose(option.label);
        else body += paragraph(choice + doc.inline(option.label));
      }
    } else if (c.type === 'table') {
      if (c.setupCode && !c.stem.includes(c.setupCode)) body += paragraph(doc.python(c.setupCode));
      if (c.answerOptions)
        for (const [key, values] of Object.entries(c.answerOptions))
          body += paragraph(
            run((c.columns.find((col) => col.id === key)?.header ?? key) + '   ') +
              doc.inline(values.join('    ')),
          );
      body += table(
        [
          c.columns.map((col) => doc.inline(col.header)),
          ...c.rows.map((row) =>
            c.columns.map((col) => {
              const value = row.cells[col.id] ?? '';
              if (col.role === 'answer') {
                const slots = Math.max(1, Math.min(12, Math.floor(40 / c.columns.length) - 1));
                return doc.field(col.header || response, run('_'.repeat(slots), '7E8A99'));
              }
              return col.cellKind === 'code' ? doc.python(value) : doc.inline(value);
            }),
          ),
        ],
        580,
      );
    } else if (c.type === 'fill_blank') {
      for (const [i, blank] of c.blanks.entries())
        if (!c.stemTemplate.includes('{{' + blank.id + '}}'))
          body += paragraph(
            run('(' + (i + 1) + ')  ' + (blank.placeholder ?? '') + '  ') + doc.field(response),
          );
    } else if (c.type === 'code') {
      const template = c.template || c.starterCode || c.functionSignature || '';
      const lines = template.split('\n').length;
      const source = doc.python(template);
      body += table(
        [[template.includes('{{') ? source : doc.field('Python', source)]],
        Math.min(11200, Math.max(7200, lines * 294 + 2600)),
      );
    } else {
      body += paragraph(run(response, undefined, false, true), '<w:keepNext/>', 90);
      // Word may move the entire minimum-height row to a fresh page. Reserve
      // space for a shared figure or stacked equations above the first field.
      // All of these are minima so extended answers can still flow across pages.
      const tallMath = /\\begin\{(?:aligned|cases|array|[pb]?matrix)\}/.test(c.stem);
      const answerHeight = shared
        ? followsFigure
          ? 3400
          : 4600
        : c.type === 'calculation'
          ? 6000
          : tallMath || c.assets?.images?.length
            ? 7200
            : 9300;
      body += table(
        [[doc.field(response, run('                                   '))]],
        answerHeight,
      );
    }
    return body;
  }
  const body = header + (await question(content));
  const borders = ['top', 'left', 'bottom', 'right']
    .map((s) => `<w:${s} w:val="single" w:sz="5" w:space="18" w:color="9AA6B3"/>`)
    .join('');
  zip.file(
    'word/document.xml',
    xml +
      `<w:document xmlns:w="${main}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:wp="${drawing}wordprocessingDrawing" xmlns:pic="${drawing}picture" xmlns:a="${drawing}main" xmlns:r="${rel}" xmlns:m="${ns}officeDocument/2006/math"><w:body>${body}<w:sectPr><w:pgSz w:w="${examPaper.width}" w:h="${examPaper.height}"/><w:pgMar w:top="${examPaper.vertical}" w:right="${examPaper.side}" w:bottom="${examPaper.vertical}" w:left="${examPaper.side}" w:header="${examPaper.header}" w:footer="${examPaper.header}" w:gutter="0"/><w:pgBorders w:offsetFrom="text">${borders}</w:pgBorders></w:sectPr></w:body></w:document>`,
  );
  zip.file(
    '[Content_Types].xml',
    xml +
      `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    xml +
      `<Relationships xmlns="${packageRel}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    xml + `<Relationships xmlns="${packageRel}">${images.join('')}</Relationships>`,
  );
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
