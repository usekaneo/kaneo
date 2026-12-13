import { createContext, createRef } from "react";
import type { ViewInstance } from "react-native";

type Listener = (visible: boolean) => void;

export function createImageViewport() {
  const root = createRef<ViewInstance>();
  const measurements = new Set<() => void>();
  let offset = 0;
  let height = 0;
  const images = new Map<
    Listener,
    { y: number; bottom: number; visible: boolean }
  >();
  const near = (y: number, bottom: number) =>
    height > 0 && y <= offset + height + 240 && bottom >= offset - 240;

  return {
    root,
    onContentSizeChange() {
      for (const measure of measurements) measure();
    },
    onResize(measure: () => void) {
      measurements.add(measure);
      return () => {
        measurements.delete(measure);
      };
    },
    resize(size: number) {
      this.move(offset, size);
    },
    move(top: number, size: number) {
      offset = top;
      height = size;
      for (const [notify, image] of images) {
        const visible = near(image.y, image.bottom);
        if (image.visible !== visible) {
          image.visible = visible;
          notify(visible);
        }
      }
    },
    observe(y: number, size: number, notify: Listener) {
      const bottom = y + size;
      const visible = near(y, bottom);
      images.set(notify, { y, bottom, visible });
      notify(visible);
      return () => {
        images.delete(notify);
      };
    },
  };
}

export const ImageViewport = createContext<ReturnType<
  typeof createImageViewport
> | null>(null);
