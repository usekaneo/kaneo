import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { shortcutRegistry } from "@/lib/shortcuts/registry";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import { usePluginViewShortcuts } from "./use-plugin-view-shortcuts";

afterEach(() => {
  cleanup();
  shortcutRegistry.reset();
});

it("lists and opens a plugin view only while its shortcut is enabled", () => {
  const goToView = vi.fn();
  const timeline = {
    pluginId: "gantt",
    viewId: "timeline",
    title: "Timeline",
    icon: undefined,
    shortcut: "g",
  };
  const views = [
    timeline,
    { ...timeline, viewId: "notes", shortcut: undefined },
  ];
  const { rerender } = renderHook(
    (enabled: boolean) => usePluginViewShortcuts(views, goToView, enabled),
    { initialProps: true, wrapper: ShortcutTestWrapper },
  );

  expect(shortcutRegistry.getListed()).toMatchObject([
    { label: "Timeline", keys: ["v g"] },
  ]);
  fireEvent.keyDown(document.body, { key: "v" });
  fireEvent.keyDown(document.body, { key: "g" });
  expect(goToView).toHaveBeenCalledExactlyOnceWith({
    pluginId: "gantt",
    viewId: "timeline",
  });

  rerender(false);
  expect(shortcutRegistry.getListed()).toEqual([]);
  fireEvent.keyDown(document.body, { key: "v" });
  fireEvent.keyDown(document.body, { key: "g" });
  expect(goToView).toHaveBeenCalledOnce();
});
