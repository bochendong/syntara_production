import type { NotePage } from './paper-ink';

// Keep the existing IndexedDB key so pre-sync drafts are picked up. The first
// part labels the local sheet, but every part shares one question stream.
export function bankInkIdentity(scope: string) {
  if (!scope.startsWith('bank:')) return;
  try {
    const key = JSON.parse(scope.slice(5));
    if (!Array.isArray(key) || key.length !== 2 || typeof key[0] !== 'string') return;
    const draft = JSON.parse(key[0]);
    if (!Array.isArray(draft) || draft.length !== 5) return;
    const [owner, round, courseId, id, version] = draft;
    // Preview, classroom and device-local mistake rounds aren't ordinary practice.
    if (round !== null && (typeof round !== 'string' || !/^bank-round-[1-9]\d*$/.test(round)))
      return;
    const resetAt = round === null ? 0 : Number(round.slice('bank-round-'.length));
    if (
      typeof owner !== 'string' ||
      !owner.startsWith('exam:') ||
      !owner.slice(5) ||
      typeof courseId !== 'string' ||
      !courseId ||
      typeof id !== 'string' ||
      !id ||
      !Number.isSafeInteger(version) ||
      version < 0 ||
      !Number.isSafeInteger(resetAt)
    )
      return;
    return { accountId: owner.slice(5), courseId, id, version, resetAt, audience: 'bank' as const };
  } catch {
    return;
  }
}

export function lessonInkIdentity(scope: string) {
  if (scope.startsWith('bank:')) return bankInkIdentity(scope);
  const match = /^syntara\.lesson\.(?:(teacher|preview)\.)?v1:/.exec(scope);
  if (!match) return;
  try {
    const [workspace, id, version] = JSON.parse(scope.slice(match[0].length));
    const [accountId, courseId] = JSON.parse(workspace);
    if (
      typeof accountId !== 'string' ||
      !accountId ||
      typeof courseId !== 'string' ||
      !courseId ||
      typeof id !== 'string' ||
      !id.startsWith('handout:') ||
      !Number.isSafeInteger(version)
    )
      return;
    return { accountId, courseId, id, version, audience: match[1] ?? 'student' };
  } catch {
    return;
  }
}

// Every stroke is immutable. Erasing part of it or moving it creates new IDs.
// Only remove strokes previously seen by BOTH sides, never unseen offline work.
export function inkDifference(base: string[], local: string[], remote: string[]) {
  const known = new Set(base);
  const here = new Set(local);
  const there = new Set(remote);
  return {
    add: remote.filter((id) => !known.has(id) && !here.has(id)),
    remove: local.filter((id) => known.has(id) && !there.has(id)),
  };
}

// Scratch sheets are insert-only. Preserve the remote order and insert any
// locally added pages just before their next known neighbour.
export function mergeInkPages(remote: NotePage[], local: NotePage[]) {
  const result = remote.slice();
  const present = new Set(remote.map((n) => n.id));
  let at = result.length;
  for (let i = local.length - 1; i >= 0; i--) {
    const page = local[i];
    if (present.has(page.id)) at = result.findIndex((n) => n.id === page.id);
    else result.splice(at, 0, page);
  }
  return result;
}
