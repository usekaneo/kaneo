import { describe, expect, it } from "vite-plus/test";
import { getTaskItemStats, MAX_TASK_STATS_CHARS } from "./get-task-item-stats";

describe("getTaskItemStats", () => {
  it("counts checked list items but skips ordinary bullets and loose checkboxes", () => {
    const text =
      "- Plain\n[ ] Loose\n1. [x] Ordered\n  - [X] Nested\n- [ ] Open";
    expect(getTaskItemStats(text)).toEqual({ total: 3, completed: 2 });
  });

  it("does not count task items in blockquoted fenced code blocks", () => {
    expect(
      getTaskItemStats("> ```md\n> - [ ] Example\n> ```\n> - [x] Real item"),
    ).toEqual({
      total: 1,
      completed: 1,
    });
  });

  it("keeps a tilde fence open when a marker has trailing content", () => {
    const text = "~~~\n~~~ts\n- [x] Example\n~~~ \t\n- [ ] Real item";
    expect(getTaskItemStats(text)).toEqual({ total: 1, completed: 0 });
  });

  it("counts CRLF content up to the card budget and skips larger descriptions", () => {
    const text = "- [x] Complete\r\n- [ ] Open\r\n".padEnd(
      MAX_TASK_STATS_CHARS,
      "x",
    );
    expect(getTaskItemStats(text)).toEqual({ total: 2, completed: 1 });
    expect(getTaskItemStats(text + "x")).toBeNull();
  });
});
