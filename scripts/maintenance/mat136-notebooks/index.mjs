import * as integration from './integration.mjs';
import * as methods from './methods.mjs';
import * as sequencesAndIntegrals from './sequences-and-integrals.mjs';
import * as series from './series.mjs';

const IMPORT_VERSION = 'mat136-curated-markdown-sections-2026-06-12';

export const NOTEBOOKS = [
  {
    lectureNo: '01',
    file: '01_Definite_Integral.pdf',
    notebookId: 'queue-mat136-01-definite-integral',
    label: '定积分',
  },
  {
    lectureNo: '02',
    file: '02_换元法.pdf',
    notebookId: 'queue-mat136-02-substitution',
    label: '换元法',
  },
  {
    lectureNo: '03',
    file: '03_逆换元法.pdf',
    notebookId: 'queue-mat136-03-inverse-substitution',
    label: '逆换元法',
  },
  {
    lectureNo: '04',
    file: '04_Area_Volume_学生版.pdf',
    notebookId: 'queue-mat136-04-area-volume',
    label: '面积与体积',
  },
  {
    lectureNo: '05',
    file: '05分步积分.pdf',
    notebookId: 'queue-mat136-05-integration-by-parts',
    label: '分部积分',
  },
  {
    lectureNo: '06',
    file: '06_Partical_fictions.pdf',
    notebookId: 'queue-mat136-06-differential-equations',
    label: '微分方程',
  },
  {
    lectureNo: '07',
    file: '07_Sequence.pdf',
    notebookId: 'queue-mat136-07-sequence',
    label: '数列',
  },
  {
    lectureNo: '08',
    file: '08_ Improper integrals .pdf',
    notebookId: 'queue-mat136-08-improper-integrals',
    label: '反常积分',
  },
  {
    lectureNo: '09',
    file: '09_Series.pdf',
    notebookId: 'queue-mat136-09-series',
    label: '级数',
  },
  {
    lectureNo: '10',
    file: '10_幂级数.pdf',
    notebookId: 'queue-mat136-10-power-series',
    label: '幂级数',
  },
  {
    lectureNo: '11',
    file: '11_Taylor_series.pdf',
    notebookId: 'queue-mat136-11-taylor-series',
    label: '泰勒级数',
  },
];

export const CURATED_SECTIONS = {
  ...integration.concepts,
  ...methods.concepts,
  ...sequencesAndIntegrals.concepts,
  ...series.concepts,
};
const EXAMPLE_SECTIONS = {
  ...integration.examples,
  ...methods.examples,
  ...sequencesAndIntegrals.examples,
  ...series.examples,
};

function summarize(markdown) {
  return markdown
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$]+\$/g, ' ')
    .replace(/[^\p{Script=Han}A-Za-z0-9，。！？、；：,.!?;:()[\]\s+\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

function validateSection(notebookId, sectionData) {
  const badPatterns = [
    { pattern: /```/, message: 'contains fenced code block' },
    { pattern: /^\s*[*-]\s*$/m, message: 'contains orphan list marker' },
    { pattern: /\n {4,}\S/, message: 'contains indented code-like line' },
    {
      pattern: /Although this formula|The Variable does not matter/i,
      message: 'contains raw PDF English text',
    },
  ];
  for (const { pattern, message } of badPatterns) {
    if (pattern.test(sectionData.markdown)) {
      throw new Error(`${notebookId} ${sectionData.title}: ${message}`);
    }
  }
}

export function buildSections(meta) {
  const conceptualSections = CURATED_SECTIONS[meta.notebookId];
  const exampleSections = EXAMPLE_SECTIONS[meta.notebookId];
  if (!conceptualSections) throw new Error(`Missing curated sections for ${meta.notebookId}`);
  if (!exampleSections) throw new Error(`Missing example sections for ${meta.notebookId}`);
  const sections = [...conceptualSections, ...exampleSections];

  return sections.map((item, index) => {
    validateSection(meta.notebookId, item);
    return {
      title: `${meta.lectureNo} · ${item.title}`,
      order: index,
      markdown: item.markdown,
      summary: item.summary || summarize(item.markdown),
      sourceMeta: {
        sourceKind: 'curated-mat136-markdown',
        sourcePath: `queue/MAT136/${meta.file}`,
        importVersion: IMPORT_VERSION,
        lectureNo: meta.lectureNo,
        lectureLabel: meta.label,
      },
    };
  });
}
