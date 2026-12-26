import { cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { shortcutRegistry } from "@/lib/shortcuts/registry";
import { ShortcutTestWrapper } from "@/lib/shortcuts/shortcut-test-wrapper";
import type { FilterSubject } from "./filter-subject";
import { useFilterShortcuts } from "./use-filter-shortcuts";

const subject = (id: string, selected: string[]) =>
  ({ id, selected, onClear: vi.fn() }) as unknown as FilterSubject;

function renderFilters(subjects: FilterSubject[], hasActiveFilters?: boolean) {
  const clearFilters = vi.fn();
  const { rerender } = renderHook(
    (next: FilterSubject[]) =>
      useFilterShortcuts(next, clearFilters, hasActiveFilters),
    { initialProps: subjects, wrapper: ShortcutTestWrapper },
  );
  return { clearFilters, update: rerender };
}

const press = (init: KeyboardEventInit) =>
  fireEvent.keyDown(document.body, init);

afterEach(() => {
  cleanup();
  shortcutRegistry.reset();
});

describe("useFilterShortcuts", () => {
  it("clears the most recently added filter with Shift+F", () => {
    const status = subject("status", ["todo"]);
    const priority = subject("priority", []);
    const { update } = renderFilters([priority, status]);
    const withPriority = subject("priority", ["high"]);
    update([withPriority, status]);

    press({ key: "F", code: "KeyF", shiftKey: true });

    expect(withPriority.onClear).toHaveBeenCalledTimes(1);
    expect(status.onClear).not.toHaveBeenCalled();

    update([priority, status]);
    press({ key: "F", code: "KeyF", shiftKey: true });
    expect(status.onClear).toHaveBeenCalledOnce();
  });

  it("enables Alt+Shift+F when filters become active", () => {
    const { clearFilters, update } = renderFilters([subject("status", [])]);
    press({ key: "Ï", code: "KeyF", altKey: true, shiftKey: true });
    expect(clearFilters).not.toHaveBeenCalled();

    update([subject("status", ["todo"])]);
    press({ key: "Ï", code: "KeyF", altKey: true, shiftKey: true });
    expect(clearFilters).toHaveBeenCalledOnce();
  });

  it("clears hidden active filters with Alt+Shift+F without firing Shift+F", () => {
    const status = subject("status", []);
    const { clearFilters } = renderFilters([status], true);

    press({ key: "F", code: "KeyF", shiftKey: true });
    expect(status.onClear).not.toHaveBeenCalled();

    press({ key: "Ï", code: "KeyF", altKey: true, shiftKey: true });
    expect(clearFilters).toHaveBeenCalledTimes(1);
  });
});
