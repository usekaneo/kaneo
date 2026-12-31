import { expect, it } from "vite-plus/test";
import { applyBoardReorder, rollbackBoardReorder } from "./apply-reorder";
import { columnIds, testBoard } from "./drag-preview/test-board";

it("shares untouched cards and lists, including on a replayed move", () => {
  const board = testBoard();
  const [todo, doing, done] = board.columns;
  todo.tasks.push({ ...todo.tasks[0], id: "last", position: 0 });
  const changes = [{ id: "a", status: "doing", position: 2 }];
  const moved = applyBoardReorder(board, changes);

  expect(columnIds(board)).toEqual(["a,b,last", "c,d", ""]);
  expect(columnIds(moved)).toEqual(["b,last", "c,d,a", ""]);
  expect(moved.columns[0].tasks[0]).toBe(todo.tasks[1]);
  expect(moved.columns[1].tasks[0]).toBe(doing.tasks[0]);
  expect(moved.columns[1].tasks[2]).not.toBe(todo.tasks[0]);
  expect(moved.columns[2]).toBe(done);
  expect(moved.plannedTasks).toBe(board.plannedTasks);
  expect(moved.archivedTasks).toBe(board.archivedTasks);
  expect(applyBoardReorder(moved, changes)).toBe(moved);
});

it("keeps existing cards ahead of tied arrivals from multiple buckets", () => {
  const board = testBoard();
  const [todo, doing] = board.columns;
  doing.tasks[0].position = null;
  board.plannedTasks = [{ ...todo.tasks[0], id: "p", status: "planned" }];

  const moved = applyBoardReorder(board, [
    { id: "p", status: "doing", position: null },
    { id: "a", status: "doing", position: null },
    { id: "b", status: "doing", position: null },
    { id: "d", status: "todo", position: 0 },
  ]);

  expect(columnIds(moved)).toEqual(["d", "c,b,a,p", ""]);
  expect(moved.plannedTasks).toEqual([]);
  expect(moved.columns[1].tasks[0]).toBe(doing.tasks[0]);
});

it("sorts an unsorted destination even when the reported position matches", () => {
  const board = testBoard();
  board.columns[0].tasks.reverse();
  const moved = applyBoardReorder(board, [{ id: "a", position: 0 }]);
  expect(columnIds(moved)).toEqual(["a,b", "c,d", ""]);
  expect(moved.columns[0].tasks[0]).toBe(board.columns[0].tasks[1]);
});

it("restores a card's place among tied null positions on rollback", () => {
  const board = testBoard();
  for (const task of board.columns[0].tasks) task.position = null;
  const changes = [{ id: "a", status: "doing", position: 2 }];
  const current = applyBoardReorder(board, changes);
  const restored = rollbackBoardReorder(current, board, changes);

  expect(columnIds(restored)).toEqual(["a,b", "c,d", ""]);
  expect(restored?.columns[0].tasks[0].position).toBeNull();
  expect(restored?.columns[0].tasks[1]).toBe(board.columns[0].tasks[1]);
});

it("keeps a newer backlog order if any card in a failed move changed", () => {
  const board = testBoard();
  board.plannedTasks = board.columns[0].tasks.map((task) => ({
    ...task,
    id: `planned-${task.id}`,
    status: "planned",
  }));
  const changes = [
    { id: "planned-a", status: "archived", position: 0 },
    { id: "planned-b", position: 0 },
  ];
  const moved = applyBoardReorder(board, changes);
  const current = applyBoardReorder(moved, [{ id: "planned-b", position: 2 }]);

  expect(current.columns).toBe(board.columns);
  expect(current.archivedTasks).toBe(moved.archivedTasks);
  expect(rollbackBoardReorder(current, board, changes)).toBeNull();
});
