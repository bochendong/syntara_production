import { examBodyWidth } from './paper-size';
import { parser } from '@lezer/python';
import { equation } from '../../word-insert';
import { parseMathFragments } from '../../../lib/math-engine';
import {
  protectProblemMath,
  repairProblemProseMath,
} from '../../../../../../lib/problem-bank/problem-prose-math';

const xml = (s: string) =>
  s
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ink = '161D28';
export function run(value: string, color = ink, mono = false, bold = false, italic = false) {
  const face = mono ? 'Courier New' : 'Times New Roman';
  return `<w:r><w:rPr><w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:eastAsia="Songti SC" w:cs="${face}"/>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${mono ? 18 : 23}"/></w:rPr><w:t xml:space="preserve">${xml(value).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r>`;
}

export function paragraph(
  body: string,
  props = '',
  spacing = 120,
  line = 270,
  before = 0,
  center = false,
) {
  return `<w:p><w:pPr>${props}<w:spacing w:before="${before}" w:after="${spacing}" w:line="${line}" w:lineRule="auto"/>${center ? '<w:jc w:val="center"/>' : ''}</w:pPr>${body}</w:p>`;
}

// Keep inline fields and checkboxes in their original paragraphs. One borderless
// row reserves the teacher's minimum for the whole group without extra controls.
export function answerGroup(content: string, height: number, keepTogether: boolean) {
  const margins = ['top', 'left', 'bottom', 'right']
    .map((side) => `<w:${side} w:w="0" w:type="dxa"/>`)
    .join('');
  const end = content.endsWith('</w:p>') ? '' : paragraph('', '', 0);
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblCellMar>${margins}</w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="${examBodyWidth}"/></w:tblGrid><w:tr><w:trPr>${keepTogether ? '<w:cantSplit/>' : ''}<w:trHeight w:val="${height}" w:hRule="atLeast"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${examBodyWidth}" w:type="dxa"/></w:tcPr>${content}${end}</w:tc></w:tr></w:tbl>`;
}

export function table(rows: string[][], height = 450, line = 270, headerHeight = height) {
  const width = Math.floor(examBodyWidth / rows[0].length);
  const edges = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((k) => `<w:${k} w:val="single" w:sz="5" w:color="828993"/>`)
    .join('');
  const grid = rows[0].map(() => `<w:gridCol w:w="${width}"/>`).join('');
  const body = rows
    .map((row, i) => {
      const minimum = i === 0 ? headerHeight : height;
      const header = i === 0 && rows.length > 1 ? '<w:tblHeader/>' : '';
      const cells = row
        .map(
          (content) =>
            `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:vAlign w:val="${minimum > 1000 ? 'top' : 'center'}"/></w:tcPr>${paragraph(content, '', 0, line)}</w:tc>`,
        )
        .join('');
      return `<w:tr><w:trPr>${minimum <= 1000 ? '<w:cantSplit/>' : ''}<w:trHeight w:val="${minimum}" w:hRule="atLeast"/>${header}</w:trPr>${cells}</w:tr>`;
    })
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${edges}</w:tblBorders><w:tblCellMar><w:top w:w="75" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="75" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${body}</w:tbl>`;
}

const pythonColor = (kind: string, token: string) => {
  if (kind.includes('String')) return '126544';
  if (kind === 'Comment') return '59697C';
  if (kind === 'Number') return '9E461E';
  if (/^(?:False|None|True)$/.test(token)) return 'B52D50';
  if (
    /^(?:and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/.test(
      token,
    )
  )
    return '6736A4';
  if (
    /^(?:print|bool|list|dict|range|int|str|float|tuple|len|set|sum|sorted|round|enumerate|zip|type|input|abs|open|max|min)$/.test(
      token,
    )
  )
    return '145889';
  return ink;
};

export class WordBody {
  private sequence = 0;
  field(name: string, content = run('____________', '7E8A99'), checkbox = false) {
    const id = ++this.sequence;
    const spec = checkbox
      ? '<w14:checkbox><w14:checked w14:val="0"/><w14:checkedState w14:val="2611" w14:font="Segoe UI Symbol"/><w14:uncheckedState w14:val="2610" w14:font="Segoe UI Symbol"/></w14:checkbox>'
      : '';
    return `<w:sdt><w:sdtPr><w:alias w:val="${xml(name)}"/><w:id w:val="${id}"/><w:tag w:val="response-${id}"/>${spec}</w:sdtPr><w:sdtContent>${content}</w:sdtContent></w:sdt>`;
  }
  python(value: string) {
    let out = '',
      pos = 0;
    const pattern = /\{\{([\w-]+)\}\}/g;
    // Parse once so multi-line strings retain their colour across line breaks.
    const spans: { from: number; to: number; color: string }[] = [];
    parser.parse(value).iterate({
      enter(node) {
        if (node.type.isAnonymous || node.node.firstChild) return;
        const color = pythonColor(node.name, value.slice(node.from, node.to));
        if (color === ink) return;
        // Slot markers can sit inside a docstring or a comment.
        let part = node.from;
        for (const marker of value.slice(node.from, node.to).matchAll(pattern)) {
          const start = node.from + marker.index;
          if (part < start) spans.push({ from: part, to: start, color });
          part = start + marker[0].length;
        }
        if (part < node.to) spans.push({ from: part, to: node.to, color });
      },
    });
    for (const m of value.matchAll(pattern))
      spans.push({ from: m.index, to: m.index + m[0].length, color: '' });
    for (const { from, to, color } of spans.sort((a, b) => a.from - b.from)) {
      if (from < pos) continue;
      out += run(value.slice(pos, from), ink, true);
      out += color
        ? run(value.slice(from, to), color, true)
        : this.field('Python', run('________', '657789', true));
      pos = to;
    }
    return out + run(value.slice(pos), ink, true);
  }
  inline(text: string) {
    const expressions: string[] = [];
    const { plainText: prose } = protectProblemMath(text, (source) => {
      const d = source.startsWith('$$') || source.startsWith('\\') ? 2 : 1;
      const math =
        equation(source.slice(d, -d), 'prompt') ??
        equation(parseMathFragments(source).find((t) => t.type === 'math')?.value ?? '', 'prompt');
      if (!math) throw new Error('无法转换公式');
      expressions.push(math.omml);
      return '';
    });
    return prose
      .split(
        /(SYNPROTECTEDMATH\d+TOKEN|\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\{\{[\w-]+\}\})/,
      )
      .map((s) => {
        const expr = s.match(/^SYNPROTECTEDMATH(\d+)TOKEN$/);
        if (expr) return expressions[Number(expr[1])] ?? run(s);
        if (s.startsWith('{{')) return this.field('Answer');
        if (s.startsWith('\x60') && s.endsWith('\x60')) return this.python(s.slice(1, -1));
        if (s.includes('SYNPROTECTEDMATH'))
          return s
            .split(/(SYNPROTECTEDMATH\d+TOKEN)/)
            .map((t) => {
              const ref = t.match(/^SYNPROTECTEDMATH(\d+)TOKEN$/);
              return ref
                ? expressions[Number(ref[1])]
                : run(t.replace(/^\*+|\*+$/g, ''), ink, false, true);
            })
            .join('');
        if (s.startsWith('**')) return run(s.slice(2, -2), ink, false, true);
        if (s.startsWith('*') && s.endsWith('*') && s.length > 2)
          return run(s.slice(1, -1), ink, false, false, true);
        return s ? run(s) : '';
      })
      .join('');
  }
  prose(value: string, props = '') {
    const blocks = repairProblemProseMath(value).split(
      /(?:^|\n)[ \t]*(?:\x60{3}|~~~)[^\n]*\n([\s\S]*?)\n[ \t]*(?:\x60{3}|~~~)[ \t]*(?=\n|$)/,
    );
    return blocks
      .map((block, i) => {
        if (i % 2) return paragraph(this.python(block), props, 80, 240);
        // PDF imports can omit the blank lines around a Markdown table.
        // Isolate its header, separator and body before splitting paragraphs.
        return block
          .replace(
            /^[ \t]*\|[^\n]*\|[ \t]*\n[ \t]*\|[- :|]+\|[ \t]*(?:\n[ \t]*\|[^\n]*\|[ \t]*)*/gm,
            '\n\n$&\n\n',
          )
          .trim()
          .split(/\n\s*\n/)
          .filter(Boolean)
          .map((part) => {
            const rows = part.split('\n');
            if (
              /^\s*\|[- :|]+\|/.test(rows[1] ?? '') &&
              rows.every((r) => r.trim().startsWith('|'))
            ) {
              return table(
                rows
                  .filter((_, n) => n !== 1)
                  .map((r) =>
                    r
                      .trim()
                      .slice(1, -1)
                      .split(/(?<!\\)\|/)
                      .map((t) => this.inline(t.trim().replaceAll('\\|', '|'))),
                  ),
              );
            }
            return paragraph(this.inline(part.replace(/^#{1,6}\s+/gm, '')), props);
          })
          .join('');
      })
      .join('');
  }
}
