type ImageRequest = {
  dom: HTMLImageElement;
  load: () => Promise<string | null>;
  attempted: boolean;
  loading: boolean;
};

export function createEditorImages() {
  const images = new Set<ImageRequest>();
  let top = 0;
  let bottom = 0;
  let scheduled = false;
  let loading = 0;

  function refresh() {
    if (scheduled || !images.size) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      for (const image of images) {
        const { dom } = image;
        if (!dom.isConnected) continue;
        const rect = dom.getBoundingClientRect();
        if (
          top >= bottom ||
          rect.top + window.scrollY > bottom ||
          rect.bottom + window.scrollY < top
        ) {
          image.attempted = false;
          if (dom.src) {
            // Evict the data URL without moving the caret or subsequent rows.
            dom.style.minHeight = rect.height + "px";
            dom.removeAttribute("src");
          }
          continue;
        }
        if (image.attempted || image.loading || loading >= 2) continue;
        image.loading = true;
        image.attempted = true;
        loading++;
        void image
          .load()
          .catch(() => null)
          .then((data) => {
            loading--;
            image.loading = false;
            if (data && images.has(image) && image.attempted && dom.isConnected)
              dom.src = data;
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
      const image = { dom, load, attempted: false, loading: false };
      images.add(image);
      refresh();
      return () => {
        dom.onload = null;
        images.delete(image);
      };
    },
  };
}
