import { expect, it, vi } from "vite-plus/test";

import { emptyFormatState } from "./editor-commands";
import { createEditorInstance } from "./editor-instance";

it("returns to the composer without a blur and ignores retired WebView events", async () => {
  let focusedKey: string | null = null;
  const events = {
    change: vi.fn(),
    flush: vi.fn(async () => {}),
    setFocusedKey: (key: string | null) => {
      focusedKey = key;
    },
  };
  const old = createEditorInstance("first");
  const disconnect = old.connect(events);
  await old.editor.onFocusChange(true);
  await old.editor.onFormatChange({ ...emptyFormatState, bold: true });
  expect(focusedKey).toBe(old.editor.key);
  expect(old.editor.formats.get().bold).toBe(true);
  disconnect();

  const next = createEditorInstance("second");
  next.connect(events);
  expect(focusedKey).not.toBe(next.editor.key);
  expect(next.editor.ref).not.toBe(old.editor.ref);
  expect(next.editor.formats.get()).toEqual(emptyFormatState);
  await next.editor.onFocusChange(true);
  await old.editor.onFocusChange(false);
  await old.editor.onFocusChange(true);
  await old.editor.onFormatChange({ ...emptyFormatState, italic: true });
  await old.editor.onChange("stale");
  expect(focusedKey).toBe(next.editor.key);
  expect(events.flush).not.toHaveBeenCalled();
  expect(events.change).not.toHaveBeenCalled();
  expect(old.editor.formats.get().italic).toBe(false);
  expect(next.editor.formats.get()).toEqual(emptyFormatState);

  await next.editor.onChange("draft");
  await next.editor.onFocusChange(false);
  expect(events.change).toHaveBeenCalledWith("draft");
  expect(events.flush).toHaveBeenCalledOnce();
  expect(focusedKey).toBeNull();
});
