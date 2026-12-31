import { Client } from "pg";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import reorderColumns from "../../apps/api/src/column/controllers/reorder-columns";
import reorderCustomFields from "../../apps/api/src/custom-field/controllers/reorder-custom-field";
import db, { schema } from "../../apps/api/src/database";
import { publishEvent } from "../../apps/api/src/events";
import reorderProjects from "../../apps/api/src/project/controllers/reorder-projects";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { restrictToProjects } from "./helpers/project-access/restrict-to-projects";

vi.mock("../../apps/api/src/events", () => ({ publishEvent: vi.fn() }));
beforeEach(resetTestDatabase);

function countUpdates() {
  const queries = vi.spyOn(Client.prototype, "query");
  return () =>
    queries.mock.calls.filter(([statement]) => {
      const query: unknown = statement;
      const text =
        typeof query === "object" && query && "text" in query
          ? query.text
          : query;
      return typeof text === "string" && /^update\s/i.test(text);
    }).length;
}

it("writes changed project ranks once and keeps restricted projects in place", async () => {
  const { workspace, user } = await createWorkspaceMember();
  await db.insert(schema.projectTable).values(
    ["first", "hidden", "last"].map((id, position) => ({
      id,
      workspaceId: workspace.id,
      slug: id,
      name: id,
      position,
    })),
  );
  await restrictToProjects(workspace.id, user.id, ["first", "last"]);
  const reorder = (ids: string[]) =>
    reorderProjects(
      workspace.id,
      user.id,
      ids.map((id, position) => ({ id, position })),
    );
  const writes = countUpdates();
  await expect(reorder(["hidden", "last"])).rejects.toMatchObject({
    status: 403,
  });
  const result = await reorder(["last", "first"]);
  expect(result.map(({ id, position }) => [id, position])).toEqual([
    ["last", 0],
    ["first", 2],
  ]);
  expect(writes()).toBe(1);
  await reorder(["last", "first"]);
  expect(writes()).toBe(1);
  await expect(reorder(["", "first", "last"])).rejects.toMatchObject({
    status: 400,
  });
});

it("applies the last position per column in one write after checking ownership", async () => {
  const { workspace } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const writes = countUpdates();
  const reordered = await reorderColumns(project.id, [
    { id: columns.todo.id, position: 0.5 },
    { id: columns.done.id, position: -1 },
    { id: columns.todo.id, position: 4 },
  ]);
  expect(reordered).toMatchObject([
    { id: columns.done.id, position: -1 },
    columns.inProgress,
    columns.inReview,
    { id: columns.todo.id, position: 4 },
  ]);
  expect(writes()).toBe(1);
  await expect(
    reorderColumns(project.id, [
      { id: columns.todo.id, position: 1.5 },
      { id: "missing", position: 0 },
    ]),
  ).rejects.toMatchObject({ status: 400 });
  expect(writes()).toBe(1);
  await expect(
    reorderColumns(project.id, [
      { id: columns.todo.id, position: 0 },
      { id: columns.done.id, position: 2_147_483_648 },
    ]),
  ).rejects.toMatchObject({ cause: { code: "22003" } });
  expect(publishEvent).toHaveBeenCalledExactlyOnceWith("project.updated", {
    projectId: project.id,
  });
});

async function fieldFixture() {
  const { workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const other = await createProjectFixture({ workspaceId: workspace.id });
  const fields = await db
    .insert(schema.customFieldDefinitionTable)
    .values(
      ["a", "b", "omitted", "foreign"].map((id, position) => ({
        id,
        projectId: id === "foreign" ? other.project.id : project.id,
        type: "text",
        name: id,
        position,
        updatedAt: new Date(0),
      })),
    )
    .returning();
  return { project, fields };
}

it("updates each requested field once, including its timestamp", async () => {
  const { project, fields } = await fieldFixture();
  const writes = countUpdates();
  const result = await reorderCustomFields(project.id, [
    { id: "a", position: 3 },
    { id: "b", position: -1 },
    { id: "a", position: 0 },
  ]);
  expect(result).toMatchObject([
    { id: "b", position: -1 },
    { id: "a", position: 0 },
    fields[2],
  ]);
  expect(result[0]!.updatedAt.getTime()).toBeGreaterThan(0);
  expect(result[1]!.updatedAt.getTime()).toBeGreaterThan(0);
  expect(await reorderCustomFields(project.id, [])).toEqual(result);
  expect(writes()).toBe(1);
});

it("rejects the first invalid field in request order and rolls back the batch", async () => {
  const { project, fields } = await fieldFixture();
  const move = { id: "a", position: 8 };
  const foreign = { id: "foreign", position: 9 };
  await expect(
    reorderCustomFields(project.id, [
      move,
      foreign,
      { id: "absent", position: 1.5 },
    ]),
  ).rejects.toMatchObject({
    status: 400,
    message: "Custom field foreign does not belong to this project",
  });
  for (const position of [1.5, 2_147_483_648, -2_147_483_649]) {
    await expect(
      reorderCustomFields(project.id, [
        move,
        { id: "b", position },
        { id: "b", position: 4 },
        foreign,
      ]),
    ).rejects.toMatchObject({
      cause: { code: position === 1.5 ? "22P02" : "22003" },
    });
  }
  expect(
    await db.query.customFieldDefinitionTable.findMany({
      orderBy: schema.customFieldDefinitionTable.position,
    }),
  ).toEqual(fields);
});
