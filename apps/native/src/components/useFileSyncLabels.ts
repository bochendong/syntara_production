import { useState, useEffect } from 'react';
import { liveQuery, type Dexie } from 'dexie';
import { canShareInk, syncLabel, type SyncStamp, type Details } from '../data/workspace-reconcile';

type Entry = Details & { scope: string; id: string };
// Observe only metadata and acknowledgements, never the document or image bytes.
export function useFileSyncLabels(db: Dexie, scope: string, enabled: boolean) {
  return useFileSyncState(db, scope, enabled)?.labels;
}

export function useFileSyncState(db: Dexie, scope: string, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    liveInk: Set<string>;
    labels: Map<string, string>;
    savedAt: Map<string, number>;
  }>();
  useEffect(() => {
    if (!enabled) return;
    const sub = liveQuery(() =>
      db.transaction('r', ['files', 'cloud'], async () => {
        const rows = await db.table<Entry>('files').where('scope').equals(scope).toArray();
        const stamps = await db.table<SyncStamp>('cloud').where('scope').equals(scope).toArray();
        const index = new Map(stamps.map((s) => [s.id, s]));
        const labels = new Map<string, string>();
        const liveInk = new Set<string>();
        const savedAt = new Map<string, number>();
        for (const { scope: _scope, id, ...details } of rows) {
          const stamp = index.get(id);
          labels.set(id, syncLabel(details, stamp));
          if (canShareInk(details, stamp)) liveInk.add(id);
          if (
            (details.kind === 'doc' || details.kind === 'ink' || details.kind === undefined) &&
            typeof details.savedAt === 'number'
          )
            savedAt.set(id, details.savedAt);
        }
        return { scope, labels, savedAt, liveInk };
      }),
    ).subscribe({ next: setSnapshot, error: () => setSnapshot(undefined) });
    return () => sub.unsubscribe();
  }, [db, scope, enabled]);
  return enabled && snapshot?.scope === scope ? snapshot : undefined;
}
