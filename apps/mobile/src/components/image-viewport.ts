import { createContext, createRef } from "react";
import type { ViewInstance } from "react-native";

import type { createTaskImageCache } from "@/lib/task-image-cache";

const MARGIN = 240;
type EditorListener = (top: number, bottom: number) => void;

type Listener = (visible: boolean) => void;

export function createImageViewport() {
  const root = createRef<ViewInstance>();
  const measurements = new Set<() => void>();
  let editor: { y: number; height: number } | undefined;
  let editorListener: EditorListener | undefined;
  let offset = 0;
  let height = 0;
  const images = new Map<
    Listener,
    { y: number; bottom: number; visible: boolean }
  >();
  const near = (y: number, bottom: number) =>
    height > 0 && y <= offset + height + MARGIN && bottom >= offset - MARGIN;

  let lastTop = -1;
  let lastBottom = -1;
  function updateEditor(force = false) {
    if (!editor || !editorListener) return;
    const visible = near(editor.y, editor.y + editor.height);
    const top = visible ? Math.max(0, offset - editor.y - MARGIN) : 0;
    const bottom = visible
      ? Math.min(editor.height, offset - editor.y + height + MARGIN)
      : 0;
    // Scrolling through comments usually leaves the entire editor offscreen.
    if (!force && top === lastTop && bottom === lastBottom) return;
    lastTop = top;
    lastBottom = bottom;
    editorListener(top, bottom);
  }

  return {
    root,
    updateEditor,
    editorLayout(y: number, size: number) {
      editor = { y, height: size };
      updateEditor(true);
    },
    observeEditor(listener: EditorListener) {
      editorListener = listener;
      updateEditor(true);
      return () => {
        editorListener = undefined;
      };
    },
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
      updateEditor();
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

export type TaskImageViewport = ReturnType<typeof createImageViewport> & {
  cache: ReturnType<typeof createTaskImageCache>;
};
export const ImageViewport = createContext<TaskImageViewport | null>(null);
