import { isTableAnswerCell } from '../../../../../../lib/problem-bank/table-problem';
import { examPaper, examMarksPosition } from './paper-size';
import { tangentImage } from './tangent';
import JSZip from 'jszip';
import type { NotebookProblemPublicContent as Content } from '../../../../../../lib/problem-bank/schema';
import { readAnswerSize, type WordAnswerSize } from '../../../../../../lib/word-answer-size';
import { answerFrameHeight } from '../../../data/handout-layout';
import {
  codeStatementPresentation,
  wordSampleText,
} from '../../../../../../lib/problem-bank/code-statement-presentation';
import { marksText, type PaperEdition } from './edition';
import { WordBody, answerGroup, paragraph, run, table } from './word-xml';

const ns = 'http://schemas.openxmlformats.org/';
const rel = ns + 'officeDocument/2006/relationships';
const main = ns + 'wordprocessingml/2006/main';
const packageRel = ns + 'package/2006/relationships';
const drawing = ns + 'drawingml/2006/';
const keep = '<w:keepNext/><w:keepLines/>';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const twipsPerPixel = 15;
const printableHeight = examPaper.height - 2 * examPaper.vertical;
const estimatedCapacity = printableHeight - 2800; // Allow for the title, answer label and wrapping.

function promptHeight(text: string) {
  return text
    .split('\n')
    .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 78)) * 305, 0);
}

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

function picture(id: number, width: number, height: number, props: string) {
  const scale = Math.min((5.5 * 914400) / width, (3.2 * 914400) / height, 12700);
  const size = `cx="${Math.round(width * scale)}" cy="${Math.round(height * scale)}"`;
  return {
    height: Math.ceil((height * scale) / 635),
    body: paragraph(
      `<w:r><w:drawing><wp:inline><wp:extent ${size}/><wp:docPr id="${id}" name="Figure ${id}"/><a:graphic><a:graphicData uri="${drawing}picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Figure ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
      props,
      90,
      240,
      0,
      true,
    ),
  };
}

// Accept only public statement data. Never serialize the problem object,
// answer key, progress, tests, or a rendered page into a student document.
export async function examFile(
  content: Content,
  edition: PaperEdition,
  zh: boolean,
  convert = png,
) {
  return examPaperFile([{ content, edition }], zh, convert);
}

// Keep one body, field counter and relationship list for the entire paper.
// Combining individually zipped questions would alias fields and pictures.
export async function examPaperFile(
  questions: ReadonlyArray<{
    content: Content;
    edition: PaperEdition;
    partMarks?: readonly number[];
  }>,
  zh: boolean,
  convert = png,
) {
  if (!questions.length) throw Error('没有可导出的题目');
  const doc = new WordBody(),
    zip = new JSZip(),
    images: string[] = [];
  const response = zh ? '作答' : 'Answer';
  // Word does the final pagination. Only 'auto' needs an estimate of the space
  // already occupied on this sheet. Fixed presets use the full printable area.
  let occupied = 0;
  const header = (edition: PaperEdition, next: boolean, compact: boolean) =>
    paragraph(
      run(edition.course, undefined, false, true) +
        run('     ' + edition.source) +
        (edition.marks
          ? '<w:r><w:tab/></w:r>' + run(marksText(edition.marks, zh), undefined, false, true)
          : ''),
      `<w:keepNext/>${next ? '<w:pageBreakBefore/>' : ''}<w:pBdr><w:bottom w:val="single" w:sz="7" w:space="6" w:color="38404C"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${examMarksPosition}"/></w:tabs>`,
      compact ? 200 : 300,
      270,
      compact ? 340 : 0,
    );
  async function question(
    c: Content,
    number: string,
    compactHeight = 0,
    sharedHeight = 0,
    partMarks?: readonly number[],
    size = readAnswerSize(c.handoutAnswerSize),
  ): Promise<string> {
    let body = '';
    const start = occupied;
    const answerHeading = () =>
      paragraph(
        run(size && number ? response + ' · ' + number : response, undefined, false, true),
        '<w:keepNext/>',
        90,
      );
    const compactAnswer =
      compactHeight > 0 && (c.type === 'short_answer' || c.type === 'calculation');
    const props =
      c.type === 'choice' || compactAnswer ? keep : c.type === 'fill_blank' ? '<w:keepLines/>' : '';
    let figureHeight = 0;
    // Count only text that actually reaches the student, including the public
    // code examples. An omitted or private example must not change the layout.
    const prose = (text: string) => {
      occupied += promptHeight(text);
      return doc.prose(text, props);
    };
    const frameHeight = (fallback: number, tallMath = false, used = occupied) => {
      // Allow for the question header, the answer label and wrapping. Presets
      // can move to a fresh page. Never trim them to the current remainder.
      if (size === 'auto') {
        const room = estimatedCapacity - used;
        return Math.max(100 * twipsPerPixel, tallMath ? Math.min(room, 7200) : room);
      }
      return size
        ? answerFrameHeight(size, printableHeight / twipsPerPixel) * twipsPerPixel
        : fallback;
    };
    // Apply the preset once to the group. Its fields already occupy some or
    // all of the requested height and can grow beyond it.
    const group = (content: string, from: number) => {
      const minimum = frameHeight(0, false, from);
      if (!minimum) return content;
      occupied = Math.max(occupied, from + minimum);
      return answerGroup(content, minimum, occupied - from <= estimatedCapacity);
    };
    if (c.type === 'code') {
      const p = codeStatementPresentation(c, zh ? 'zh-CN' : 'en-US');
      if (!p.sections.length) body += prose(p.stem);
      for (const s of p.sections) {
        if (s.body) body += prose(s.body);
        if (s.code) {
          occupied += promptHeight(s.code);
          body += paragraph(doc.python(s.code));
        }
        for (const t of s.items) body += prose('• ' + t);
      }
      for (const example of p.samples) {
        const sample = wordSampleText(example, c.language);
        occupied += promptHeight(sample);
        body += paragraph(doc.python(sample), '<w:keepLines/>', 80, 240);
        if (example.explanation) body += prose(example.explanation);
      }
      if (p.starterDescription) body += prose(p.starterDescription);
      for (const constraint of p.constraints) body += prose('• ' + constraint);
    } else body = prose(c.type === 'fill_blank' ? c.stemTemplate : c.stem);
    for (const im of c.assets?.images ?? []) {
      if (im.role === 'explanation') continue;
      const pic = await convert(im.src);
      const id = images.length + 1;
      zip.file(`word/media/image${id}.png`, pic.data, { base64: true });
      images.push(
        `<Relationship Id="rId${id}" Type="${rel}/image" Target="media/image${id}.png"/>`,
      );
      const figure = picture(id, pic.width, pic.height, props);
      figureHeight += figure.height;
      body += figure.body;
    }
    occupied += figureHeight;
    if (c.type === 'multipart') {
      let previousSize: WordAnswerSize | undefined;
      for (const [index, part] of c.parts.entries()) {
        const partNumber = number + '(' + part.label + ')';
        const partSize = readAnswerSize(part.content.handoutAnswerSize) ?? size;
        const previous = c.parts[index - 1]?.content.type;
        const paired =
          part.content.type === 'short_answer' &&
          !part.content.stem.includes('\x60\x60\x60') &&
          (previous === 'short_answer' || c.parts[index + 1]?.content.type === 'short_answer');
        const compactHeight = paired ? (figureHeight ? 1800 : 2520) : 3350;
        const page =
          index > 0 &&
          (previousSize === 'auto' ||
            ['proof', 'code'].includes(part.content.type) ||
            (part.content.type === 'short_answer' &&
              ['proof', 'code', 'table'].includes(previous)) ||
            (part.content.type === 'table' && part.content.rows.length >= 6));
        if (page) occupied = 0;
        occupied += 490;
        body +=
          paragraph(
            run(partNumber, undefined, false, true) +
              (partMarks?.[index] ? run('   ' + marksText(partMarks[index], zh)) : ''),
            '<w:keepNext/>' + (page ? '<w:pageBreakBefore/>' : ''),
            60,
            270,
            index && !page ? 160 : 0,
          ) +
          (await question(
            part.content,
            partNumber,
            compactHeight,
            index === 0 ? figureHeight : 0,
            undefined,
            partSize,
          ));
        previousSize = partSize;
      }
    } else if (c.type === 'choice') {
      // Storage keys can be descriptive or private. Only print short option labels.
      const renumber = c.options.some((option) => !/^(?:\d*[A-Z]|\d{1,2})$/.test(option.id));
      const optionStart = occupied;
      let options = '';
      for (const [index, option] of c.options.entries()) {
        const optionHeight = promptHeight(option.label) + 90;
        occupied += optionHeight;
        // Writer applies a cell's leading keepNext to the whole table. Sized
        // groups use cantSplit on the row instead, so adjacent questions can
        // share a sheet and oversized options can still flow to another one.
        const optionProps =
          !size && index + 1 < c.options.length
            ? keep
            : size && optionHeight > estimatedCapacity
              ? ''
              : '<w:keepLines/>';
        const label = renumber
          ? index < 26
            ? String.fromCharCode(65 + index)
            : String(index + 1)
          : option.id.replace(/^\d+(?=[A-Z]$)/, '');
        const choice = doc.field(label, run('☐'), true) + run('  (' + label + ')   ');
        const block = option.label.match(/^\x60{3}(?:py|python)?\s*\n([\s\S]*?)\n\x60{3}$/);
        if (block) options += paragraph(choice + doc.python(block[1]), optionProps, 90, 240);
        else if (option.label.includes('\x60\x60\x60'))
          options +=
            paragraph(choice, size ? optionProps : keep) + doc.prose(option.label, optionProps);
        else options += paragraph(choice + doc.inline(option.label), optionProps, 90);
      }
      body += group(options, optionStart);
    } else if (c.type === 'table') {
      if (c.setupCode && !c.stem.includes(c.setupCode)) {
        occupied += promptHeight(c.setupCode);
        body += paragraph(doc.python(c.setupCode));
      }
      if (c.answerOptions)
        for (const [key, values] of Object.entries(c.answerOptions)) {
          occupied += promptHeight(values.join('    '));
          body += paragraph(
            run((c.columns.find((col) => col.id === key)?.header ?? key) + '   ') +
              doc.inline(values.join('    ')),
          );
        }
      const headerHeight = 580;
      const rowHeight = Math.max(
        580,
        Math.ceil((frameHeight(0) - headerHeight) / Math.max(1, c.rows.length)),
      );
      occupied += headerHeight + rowHeight * c.rows.length;
      body += table(
        [
          c.columns.map((col) => doc.inline(col.header)),
          ...c.rows.map((row) =>
            c.columns.map((col) => {
              const value = row.cells[col.id] ?? '';
              if (isTableAnswerCell(col, row.id)) {
                const slots = Math.max(1, Math.min(12, Math.floor(40 / c.columns.length) - 1));
                return doc.field(col.header || response, run('_'.repeat(slots), '7E8A99'));
              }
              return col.cellKind === 'code' ? doc.python(value) : doc.inline(value);
            }),
          ),
        ],
        rowHeight,
        270,
        headerHeight,
      );
    } else if (c.type === 'fill_blank') {
      for (const [i, blank] of c.blanks.entries())
        if (!c.stemTemplate.includes('{{' + blank.id + '}}')) {
          occupied += 425;
          body += paragraph(
            run('(' + (i + 1) + ')  ' + (blank.placeholder ?? '') + '  ') + doc.field(response),
          );
        }
      body = group(body, start);
    } else if (c.type === 'code') {
      const template = c.template || c.starterCode || c.functionSignature || '';
      // Keep a supplied reference class after the final slot together when a
      // long exercise spans pages. The editable template stays free to expand.
      const tail =
        template.split('\n').length > 54 &&
        template.match(/\}\}\n{3,}((?:# |def |class )[\s\S]+)$/)?.[1];
      const reference = tail && !tail.includes('{{') && tail.split('\n').length <= 54 ? tail : '';
      const entry = reference ? template.slice(0, -reference.length).trimEnd() : template;
      const source = doc.python(entry);
      const lines = entry.split('\n').length;
      const height = frameHeight(
        Math.min(7200, Math.max(1200, lines * 210 + (compactHeight ? 400 : 2800))),
      );
      occupied += height;
      if (size && number) body += answerHeading();
      body += table([[entry.includes('{{') ? source : doc.field('Python', source)]], height, 240);
      if (reference) body += table([[doc.python(reference)]], 450, 240);
    } else {
      body += answerHeading();
      // Word may move the entire minimum-height row to a fresh page. Reserve
      // space for a shared figure or stacked equations above the first field.
      // All of these are minima so extended answers can still flow across pages.
      const tallMath = /\\begin\{(?:aligned|cases|array|[pb]?matrix)\}/.test(c.stem);
      const available = estimatedCapacity - promptHeight(c.stem) - figureHeight - sharedHeight;
      const preferred = compactAnswer ? compactHeight : tallMath ? 7200 : 9300;
      const height = frameHeight(Math.max(1200, Math.min(available, preferred)), tallMath);
      occupied += height;
      body += table([[doc.field(response, run('                                   '))]], height);
    }
    return body;
  }
  let body = '';
  const brief = (content?: Content) =>
    content?.type === 'short_answer' &&
    readAnswerSize(content.handoutAnswerSize) !== 'auto' &&
    !content.assets?.images?.length &&
    content.stem.length < 500 &&
    content.stem.split('\n').length <= 12;
  for (const [i, item] of questions.entries()) {
    const previous = questions[i - 1]?.content;
    const paired = brief(item.content) && (brief(previous) || brief(questions[i + 1]?.content));
    const compact =
      (item.content.type === 'choice' &&
        previous?.type === 'choice' &&
        readAnswerSize(previous.handoutAnswerSize) !== 'auto') ||
      (paired && brief(previous));
    const number =
      item.edition.source.match(
        /(?:\bQ(?:uestion)?\s*\d+(?:\.\d+)?|第\s*\d+(?:\.\d+)?\s*题)$/i,
      )?.[0] ?? '';
    if (!compact) occupied = 0;
    body +=
      header(item.edition, i > 0 && !compact, compact) +
      (await question(item.content, number, paired ? 1940 : 0, 0, item.partMarks));
  }
  const paged = questions.length > 1 || questions[0].content.type === 'multipart';
  if (paged) {
    const field = (name: 'PAGE' | 'NUMPAGES') =>
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ' +
      name +
      ' </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
      run('1', '59697C') +
      '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
    const folio = field('PAGE') + run(' / ', '59697C') + field('NUMPAGES');
    zip.file(
      'word/footer.xml',
      xml + `<w:ftr xmlns:w="${main}">${paragraph(folio, '', 0, 240, 0, true)}</w:ftr>`,
    );
  }
  const borders = ['top', 'left', 'bottom', 'right']
    .map(
      (s) =>
        `<w:${s} w:val="single" w:sz="5" w:space="${s === 'bottom' && paged ? 7 : 18}" w:color="9AA6B3"/>`,
    )
    .join('');
  zip.file(
    'word/document.xml',
    xml +
      `<w:document xmlns:w="${main}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14" xmlns:wp="${drawing}wordprocessingDrawing" xmlns:pic="${drawing}picture" xmlns:a="${drawing}main" xmlns:r="${rel}" xmlns:m="${ns}officeDocument/2006/math"><w:body>${body}<w:sectPr>${paged ? '<w:footerReference w:type="default" r:id="rFooter"/>' : ''}<w:pgSz w:w="${examPaper.width}" w:h="${examPaper.height}"/><w:pgMar w:top="${examPaper.vertical}" w:right="${examPaper.side}" w:bottom="${examPaper.vertical}" w:left="${examPaper.side}" w:header="${examPaper.header}" w:footer="${paged ? 700 : examPaper.header}" w:gutter="0"/><w:pgBorders w:offsetFrom="text">${borders}</w:pgBorders></w:sectPr></w:body></w:document>`,
  );
  zip.file(
    '[Content_Types].xml',
    xml +
      `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${paged ? '<Override PartName="/word/footer.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}</Types>`,
  );
  zip.file(
    '_rels/.rels',
    xml +
      `<Relationships xmlns="${packageRel}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    xml +
      `<Relationships xmlns="${packageRel}">${images.join('')}${paged ? `<Relationship Id="rFooter" Type="${rel}/footer" Target="footer.xml"/>` : ''}</Relationships>`,
  );
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
