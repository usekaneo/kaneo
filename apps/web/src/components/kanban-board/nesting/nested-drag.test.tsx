import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { useBoardNesting } from "./use-board-nesting";

const card = (id: string, parent?: string) => ({
  id,
  subtaskParents: parent ? [{ id: parent }] : [],
});
const board = (todo: unknown[], doing: unknown[]) =>
  ({
    id: "project",
    columns: [
      { id: "todo", slug: "todo", tasks: todo },
      { id: "doing", slug: "doing", tasks: doing },
    ],
  }) as unknown as ProjectWithTasks;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("carries nested cards along and returns them after the drag", () => {
  const before = board([card("p"), card("c", "p")], [card("x")]);
  const { result } = renderHook(() => useBoardNesting("project"));
  act(() => result.current.startDrag(before, "p"));
  expect([...result.current.context.hiddenIds]).toEqual(["c"]);
  expect(result.current.resolveDrop(before, before, "p", "c")).toMatchObject({
    overId: "p",
  });
  act(() => result.current.endDrag());
  expect(result.current.context.hiddenIds.size).toBe(0);
});

it("moves an only subtask to another column and opens its collapsed parent", () => {
  const before = board([card("c", "p")], [card("p"), card("x")]);
  const preview = board([], [card("p"), card("c", "p"), card("x")]);
  const { result } = renderHook(() => useBoardNesting("project"));
  act(() => result.current.context.toggle("p"));
  expect(result.current.context.isExpanded("p")).toBe(false);
  let placement;
  act(() => {
    placement = result.current.resolveDrop(before, preview, "c", "x");
  });
  expect(placement).toMatchObject({ overId: "doing" });
  expect(result.current.context.isExpanded("p")).toBe(true);
});

it("leaves columns without nested cards to the regular drop handling", () => {
  const flat = board([card("a"), card("b")], []);
  const { result } = renderHook(() => useBoardNesting("project"));
  expect(result.current.resolveDrop(flat, flat, "a", "b")).toBeUndefined();
});

it("steps keyboard moves past whole groups", () => {
  const { columns } = board([card("p"), card("c", "p"), card("b")], []);
  const { result } = renderHook(() => useBoardNesting("project"));
  expect(result.current.siblingIds(columns[0], "b")).toEqual(["p", "b"]);
  expect(result.current.siblingIds(columns[0], "c")).toEqual(["c"]);
  expect(result.current.shownTaskIds(columns[0])).toEqual(["p", "c", "b"]);
});
