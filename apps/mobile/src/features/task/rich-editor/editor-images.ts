type ImageRequest = {
  dom: HTMLImageElement;
  load: (id: string) => Promise<string | null>;
  attempted: boolean;
  requestId?: string;
};

export function createEditorImages(
  cancelImages: (ids: string[]) => Promise<void>,
) {
  const images = new Set<ImageRequest>();
  const retired: string[] = [];
  let top = 0;
  let bottom = 0;
  let scheduled = false;
  let loading = 0;

  function retire(image: ImageRequest) {
    image.attempted = false;
    const id = image.requestId;
    if (id === undefined) return;
    image.requestId = undefined;
    loading--;
    retired.push(id);
  }

  function refresh() {
    if (scheduled || (!images.size && !retired.length)) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const visible: ImageRequest[] = [];
      for (const image of images) {
        const { dom } = image;
        if (!dom.isConnected) {
          retire(image);
          continue;
        }
        const rect = dom.getBoundingClientRect();
        if (
          top >= bottom ||
          rect.top + window.scrollY > bottom ||
          rect.bottom + window.scrollY < top
        ) {
          retire(image);
          if (dom.src) {
            // Evict the data URL without moving the caret or subsequent rows.
            dom.style.minHeight = rect.height + "px";
            dom.removeAttribute("src");
          }
        } else if (!image.attempted) {
          visible.push(image);
        }
      }

      // Separate bridge calls can refill a native slot between cancellations.
      if (retired.length) void cancelImages(retired.splice(0)).catch(() => {});

      // Also bound transfers of cached data URLs across the bridge.
      for (const image of visible) {
        if (loading >= 2) break;
        // A reloaded WebView shares the native map with pending requests.
        const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
        image.requestId = id;
        image.attempted = true;
        loading++;
        void image
          .load(id)
          .catch(() => null)
          .then((data) => {
            if (image.requestId !== id) return;
            image.requestId = undefined;
            loading--;
            if (data && image.dom.isConnected) image.dom.src = data;
            refresh();
          });
      }
    });
  }

  return {
    refresh,
    move(start: number, end: number) {
      top = start;
      bottom = end;
      refresh();
    },
    observe(dom: HTMLImageElement, load: ImageRequest["load"]) {
      dom.style.minHeight = "120px";
      dom.onload = () => {
        if (!dom.src) return;
        dom.style.minHeight = "";
        refresh();
      };
      const image = { dom, load, attempted: false };
      images.add(image);
      refresh();
      return () => {
        dom.onload = null;
        images.delete(image);
        retire(image);
        refresh();
      };
    },
  };
}
