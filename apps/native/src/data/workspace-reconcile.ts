export type Bucket = 'file' | 'folder' | 'chat' | 'handout';
export type Ref = { bucket: Bucket; id: string };
export type Details = Record<string, unknown>;
export type RemoteFile = Ref & {
  metadata: Details;
  revision: number;
  deleted: boolean;
  size: number;
  sha256: string;
};
export type SyncStamp = Ref & {
  scope: string;
  revision: number;
  local: string | null;
};
export type SyncEntry = Ref & {
  local?: Details;
  remote?: RemoteFile;
  stamp?: SyncStamp;
};

// Each edit changes savedAt, the folder/name, or the associated conversations.
// Compare metadata independent of JSONB key order. Never compare clocks across devices.
export function signature(details?: Details) {
  if (!details) return null;
  return JSON.stringify(details, Object.keys(details).sort());
}

// A missing listing item is not a deletion. The stamp is committed in the same
// database as the file. Its presence distinguishes a local removal from a fresh device.
export function planChange(
  { bucket, local, remote, stamp }: SyncEntry,
  canManageHandouts: boolean,
) {
  const changed = signature(local) !== (stamp?.local ?? null);
  const writable = bucket !== 'handout' || canManageHandouts;
  // A handout can be moved to a restricted folder after a student cached it.
  if (!remote && !writable && stamp) return 'skip';
  if (!remote) return stamp ? 'retry' : local ? (writable ? 'create' : 'keep-private') : 'skip';
  if (stamp && remote.revision < stamp.revision) return 'retry';
  // A tab can still save its editor after another tab has synced a deletion.
  if (remote.deleted && changed && local) return 'conflict';
  if (stamp && remote.revision === stamp.revision) {
    // A role change can alter the projection without a new file revision.
    if (
      !changed &&
      bucket === 'handout' &&
      !remote.deleted &&
      local?.activities !== remote.metadata?.activities
    )
      return 'pull';
    if (!changed) return 'skip';
    if (!writable) return local ? 'conflict' : 'pull';
    return local ? 'push' : 'delete';
  }
  if (!changed) return remote.deleted ? 'remove' : 'pull';
  if (!local) return remote.deleted ? 'remove' : 'pull';
  // Both sides changed. Preserve local bytes under a new personal ID, including
  // when a newer remote tombstone arrives. The old ID is never resurrected.
  return 'conflict';
}

export const MAX_CLOUD_FILE_BYTES = 25 * 1024 * 1024;

// A note must already have a personal cloud copy before another device can watch it.
// Keep live ink available during a normal save while its next acknowledgement is pending.
export function canShareInk(details: Details, stamp?: SyncStamp) {
  return (
    details.kind === 'ink' &&
    !details.accessRevoked &&
    Number(details.byteLength) <= MAX_CLOUD_FILE_BYTES &&
    stamp?.bucket === 'file' &&
    stamp.revision > 0 &&
    !!stamp.local
  );
}

// Only the revision acknowledged for this exact local snapshot is safe to show as synced.
export function syncLabel(details: Details, stamp?: SyncStamp) {
  if (stamp && stamp.revision > 0 && stamp.local === signature(details)) return '已同步';
  if (Number(details.byteLength) > MAX_CLOUD_FILE_BYTES) return '超过 25 MB，仅存本机';
  return '已存本机，待同步';
}
