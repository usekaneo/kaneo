import { expect, it } from "vite-plus/test";
import { countValues } from "./count-values";

it("counts each value once per item and skips empty values", () => {
  const items = [
    { tags: ["a", "b", "a"] },
    { tags: ["b", null] },
    { tags: [] },
  ];
  expect(countValues(items, (item) => item.tags)).toEqual({ a: 1, b: 2 });
});

it("counts user values that also exist on Object.prototype", () => {
  const counts = countValues(
    [
      ["constructor", "__proto__"],
      ["__proto__", "toString"],
    ],
    (values) => values,
  );
  expect(counts["constructor"]).toBe(1);
  expect(counts["__proto__"]).toBe(2);
  expect(counts["toString"]).toBe(1);
});
