import { applyBoardReorder, rollbackBoardReorder } from "./apply-reorder";
import { expect, it } from "vite-plus/test";
import { loadBoardPages } from "@/fetchers/task/load-board-pages";
import { getPreviewDropPlacement } from "./drag-preview/get-preview-drop-placement";
import { testBoard } from "./drag-preview/test-board";
import { moveBoardTask } from "./move-task";
import { previewBoardMoves } from "./preview-board-moves";

async function legacyBoard() {
  const board = testBoard();
  const [todo, doing, done] = board.columns;
  const first = { ...doing, columnId: "first", tasks: doing.tasks.slice(0, 1) };
  const second = { ...doing, columnId: "second", tasks: doing.tasks.slice(1) };
  return loadBoardPages(async (_page, related = 1) => ({
    data: {
      ...board,
      columns:
        related === 1
          ? [
              { ...todo, columnId: "start" },
              first,
              { ...done, columnId: "end" },
            ]
          : [second],
    },
    pagination: {
      page: 1,
      totalPages: 1,
      pageSize: 100,
      total: 4,
      relatedTotalPages: 2,
    },
  }));
}

it("blocks card and column drops to either duplicate status after loading metadata pages", async () => {
  const project = await legacyBoard();
  expect(project.columns.map(({ columnId }) => columnId)).toEqual([
    "start",
    "first",
    "end",
    "second",
  ]);
  expect(moveBoardTask(project, "a", "c")).toBeNull();
  expect(moveBoardTask(project, "a", "d", true)).toBeNull();
  expect(moveBoardTask(project, "a", "first")).toBeNull();
  expect(moveBoardTask(project, "a", "second")).toBeNull();
  expect(moveBoardTask(project, "a", "doing")).toBeNull();
  expect(
    previewBoardMoves(project, [{ activeId: "a", overId: "c" }], false),
  ).toBe(project);
  expect(getPreviewDropPlacement(project, "a", "d")).toBeNull();
});

it("blocks duplicate sources while keeping other physical columns movable", async () => {
  const project = await legacyBoard();
  expect(moveBoardTask(project, "d", "a")).toBeNull();
  expect(moveBoardTask(project, "c", "d")).toBeNull();
  const valid = moveBoardTask(project, "a", "end");
  expect(valid?.tasks).toEqual([{ id: "a", status: "done", position: 0 }]);
  expect(
    valid?.project.columns.find(({ columnId }) => columnId === "end")?.tasks[0]
      .id,
  ).toBe("a");
});

it("keeps live same-status changes in the right bucket and ignores an ambiguous target", async () => {
  const project = await legacyBoard();
  const updated = applyBoardReorder(project, [
    { id: "a", status: "doing", position: 99 },
    { id: "d", status: "doing", position: 5 },
    { id: "b", status: "done", position: 0 },
  ]);
  expect(updated.columns[0].tasks).toMatchObject([
    { id: "a", status: "todo", position: 0 },
  ]);
  expect(updated.columns[1].tasks.map(({ id }) => id)).toEqual(["c"]);
  expect(updated.columns[3].tasks).toMatchObject([{ id: "d", position: 5 }]);
  expect(updated.columns[2].tasks).toMatchObject([
    { id: "b", status: "done", columnId: "end" },
  ]);
});

it("does not restore a failed move to a replacement column with the same status", async () => {
  const original = await legacyBoard();
  const moved = moveBoardTask(original, "a", "end")!;
  const refreshed = structuredClone(moved.project);
  refreshed.columns[0].columnId = "replacement";
  expect(rollbackBoardReorder(refreshed, original, moved.tasks)).toBeNull();
});
