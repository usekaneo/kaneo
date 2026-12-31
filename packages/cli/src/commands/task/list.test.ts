import { Result } from "effect";
import { expect, it } from "vite-plus/test";
import { resolvedTask } from "../../task-view/test-task-view.js";
import { runCommand } from "../../testing/run-command.js";
import { json } from "../../testing/test-layers.js";

it.each(["0", "-2"])(
  "rejects --limit=%s before loading a filtered board",
  async (limit) => {
    const { result, requests } = await runCommand(
      ["task", "list", "--open", `--limit=${limit}`],
      () => json([]),
    );
    expect(Result.isFailure(result) && result.failure).toMatchObject({
      _tag: "InvalidArgument",
      message: "--limit must be at least 1.",
    });
    expect(requests).toEqual([]);
  },
);

it("includes backlog tasks alongside a real planned column and merges labels by id", async () => {
  const { project, task } = resolvedTask;
  const planned = {
    ...task,
    status: "planned",
    assigneeId: null,
    assigneeName: null,
  };
  const bug = { id: "l1", name: "Bug", color: "red" };
  const urgent = { id: "l2", name: "Urgent", color: "orange" };
  const { result, stdout } = await runCommand(
    ["task", "list"],
    (path, query) => {
      if (path === "/api/project") return json([project]);
      const second = query.get("relatedPage") === "2";
      return json({
        data: {
          ...project,
          columns: [
            {
              id: "planned",
              slug: "planned",
              name: "Planned",
              isFinal: false,
              tasks: [{ ...planned, labels: [bug] }],
            },
          ],
          plannedTasks: [
            { ...planned, labels: second ? [urgent] : [bug] },
            { ...planned, id: "t13", labels: second ? [urgent] : [] },
          ],
        },
        pagination: { page: 1, total: 2, totalPages: 1, relatedTotalPages: 2 },
      });
    },
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(JSON.parse(stdout)).toMatchObject([
    { id: "t12", labels: [bug, urgent] },
    { id: "t13", labels: [urgent] },
  ]);
});
