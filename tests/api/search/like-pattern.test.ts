import { expect, it } from "vite-plus/test";
import { escapeLikePattern } from "../../../apps/api/src/search/like-pattern";

it("escapes every LIKE wildcard and backslash in a literal search", () => {
  expect(escapeLikePattern("ПА_50%\\docs")).toBe("ПА\\_50\\%\\\\docs");
});
