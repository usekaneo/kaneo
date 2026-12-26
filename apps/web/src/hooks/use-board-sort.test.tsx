import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { useBoardSort } from "./use-board-sort";

describe("useBoardSort", () => {
  const storageKey = "kaneo:board-sort:project-1";

  afterEach(() => window.localStorage.clear());

  it("preserves each project's saved sort across Strict Mode mounts and key changes", () => {
    const otherKey = "kaneo:board-sort:project-2";
    const saved = { field: "priority", direction: "desc" };
    const other = { field: "title", direction: "asc" };
    window.localStorage.setItem(storageKey, JSON.stringify(saved));
    window.localStorage.setItem(otherKey, JSON.stringify(other));
    const { result, rerender } = renderHook(
      (projectId: string) => useBoardSort(projectId),
      { initialProps: "project-1", wrapper: StrictMode },
    );
    expect(result.current.sort).toEqual(saved);
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toEqual(saved);

    rerender("project-2");
    expect(result.current.sort).toEqual(other);
    expect(JSON.parse(window.localStorage.getItem(otherKey)!)).toEqual(other);
    act(() => result.current.setSort({ field: "dueDate", direction: "desc" }));
    expect(JSON.parse(window.localStorage.getItem(otherKey)!)).toEqual({
      field: "dueDate",
      direction: "desc",
    });
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toEqual(saved);
  });

  it.each([
    "not-json{",
    JSON.stringify({ field: "not-a-field", direction: "desc" }),
  ])("falls back to position for invalid stored sort %s", (raw) => {
    window.localStorage.setItem(storageKey, raw);
    const { result } = renderHook(() => useBoardSort("project-1"));
    expect(result.current.sort).toEqual({
      field: "position",
      direction: "asc",
    });
  });
});
