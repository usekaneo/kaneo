import { expect, it } from "vite-plus/test";
import {
  applyOrder,
  moveItem,
} from "@/components/project/sortable/apply-order";

it("keeps a newly loaded item after the pending drag order", () => {
  const order = moveItem(["a", "b", "c"], 0, 2);
  const items = [{ id: "d" }, { id: "a" }, { id: "b" }, { id: "c" }];
  expect(applyOrder(items, order).map((item) => item.id)).toEqual([
    "b",
    "c",
    "a",
    "d",
  ]);
});
