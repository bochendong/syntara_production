// A4 portrait (210 × 297 mm) in Word twips. The viewport only sets zoom.
export const examPaper = {
  width: 11906,
  height: 16838,
  side: 1440,
  vertical: 1120,
  // One inch from the page edge to the question, below the running title and rule.
  topWithHeader: 1440,
  header: 540,
} as const;
export const examBodyWidth = examPaper.width - 2 * examPaper.side;
export const examMarksPosition = examBodyWidth - 20;

// Word questions only need the score label, not the exam edition catalog.
export function marksText(marks: number, zh: boolean) {
  return zh ? '[' + marks + ' 分]' : '[' + marks + (marks === 1 ? ' mark]' : ' marks]');
}

// A short written response starts with about ten lines of writing space.
export const answerBoxInset = 210;
export const answerBoxHeight = 4800;
