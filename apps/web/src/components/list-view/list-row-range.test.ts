import { expect, it } from "vite-plus/test";
import { listRowRange } from "./list-row-range";

const range = {
  startIndex: 120,
  endIndex: 140,
  count: 300,
  overscan: 4,
  lanes: 1,
};

it("reuses a batch until the viewport crosses its boundary", () => {
  const first = listRowRange(range, []);
  const next = listRowRange({ ...range, startIndex: 121, endIndex: 141 }, []);
  expect(next).toEqual(first);
  expect(first).toContain(119);
  expect(first).toContain(142);
  expect(first).not.toContain(80);
});

it("keeps offscreen Tab stops and adjacent rows in display order", () => {
  const above = { ...range, startIndex: 299, endIndex: 299 };
  expect(listRowRange(above, [80, 81, undefined, 299])).toEqual([
    0, 79, 80, 81, 82, 298, 299,
  ]);
  expect(listRowRange({ ...range, startIndex: 0, endIndex: 0 }, [])).toEqual([
    0, 299,
  ]);
});

it("bounds the last partial batch by the number of rows", () => {
  expect(listRowRange({ ...range, count: 142, endIndex: 141 }, []).at(-1)).toBe(
    141,
  );
  expect(listRowRange({ ...range, count: 0 }, [])).toEqual([]);
});
