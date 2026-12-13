import type { createTaskImageCache } from "@/lib/task-image-cache";

// Only the request number and URI cross from the DOM. Keep cancellation
// handles on the native side, scoped to this WebView.
export function createEditorImageRequests(
  cache: ReturnType<typeof createTaskImageCache>,
) {
  const requests = new Map<number, AbortController>();

  return {
    async loadImage(uri: string, id: number) {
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
    async cancelImage(id: number) {
      requests.get(id)?.abort();
    },
    clear() {
      for (const controller of requests.values()) controller.abort();
    },
  };
}
