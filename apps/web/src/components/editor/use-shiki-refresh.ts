import type { Editor } from "@tiptap/core";
import { useEffect } from "react";
import type { Highlighter } from "shiki";
import { SHIKI_CODEBLOCK_REFRESH_META } from "@/components/task/extensions/shiki-code-block";

export function useShikiRefresh(
  editor: Editor | null,
  highlighter: Highlighter | null,
) {
  useEffect(() => {
    if (!editor || !highlighter) return;
    const refresh = () => {
      if (editor.isDestroyed) return;
      editor.view.dispatch(
        editor.state.tr.setMeta(SHIKI_CODEBLOCK_REFRESH_META, true),
      );
    };
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, { attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [editor, highlighter]);
}
