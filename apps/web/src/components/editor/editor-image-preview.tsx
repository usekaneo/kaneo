import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { Dialog, DialogPopup } from "@/components/ui/dialog";

export function EditorImagePreview({
  editor,
  fallbackAlt,
}: {
  editor: Editor | null;
  fallbackAlt: string;
}) {
  const [previewImage, setPreviewImage] = useState<{
    src: string;
    alt: string;
  } | null>(null);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    function openPreview(event: MouseEvent) {
      const { target } = event;
      if (
        !(target instanceof HTMLImageElement) ||
        !target.classList.contains("kaneo-editor-image")
      )
        return;
      event.preventDefault();
      setPreviewImage({
        src: target.currentSrc || target.src,
        alt: target.alt || fallbackAlt,
      });
    }
    const dom = editor.view.dom;
    dom.addEventListener("click", openPreview);
    return () => dom.removeEventListener("click", openPreview);
  }, [editor, fallbackAlt]);

  return (
    <Dialog
      open={Boolean(previewImage)}
      onOpenChange={(open) => {
        if (!open) setPreviewImage(null);
      }}
    >
      <DialogPopup
        aria-label={previewImage?.alt ?? fallbackAlt}
        className="w-auto max-w-6xl border-0 bg-transparent p-0 shadow-none before:hidden"
        showCloseButton={false}
        bottomStickOnMobile={false}
      >
        {previewImage && (
          <div className="flex max-h-[90vh] items-center justify-center">
            <img
              src={previewImage.src}
              alt={previewImage.alt}
              className="max-h-[85vh] max-w-[92vw] rounded-xl border border-white/12 bg-black/30 object-contain shadow-2xl"
            />
          </div>
        )}
      </DialogPopup>
    </Dialog>
  );
}
