import { expect, it } from "vite-plus/test";
import { countValues } from "./count-values";

it("counts each label once per task even when it shadows a prototype key", () => {
  const items = [
    { tags: ["a", "__proto__", "__proto__"] },
    { tags: ["__proto__", null] },
  ];
  const counts = countValues(items, (item) => item.tags);
  expect(counts["__proto__"]).toBe(2);
  expect(counts.a).toBe(1);
  expect(Object.keys(counts)).toHaveLength(2);
});
