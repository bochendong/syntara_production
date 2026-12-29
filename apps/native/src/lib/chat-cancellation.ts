// Device commands and local document reads may finish after the user presses
// Stop. Release the composer immediately and ignore that result.
export async function untilStopped<T>(signal: AbortSignal, request: Promise<T>): Promise<T> {
  let stop: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
  });
  try {
    return await Promise.race([cancelled, request]);
  } finally {
    signal.removeEventListener('abort', stop!);
  }
}
