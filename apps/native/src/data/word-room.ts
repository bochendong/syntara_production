import { browserAccountId, browserApp, stagingPreview } from './browser-runtime';
import workerUrl from './word-body.worker.ts?worker&url';

const warmKey = 'syntara.word.worker-runtime';
let warming: Promise<void> | undefined;

// The SDK starts its module worker after the engine is ready. Warm only its
// static runtime during layout, without starting a second worker or session.
export function warmWordWorker(entry: string) {
  if (!import.meta.env.PROD || !browserApp || warming) return;
  const name = document.querySelector<HTMLMetaElement>('meta[name="word-collaboration"]')?.content;
  if (!name || !/^word-collaboration-[\w-]{8}\.js$/.test(name)) return;
  // Avoid reading the entire cached response twice after a tab reload.
  // This hint holds only the asset fingerprint. Eviction is safe because
  // the worker always loads its own modules through the browser.
  try {
    if (sessionStorage.getItem(warmKey) === name) return;
  } catch {
    // Storage can be disabled. Still deduplicate within this page.
  }
  warming = fetch(new URL(name, entry), { mode: 'same-origin', priority: 'low' })
    .then(async (response) => {
      if (!response.ok || !response.body) throw Error('Worker runtime unavailable');
      // Drain the body into the HTTP cache without holding a second copy.
      await response.body.pipeTo(new WritableStream());
      try {
        sessionStorage.setItem(warmKey, name);
      } catch {
        // The successful response is already in the browser cache.
      }
    })
    .catch(() => {
      // A speculative load must never select offline mode or block opening.
      warming = undefined;
    });
}

export function wordRoom(
  workspace: string | undefined,
  id: string | undefined,
  version: number | undefined,
) {
  if (
    !browserApp ||
    stagingPreview ||
    !workspace ||
    !id ||
    version === undefined ||
    id.startsWith('handout:') ||
    typeof BroadcastChannel === 'undefined' ||
    typeof Worker === 'undefined'
  )
    return;
  const [accountId, courseId] = JSON.parse(workspace);
  if (!courseId || courseId === '__general_chat__' || accountId !== browserAccountId()) return;
  const client = crypto.randomUUID();
  const providerOptions = { accountId, courseId, id, version, client };
  let bus: BroadcastChannel | undefined;
  return {
    collaboration: {
      providerType: 'extension' as const,
      adapterId: 'syntara',
      documentId: 'word-' + encodeURIComponent(id),
      roomMode: 'create-or-join' as const,
      providerOptions,
    },
    workerUrls: { collaboration: new URL(workerUrl, location.href).href },
    listen(receive: (event: MessageEvent) => void) {
      bus = new BroadcastChannel(client);
      bus.onmessage = receive;
      return () => {
        bus?.close();
        bus = undefined;
      };
    },
    send(message: unknown) {
      bus?.postMessage(message);
    },
  };
}
