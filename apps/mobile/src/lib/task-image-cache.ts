import { sameImageOwner, type ImageOwner } from "./image-owner";
import type { loadAssetImage } from "./load-asset-image";

let nextScope = 0;
const MAX_DOWNLOADS = 2;

type Download = {
  start: () => Promise<void>;
  cancel: () => void;
};

// Keep only recent encoded images while this task is mounted. Credentials
// never become part of a React key, URL, native image cache or DOM prop.
export function createTaskImageCache(
  taskId: string,
  owner: ImageOwner | null,
  fetchImage: typeof loadAssetImage,
  currentOwner: () => ImageOwner | null,
  maxEntries = 8,
  maxEncodedSize = 8 * 1024 * 1024,
) {
  const entries = new Map<string, string>();
  const waiting = new Set<Download>();
  const active = new Set<Download>();
  let size = 0;
  let refillPending = false;

  const isCurrent = () =>
    owner !== null && sameImageOwner(owner, currentOwner());

  function read(uri: string) {
    const cached = entries.get(uri);
    if (cached) {
      entries.delete(uri);
      entries.set(uri, cached);
    }
    return cached;
  }

  function remember(uri: string, data: string) {
    if (entries.has(uri) || data.length > maxEncodedSize) return;
    entries.set(uri, data);
    size += data.length;
    while (entries.size > maxEntries || size > maxEncodedSize) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      size -= entries.get(oldest)!.length;
      entries.delete(oldest);
    }
  }

  function drain() {
    if (refillPending) return;
    while (active.size < MAX_DOWNLOADS && waiting.size) {
      const next = waiting.values().next().value!;
      waiting.delete(next);
      void next.start();
    }
  }

  return {
    isCurrent,
    key: JSON.stringify([taskId, ++nextScope]),
    async load(uri: string, signal?: AbortSignal): Promise<string | null> {
      if (!isCurrent() || signal?.aborted) return null;
      const cached = read(uri);
      if (cached) return cached;

      return new Promise((resolve) => {
        const controller = new AbortController();
        const download = { start, cancel };
        function finish(data: string | null) {
          signal?.removeEventListener("abort", cancel);
          resolve(data);
          if (!active.delete(download) || refillPending) return;
          if (!controller.signal.aborted) return drain();
          // Let all aborts from this viewport update remove queued work first.
          refillPending = true;
          queueMicrotask(() => {
            refillPending = false;
            drain();
          });
        }
        function cancel() {
          waiting.delete(download);
          controller.abort();
          finish(null);
        }
        async function start() {
          if (!isCurrent()) return finish(null);
          const hit = read(uri);
          if (hit) return finish(hit);
          active.add(download);
          const data = await fetchImage(uri, owner, controller.signal).catch(
            () => null,
          );
          if (controller.signal.aborted) return;
          if (!data || !isCurrent()) return finish(null);
          remember(uri, data);
          finish(data);
        }
        signal?.addEventListener("abort", cancel);
        waiting.add(download);
        drain();
      });
    },
    clear() {
      for (const download of waiting) download.cancel();
      for (const download of active) download.cancel();
      entries.clear();
      size = 0;
    },
  };
}
