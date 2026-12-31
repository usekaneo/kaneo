import { createHash } from "node:crypto";
import { expect, it, vi } from "vite-plus/test";
import reorderTasks from "./reorder-tasks";

const post = vi.hoisted(() =>
  vi.fn(async (_body: unknown) => Response.json([])),
);
vi.mock("@kaneo/libs", () => ({
  client: { task: { reorder: { $post: post } } },
}));

it("sends a bounded digest for large scopes without changing the write or small requests", async () => {
  const rows = Array.from({ length: 10_001 }, (_, i) => ({
    id: i ? "card-" + i : 'multiline\n"β',
    status: i ? "planned" : "archived",
    position: i ? i : null,
  }));
  const move = {
    projectId: "project",
    tasks: [{ id: rows[1].id, position: 0, status: "archived" }],
  };
  const small = { ...move, expectedTasks: rows.slice(0, 10_000) };
  await reorderTasks(small);
  expect(post).toHaveBeenLastCalledWith({ json: small });
  const sha256 = createHash("sha256")
    .update(
      rows
        .map(({ id, position, status }) =>
          JSON.stringify([id, position, status]),
        )
        .sort()
        .join("\n"),
    )
    .digest("hex");
  await reorderTasks({ ...move, expectedTasks: [...rows].reverse() });
  expect(post).toHaveBeenLastCalledWith({
    json: {
      ...move,
      expectedTasks: {
        statuses: ["planned", "archived"],
        count: 10_001,
        sha256,
      },
    },
  });
  expect(JSON.stringify(post.mock.lastCall).length).toBeLessThan(400);
  expect(post).toHaveBeenCalledTimes(2);
});
