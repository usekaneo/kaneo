import { expect, it } from "vite-plus/test";
import { inPositionOrder } from "./in-position-order";

it("keeps ties stable, treats missing positions as zero and leaves the cache untouched", () => {
  const cached = Object.freeze([
    { id: "last", position: 2 },
    { id: "missing" },
    { id: "zero", position: 0 },
    { id: "unset", position: null },
    { id: "first", position: -1 },
  ]);
  expect(inPositionOrder(cached).map((item) => item.id)).toEqual([
    "first",
    "missing",
    "zero",
    "unset",
    "last",
  ]);
});
