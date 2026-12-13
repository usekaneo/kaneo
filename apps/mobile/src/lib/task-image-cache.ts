import type { loadAssetImage } from "./load-asset-image";
import type { Session } from "./session";

let nextScope = 0;

// Keep only recent encoded images while this task is mounted. Credentials
// never become part of a React key, URL, native image cache or DOM prop.
export function createTaskImageCache(
  taskId: string,
  owner: Session,
  fetchImage: typeof loadAssetImage,
  maxEntries = 8,
  maxEncodedSize = 8 * 1024 * 1024,
) {
  const entries = new Map<string, string>();
  const pending = new Set<AbortController>();
  let size = 0;
  return {
    key: JSON.stringify([taskId, ++nextScope]),
    async load(uri: string, session: Session | null, signal?: AbortSignal) {
      if (session !== owner || signal?.aborted) return null;
      const cached = entries.get(uri);
      if (cached) {
        entries.delete(uri);
        entries.set(uri, cached);
        return cached;
      }

      const controller = new AbortController();
      const cancel = () => controller.abort();
      pending.add(controller);
      signal?.addEventListener("abort", cancel);
      try {
        const data = await fetchImage(uri, owner, controller.signal);
        if (!data || controller.signal.aborted) return null;
        if (!entries.has(uri) && data.length <= maxEncodedSize) {
          entries.set(uri, data);
          size += data.length;
          while (entries.size > maxEntries || size > maxEncodedSize) {
            const oldest = entries.keys().next().value;
            if (!oldest) break;
            size -= entries.get(oldest)!.length;
            entries.delete(oldest);
          }
        }
        return data;
      } finally {
        pending.delete(controller);
        signal?.removeEventListener("abort", cancel);
      }
    },
    clear() {
      for (const controller of pending) controller.abort();
      pending.clear();
      entries.clear();
      size = 0;
    },
  };
}
