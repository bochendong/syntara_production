import { useEffect, useRef, useState } from 'react';
import { InkLiveSession, type InkLiveState } from '../data/ink-live';
import { inkLiveRelay } from '../data/platform-api-client';
import { platformAvailable, stagingPreview } from '../data/browser-runtime';
import type { LiveDocument } from '../lib/ink-feed';

type Shared = InkLiveState & { session: InkLiveSession | null };
const ALONE: Shared = { watchers: [], source: null, session: null };

function deviceName() {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPhone/i.test(userAgent)) return 'iPhone';
  if (/iPad/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1))
    return 'iPad';
  return /Macintosh/i.test(userAgent) ? 'Mac' : '另一台设备';
}

/** Shares a saved note live with the account's other devices that have it open. */
export function useInkLive(
  id: string,
  enabled: boolean,
  document: LiveDocument | null,
  dirty: boolean,
) {
  const [state, setState] = useState(ALONE);
  const session = useRef<InkLiveSession | null>(null);
  const latest = useRef({ document, dirty });
  useEffect(() => {
    latest.current = { document, dirty };
    if (document) session.current?.publish(document, dirty);
  }, [document, dirty]);
  const ready = enabled && !!document && !stagingPreview && platformAvailable();
  useEffect(() => {
    if (!ready) return;
    const next = new InkLiveSession(id, deviceName(), inkLiveRelay, (live) =>
      setState({ ...live, session: next }),
    );
    session.current = next;
    if (latest.current.document) next.publish(latest.current.document, latest.current.dirty);
    return () => {
      next.close();
      session.current = null;
      setState(ALONE);
    };
  }, [id, ready]);
  return {
    ...(ready ? state : ALONE),
    // The writer can begin before the relay reports any other devices.
    getSession: () => session.current,
  };
}
