import { expect, it } from "vite-plus/test";
import { intersectById } from "./intersect-by-id";

it("only offers members of every selected project", () => {
  expect(
    intersectById([
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      [{ id: "b" }, { id: "c" }, { id: "d" }],
      [{ id: "c" }, { id: "a" }, { id: "d" }],
    ]),
  ).toEqual([{ id: "c" }]);
});
