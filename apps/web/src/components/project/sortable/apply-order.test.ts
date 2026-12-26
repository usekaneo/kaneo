import { describe, expect, it } from "vite-plus/test";
import {
  applyOrder,
  moveItem,
} from "@/components/project/sortable/apply-order";

const items = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("applyOrder", () => {
  it("sorts by the pending order and keeps unknown items last", () => {
    expect(
      applyOrder([...items, { id: "d" }], ["c", "a", "b"]).map(
        (item) => item.id,
      ),
    ).toEqual(["c", "a", "b", "d"]);
  });
});

describe("moveItem", () => {
  it("moves an item down and up", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
});
