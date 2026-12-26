import { expect, it } from "vite-plus/test";
import { isPerTaskRelationQuery } from "./relation-query-keys";

it("excludes unrelated keys when used without a query prefix", () => {
  expect(isPerTaskRelationQuery({ queryKey: ["tasks", "project-1"] })).toBe(
    false,
  );
});
