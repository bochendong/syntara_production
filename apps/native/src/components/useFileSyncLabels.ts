import { useState, useEffect } from 'react';
import { liveQuery, type Dexie } from 'dexie';
import { syncLabel, type SyncStamp, type Details } from '../data/workspace-reconcile';

type Entry = Details & { scope: string; id: string };
// Observe only metadata and acknowledgements, never the document or image bytes.
export function useFileSyncLabels(db: Dexie, scope: string, enabled: boolean) {
  const [snapshot, setSnapshot] = useState<{ scope: string; labels: Map<string, string> }>();
  useEffect(() => {
    if (!enabled) return;
    const sub = liveQuery(() =>
      db.transaction('r', ['files', 'cloud'], async () => {
        const rows = await db.table<Entry>('files').where('scope').equals(scope).toArray();
        const stamps = await db.table<SyncStamp>('cloud').where('scope').equals(scope).toArray();
        const index = new Map(stamps.map((s) => [s.id, s]));
        const labels = new Map<string, string>();
        for (const { scope: _scope, id, ...details } of rows)
          labels.set(id, syncLabel(details, index.get(id)));
        return { scope, labels };
      }),
    ).subscribe({ next: setSnapshot, error: () => setSnapshot(undefined) });
    return () => sub.unsubscribe();
  }, [db, scope, enabled]);
  return enabled && snapshot?.scope === scope ? snapshot.labels : undefined;
}
