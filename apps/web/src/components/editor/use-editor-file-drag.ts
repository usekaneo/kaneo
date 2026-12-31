import { type DragEvent, useEffect, useState } from "react";

function hasFiles(event: DragEvent) {
  return (
    event.dataTransfer?.types?.includes("Files") ||
    Array.from(event.dataTransfer?.items ?? []).some(
      (item) => item.kind === "file",
    )
  );
}

export function useEditorFileDrag(enabled: boolean) {
  const [depth, setDepth] = useState(0);
  useEffect(() => {
    if (!enabled) setDepth(0);
  }, [enabled]);

  const dragHandlers = {
    onDragEnter(event: DragEvent) {
      if (!enabled || !hasFiles(event)) return;
      event.preventDefault();
      setDepth((current) => current + 1);
    },
    onDragOver(event: DragEvent) {
      if (!enabled || !hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      if (!depth) setDepth(1);
    },
    // The browser may already have cleared dataTransfer on leave or drop.
    onDragLeave() {
      setDepth((current) => Math.max(0, current - 1));
    },
    onDrop() {
      setDepth(0);
    },
  };
  return { isDragActive: enabled && depth > 0, dragHandlers };
}
