import type { createTaskImageCache } from "@/lib/task-image-cache";

// Only the request ID and URI cross from the DOM. Keep cancellation
// handles on the native side across WebView reloads.
export function createEditorImageRequests(
  cache: ReturnType<typeof createTaskImageCache>,
) {
  const requests = new Map<string, AbortController>();

  return {
    async loadImage(uri: string, id: string) {
      if (requests.has(id)) return null;
      const controller = new AbortController();
      requests.set(id, controller);
      try {
        const data = await cache.load(uri, controller.signal);
        return !controller.signal.aborted && cache.isCurrent() ? data : null;
      } finally {
        requests.delete(id);
      }
    },
    async cancelImages(ids: string[]) {
      for (const id of ids) requests.get(id)?.abort();
    },
    clear() {
      for (const controller of requests.values()) controller.abort();
    },
  };
}
