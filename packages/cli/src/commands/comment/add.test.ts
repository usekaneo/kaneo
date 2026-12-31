import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vite-plus/test";
import { resolvedTask } from "../../task-view/test-task-view.js";
import { runCommand } from "../../testing/run-command.js";
import { json } from "../../testing/test-layers.js";

function respond(path: string) {
  if (path === "/api/task/t12") return json(resolvedTask.task);
  if (path === "/api/project/p1") return json(resolvedTask.project);
  return json({
    id: "c1",
    taskId: "t12",
    createdAt: resolvedTask.task.createdAt,
    content: null,
  });
}

it.each([
  ["comment", "add"],
  ["task", "comment"],
])("accepts words in kaneo %s %s", async (group, action) => {
  const { result, requests } = await runCommand(
    [group, action, "t12", "first", "last"],
    respond,
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.at(-1)).toEqual({
    method: "POST",
    path: "/api/comment/t12",
    body: { content: "first last" },
  });
});

it("reads Markdown from a file, keeping code indentation and removing the byte order mark", async () => {
  const directory = await mkdtemp(join(tmpdir(), "kaneo-comment-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "notes.md");
  await writeFile(file, "\uFEFF    code\n");
  const { result, requests } = await runCommand(
    ["comment", "add", "t12", "-F", file],
    respond,
  );
  expect(result).toMatchObject({ _tag: "Success" });
  expect(requests.at(-1)?.body).toEqual({ content: "    code" });
});

it("rejects specifying both text and a file before any requests", async () => {
  const { result, requests } = await runCommand(
    ["comment", "add", "t12", "text", "-F", "notes.md"],
    respond,
  );
  expect(result).toMatchObject({
    _tag: "Failure",
    failure: { _tag: "InvalidArgument" },
  });
  expect(requests).toEqual([]);
});
