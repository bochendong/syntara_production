// A native text field has one caret, selection and undo stack. Keep its lines
// contiguous across sheet boundaries (Word's hidden white space view). Between
// separate blocks we can leave a full page gap and move the whole heading.
export function continuationLayout(
  pageHeight: number,
  topMargin: number,
  bottomMargin: number,
  answerEnd: number,
  notes: boolean,
) {
  const limit = pageHeight - bottomMargin;
  const body = limit - topMargin;
  const pagesFor = (end: number) => Math.max(0, Math.ceil((end - limit - 1) / body));
  const answerPages = pagesFor(answerEnd);
  const lastLine = limit + answerPages * body;
  const moveNotes = notes && lastLine - answerEnd < 118;
  const gap = moveNotes ? bottomMargin + 16 + topMargin : 0;
  const notesTop = moveNotes ? lastLine + gap : answerEnd + 22;
  const notesHeight = moveNotes ? body : lastLine - notesTop;
  return {
    notesTop,
    notesHeight,
    breakAt: moveNotes ? lastLine + bottomMargin : undefined,
    body,
    extraHeight(notesContent: number) {
      const end = notes ? notesTop + notesContent - gap : answerEnd;
      return pagesFor(end) * body + gap;
    },
  };
}
