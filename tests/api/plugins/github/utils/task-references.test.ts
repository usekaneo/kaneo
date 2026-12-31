import { describe, expect, it } from "vite-plus/test";
import { extractTaskLinks } from "../../../../../apps/api/src/plugins/github/utils/task-references";

const link = (projectId: string, taskId: string) =>
  `https://kaneo.example.com/dashboard/workspace/ws1/project/${projectId}/task/${taskId}`;

describe("extractTaskLinks", () => {
  it("deduplicates tasks across fields and accepts surrounding punctuation", () => {
    expect(
      extractTaskLinks(
        link("p1", "t1"),
        null,
        `Implements ${link("p1", "t1")}.\n\nSee (${link("p2", "t2")})`,
      ),
    ).toEqual([
      { projectId: "p1", taskId: "t1" },
      { projectId: "p2", taskId: "t2" },
    ]);
  });

  it("ignores paths that are not task links", () => {
    expect(
      extractTaskLinks(
        "https://example.com/docs/project/p1/task/t1",
        "/workspace/ws1/project/p1/task/t1",
      ),
    ).toEqual([]);
  });
});
