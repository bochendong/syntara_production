import { createHash } from 'node:crypto';
import { DOMParser } from '@xmldom/xmldom';
import JSZip from 'jszip';
import { handoutPage } from '../../apps/native/src/data/handout-layout.ts';

import { platform, Stop } from './review.mjs';

const { choiceRanges, paragraphKey } = await platform.import(
  '../../apps/native/src/data/choice-rows.ts',
);
const { gradeChoice } = await platform.import('../../lib/word-choice.ts');
const { bookSchema, publicBook } = await platform.import('../../lib/teaching-activity.ts');
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const m = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const styles = `<w:styles xmlns:w="${w}">
<w:style w:type="paragraph" w:default="1" w:styleId="Normal">
<w:name w:val="Normal"/><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr>
<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Noto Sans SC"/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>
<w:pPr><w:keepNext/><w:spacing w:after="320"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>
<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
</w:styles>`;
const types = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;
function rel(type, path) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${office}/${type}" Target="${path}"/></Relationships>`;
}
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function run({ text, code, omml, bold }) {
  if (omml) return omml;
  const props = code
    ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:noProof/><w:sz w:val="20"/>'
    : bold
      ? '<w:b/>'
      : '';
  return `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${escape(text)}</w:t></w:r>`;
}
const border = `w:val="single" w:color="CAD2DB" w:sz="4" w:space="1"`;
function paragraph(row) {
  const properties = [
    row.style ? `<w:pStyle w:val="${row.style}"/>` : '',
    row.rule ? `<w:pBdr><w:bottom ${border}/><w:between ${border}/></w:pBdr>` : '',
    row.code
      ? `<w:shd w:fill="F2F5F8"/><w:spacing w:after="${row.endCode ? 140 : 0}" w:line="280" w:lineRule="atLeast"/>`
      : '',
    row.rule ? '<w:spacing w:after="0" w:line="640" w:lineRule="atLeast"/>' : '',
    row.display ? '<w:jc w:val="center"/>' : '',
  ].join('');
  return `<w:p w14:paraId="${row.id}"><w:pPr>${properties}</w:pPr>${row.runs.map(run).join('')}</w:p>`;
}

function parse(xml) {
  return new DOMParser({
    onError() {
      throw Error('Invalid XML');
    },
  }).parseFromString(xml, 'application/xml');
}
export async function verify(bytes, rows, book) {
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const doc = parse(await zip.file('word/document.xml').async('string'));
  const nodes = Array.from(doc.getElementsByTagNameNS(w, 'body')[0].children).filter(
    (n) => n.localName !== 'sectPr',
  );
  if (nodes.length !== rows.length || new Set(nodes.map(paragraphKey)).size !== nodes.length)
    throw Error('Paragraph count');
  for (const [i, node] of nodes.entries()) {
    const row = rows[i];
    const content = Array.from(node.children).filter((n) => n.localName !== 'pPr');
    if (paragraphKey(node) !== row.id || content.length !== row.runs.length)
      throw Error('Missing anchor');
    row.runs.forEach(({ text, omml }, j) => {
      const actual = content[j];
      if (
        omml
          ? actual.namespaceURI !== m ||
            actual.localName !== 'oMath' ||
            actual.toString() !== parse(omml).documentElement.toString()
          : actual.namespaceURI !== w || actual.localName !== 'r' || actual.textContent !== text
      )
        throw Error('Changed content');
    });
  }
  if (book) {
    const [range] = choiceRanges(nodes, publicBook(book).choices);
    const q = book.choices[0];
    if (!range || range.q.answers || gradeChoice(q, q.answers)?.score !== q.points)
      throw Error('Invalid choice');
  }
}
async function pack(rows, book) {
  const { width, height, left, right, top, bottom } = handoutPage;
  const doc = `<w:document xmlns:w="${w}" xmlns:m="${m}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="w14"><w:body>${rows.map(paragraph).join('')}<w:sectPr><w:pgSz w:w="${width}" w:h="${height}"/><w:pgMar w:top="${top}" w:bottom="${bottom}" w:left="${left}" w:right="${right}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const zip = new JSZip();
  for (const [path, xml] of Object.entries({
    '[Content_Types].xml': types,
    '_rels/.rels': rel('officeDocument', 'word/document.xml'),
    'word/_rels/document.xml.rels': rel('styles', 'styles.xml'),
    'word/styles.xml': styles,
    'word/document.xml': doc,
  }))
    zip.file(path, header + xml, { date: new Date('2000-01-01T00:00:00Z'), createFolders: false });
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  await verify(bytes, rows, book);
  return bytes;
}
export async function buildDocuments(course, plan, { prompt, correct, points }, problemId) {
  const chinese = /\p{Script=Han}/u.test(prompt.stem);
  const multiple = prompt.selectionMode === 'multiple';
  const type = {
    choice: multiple ? ['多选题', 'Select all that apply'] : ['单选题', 'Select one answer'],
    proof: ['证明题', 'Proof'],
    calculation: ['计算题', 'Calculation'],
    short_answer: ['简答题', 'Short answer'],
  }[prompt.type][chinese ? 0 : 1];
  // Avoid binding a different question's teacher key to a document with the same layout.
  // Paragraph IDs depend on public material only, never on the answer.
  const seed =
    createHash('sha256')
      .update(JSON.stringify([problemId, prompt]))
      .digest()
      .readUInt32BE(0) & 0x3fffffff;
  const rows = [];
  function add(row) {
    const id = (0x10000000 + seed + rows.length).toString(16).toUpperCase();
    rows.push({ ...row, id });
    return id;
  }
  add({ style: 'Title', runs: [{ text: course + '    ' + type }] });
  const stem = plan.stem.map(add)[0];
  const options = plan.options.map((blocks) => blocks.map(add)[0]);
  const title = chinese
    ? prompt.showWork
      ? '作答过程与答案'
      : '作答区'
    : prompt.showWork
      ? 'Work and answer'
      : 'Your answer';
  const after = add({ style: 'Heading1', runs: [{ text: title }] });
  const count = { choice: 2, short_answer: 6, calculation: 8, proof: 10 }[prompt.type];
  for (let i = 0; i < count; i++) add({ rule: true, runs: [] });
  try {
    if (!options.length) return { student: await pack(rows) };
    const book = bookSchema.parse({
      version: 1,
      items: [],
      choices: [
        {
          stem,
          options,
          multiple,
          points,
          answers: correct.map((i) => options[i]),
          after,
        },
      ],
    });
    // The reader renders its own labels. Only the standalone copy needs A., B., ...
    const native = await pack(rows, book);
    const standalone = rows.map((row) => {
      const at = options.indexOf(row.id);
      return at < 0
        ? row
        : {
            ...row,
            runs: [{ text: String.fromCharCode(65 + at) + '.    ', bold: true }, ...row.runs],
          };
    });
    return { student: await pack(standalone), native, book };
  } catch {
    throw new Stop(
      'roundtrip',
      'Word 回读、公式内容或平台判分位置未通过检查。',
      '检查 XML、选项锚点和答案映射，修正后重跑。',
    );
  }
}
