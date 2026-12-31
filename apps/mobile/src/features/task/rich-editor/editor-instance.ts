import { createRef } from "react";

import type { EditorCommand, EditorFormatState } from "./editor-commands";
import { createFormatStore } from "./format-store";
import type { RichEditorHandle } from "./rich-editor-dom";

type EditorEvents = {
  change: (markdown: string) => void;
  flush: () => Promise<void>;
  setFocusedKey: (key: string | null) => void;
};

// Expo binds the imperative proxy to the WebView that created it. Its
// asynchronous events can arrive after a replacement has taken focus.
export function createEditorInstance(key: string) {
  const ref = createRef<RichEditorHandle>();
  const formats = createFormatStore();
  let events: EditorEvents | null = null;

  return {
    connect(next: EditorEvents) {
      events = next;
      return () => {
        events = null;
      };
    },
    editor: {
      key,
      ref,
      formats,
      async onChange(markdown: string) {
        events?.change(markdown);
      },
      async onFormatChange(state: EditorFormatState) {
        if (events) formats.set(state);
      },
      async onFocusChange(focused: boolean) {
        events?.setFocusedKey(focused ? key : null);
        if (!focused) await events?.flush();
      },
      run: (command: EditorCommand) => ref.current?.run(command),
      blur: () => ref.current?.blur(),
    },
  };
}
