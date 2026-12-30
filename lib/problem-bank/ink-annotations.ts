/** Positions are normalized within an answer crop, never the original viewport. */
export type InkAnnotation = {
  page: number;
  x: number;
  y: number;
  correct: boolean;
  note: string;
};

export function inkAnnotations(raw: unknown, pages: number): InkAnnotation[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 48).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const { page, x, y, correct, note } = item;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > pages ||
      ![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
      typeof correct !== 'boolean' ||
      typeof note !== 'string' ||
      !note.trim()
    )
      return [];
    return [{ page, x, y, correct, note: note.trim().slice(0, 200) }];
  });
}
