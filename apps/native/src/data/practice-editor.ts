import type { LocalProblemDocument } from '../domain/models';

/** Only the editor is round-specific. History and assessed progress keep all attempts. */
export function editorAttempts(document: LocalProblemDocument | null, mistakeRoundId?: string) {
  return (document?.attempts ?? []).filter(
    (attempt) => (attempt.result?.mistakeRoundId ?? undefined) === mistakeRoundId,
  );
}
