import type { NotePage } from './paper-ink';

export function lessonInkIdentity(scope: string) {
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
