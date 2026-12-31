import { expect, it } from "vite-plus/test";
import { pushedBranch } from "../../../../apps/api/src/plugins/sync/pushed-branch";

it("keeps the branch identifier separate from its URL path", () => {
  expect(pushedBranch({ ref: "refs/heads/KAN-1-fix/#42%" })).toEqual({
    name: "KAN-1-fix/#42%",
    path: "KAN-1-fix/%2342%25",
  });
});

it.each([
  { ref: "refs/tags/KAN-1" },
  { ref: "refs/heads/main" },
  { ref: "refs/heads/KAN-1", after: "0".repeat(40) },
])("ignores the protected, non-branch or deleted ref $ref", (event) => {
  expect(pushedBranch(event)).toBeNull();
});
