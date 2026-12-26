import { browserAccountId, browserApp, stagingPreview } from './browser-runtime';
import workerUrl from './word-body.worker.ts?worker&url';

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
