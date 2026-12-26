import type { Editor } from "@tiptap/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";

export function useCodeBlockCopy(
  editor: Editor | null,
  position: number | undefined,
) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<{
    editor: Editor;
    position: number;
  } | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(null), 1400);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  async function copyHoveredCodeBlock() {
    if (!editor || editor.isDestroyed || position === undefined) return;
    const { doc } = editor.state;
    if (position < 0 || position >= doc.content.size) return;
    const node = doc.nodeAt(position);
    if (node?.type.name !== "codeBlock" || !node.textContent) return;
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied({ editor, position });
    } catch {
      toast.error(t("tasks:shortcuts.copyFailed"));
    }
  }

  return {
    isCodeCopied: copied?.editor === editor && copied.position === position,
    copyHoveredCodeBlock,
  };
}
