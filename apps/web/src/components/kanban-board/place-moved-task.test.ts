import { describe, expect, it } from "vite-plus/test";
import { placeMovedTask } from "./place-moved-task";

const column = (...positions: (number | null)[]) =>
  positions.map((position, index) => ({ id: `t${index}`, position }));
const positions = (tasks: { position?: number | null }[]) =>
  tasks.map((task) => task.position);

describe("placeMovedTask", () => {
  it("lands in the middle of a gap without touching neighbours", () => {
    const tasks = column(1, 99, 5);
    placeMovedTask(tasks, 1);
    expect(positions(tasks)).toEqual([1, 3, 5]);
  });

  it("writes only the drop in a large spaced column with a trailing null", () => {
    const tasks = column(
      0,
      99,
      ...Array.from({ length: 10_000 }, (_, i) => (i + 1) * 1024),
      null,
    );
    const before = positions(tasks);
    placeMovedTask(tasks, 1);
    const changed = tasks.filter((task, i) => task.position !== before[i]);
    expect(changed).toHaveLength(1);
    expect(changed[0]).toEqual({ id: "t1", position: 512 });
  });

  it("leaves ordered legacy positions outside the gap untouched", () => {
    const tasks = column(-8, 0, 0, 1, 99, 5, 2_147_483_647, null);
    placeMovedTask(tasks, 4);
    expect(positions(tasks)).toEqual([-8, 0, 0, 1, 3, 5, 2_147_483_647, null]);
  });

  it("renumbers when a missing position would sort after the drop", () => {
    const tasks = column(1, null, 99, null);
    placeMovedTask(tasks, 2);
    expect(positions(tasks)).toEqual([0, 1, 2, 3]);
  });

  it("puts a task dropped at the top below the first position", () => {
    const tasks = column(99, 1, 2, 3, 4);
    placeMovedTask(tasks, 0);
    expect(positions(tasks)).toEqual([0, 1, 2, 3, 4]);
  });

  it("appends after the last task", () => {
    const tasks = column(1, 2, 3, 0);
    placeMovedTask(tasks, 3);
    expect(positions(tasks)).toEqual([1, 2, 3, 4]);
  });

  it.each([
    { initial: [99, -8, -4], index: 0 },
    { initial: [-8, 99, -4], index: 1 },
    { initial: [-8, -4, 99], index: 2 },
    { initial: [2_147_483_645, 99, 2_147_483_646], index: 1 },
    { initial: [0, 2_147_483_647, 99], index: 2 },
  ])(
    "keeps the drop and any shifted neighbours writable for $initial",
    ({ initial, index }) => {
      const tasks = column(...initial);
      placeMovedTask(tasks, index);
      expect(positions(tasks)).toEqual([0, 1, 2]);
    },
  );

  it("shifts the shorter side of a dense column", () => {
    const tasks = column(1, 2, 99, 3, 4, 5, 6, 7);
    placeMovedTask(tasks, 2);
    expect(positions(tasks)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("shifts later tasks when earlier ones cannot go below zero", () => {
    const tasks = column(0, 1, 99, 2, 3);
    placeMovedTask(tasks, 2);
    expect(positions(tasks)).toEqual([0, 1, 2, 3, 4]);
  });

  it("stops a local shift before an unrelated legacy tail", () => {
    const tasks = column(0, 1, 99, 2, 10, null);
    placeMovedTask(tasks, 2);
    expect(positions(tasks)).toEqual([0, 1, 2, 3, 10, null]);
  });

  it("orders tasks that never had distinct positions", () => {
    const tasks = column(0, 0, 0, null);
    placeMovedTask(tasks, 1);
    expect(positions(tasks)).toEqual([0, 1, 2, 3]);
  });

  it("shifts only the nearby rows when the whole column exceeds the write limit", () => {
    const tasks = Array.from({ length: 10_001 }, (_, position) => ({
      position,
    }));
    const [moving] = tasks.splice(10, 1);
    tasks.splice(20, 0, moving);
    placeMovedTask(tasks, 20);
    expect(tasks.every((task, index) => task.position === index)).toBe(true);
  });

  it("spaces out a long dense column once so later drops touch one task", () => {
    const tasks = column(99, ...Array.from({ length: 40 }, (_, i) => i));
    placeMovedTask(tasks, 0);
    expect(positions(tasks).slice(0, 3)).toEqual([1024, 2048, 3072]);

    const [moved] = tasks.splice(5, 1);
    tasks.splice(0, 0, moved);
    const before = positions(tasks);
    placeMovedTask(tasks, 0);
    const changed = positions(tasks).filter(
      (position, index) => position !== before[index],
    );
    expect(changed).toEqual([511]);
  });
});
