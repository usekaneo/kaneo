import { expect, it } from "vite-plus/test";
import { TASK_SHORT_ID_PATTERN } from "../../../apps/api/src/search/task-short-id";

it("splits a Unicode or numeric project key at the last dash", () => {
  expect("ПА-2-23".match(TASK_SHORT_ID_PATTERN)?.slice(1)).toEqual([
    "ПА-2",
    "23",
  ]);
  expect("123-1".match(TASK_SHORT_ID_PATTERN)?.slice(1)).toEqual(["123", "1"]);
});

it("requires both a project key and a task number", () => {
  expect("DEP-").not.toMatch(TASK_SHORT_ID_PATTERN);
  expect("-23").not.toMatch(TASK_SHORT_ID_PATTERN);
});
