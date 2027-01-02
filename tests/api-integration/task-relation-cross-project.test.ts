import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createRestrictedWorkspace } from "./helpers/project-access/create-restricted-workspace";
import { projectAccessApi } from "./helpers/project-access/project-access-api";

beforeEach(resetTestDatabase);

type SearchBody = { results: { id: string; projectName?: string }[] };

describe("linking tasks across projects", () => {
  it.each(["related", "blocks", "subtask"])(
    "finds, links and unlinks a task in another project as %s",
    async (relationType) => {
      const ctx = await createRestrictedWorkspace();
      mockAuthenticatedSession(ctx.owner);
      const request = projectAccessApi();

      const search = await request(
        `/search?workspaceId=${ctx.workspace.id}&q=beta&type=tasks&limit=50`,
      );
      expect(((await search.json()) as SearchBody).results).toMatchObject([
        { id: ctx.betaTask.id, projectName: "Beta", projectSlug: "beta" },
      ]);

      const created = await request("/task-relation", {
        method: "POST",
        body: {
          sourceTaskId: ctx.alphaTask.id,
          targetTaskId: ctx.betaTask.id,
          relationType,
        },
      });
      expect(created.status).toBe(200);
      const relation = (await created.json()) as { id: string };

      for (const task of [ctx.alphaTask, ctx.betaTask]) {
        const relations = await request(`/task-relation/${task.id}`);
        expect(await relations.json()).toMatchObject([
          {
            id: relation.id,
            relationType,
            sourceTask: { projectId: ctx.alpha.id },
            targetTask: { projectId: ctx.beta.id },
          },
        ]);
      }

      const removed = await request(`/task-relation/${relation.id}`, {
        method: "DELETE",
      });
      expect(removed.status).toBe(200);
      expect(await db.query.taskRelationTable.findMany()).toHaveLength(0);
    },
  );

  it("never reveals or links tasks from a project the member cannot access", async () => {
    const ctx = await createRestrictedWorkspace();
    mockAuthenticatedSession(ctx.restricted);
    const request = projectAccessApi();

    for (const query of ["beta", "BETA-1", String(ctx.betaTask.number)]) {
      const search = await request(
        `/search?workspaceId=${ctx.workspace.id}&q=${query}&type=tasks`,
      );
      expect(search.status).toBe(200);
      expect(
        ((await search.json()) as SearchBody).results.map(({ id }) => id),
      ).not.toContain(ctx.betaTask.id);
    }

    for (const [sourceTaskId, targetTaskId] of [
      [ctx.alphaTask.id, ctx.betaTask.id],
      [ctx.betaTask.id, ctx.alphaTask.id],
    ]) {
      for (const relationType of ["related", "blocks", "subtask"]) {
        const response = await request("/task-relation", {
          method: "POST",
          body: { sourceTaskId, targetTaskId, relationType },
        });
        expect(response.status).toBe(403);
        expect(await response.text()).not.toContain(ctx.betaTask.title);
      }
    }
    expect(await db.query.taskRelationTable.findMany()).toHaveLength(0);
  });

  it("hides an existing link into a project the member cannot access", async () => {
    const ctx = await createRestrictedWorkspace();
    const [relation] = await db
      .insert(schema.taskRelationTable)
      .values({
        sourceTaskId: ctx.alphaTask.id,
        targetTaskId: ctx.betaTask.id,
        relationType: "related",
      })
      .returning();
    mockAuthenticatedSession(ctx.restricted);
    const request = projectAccessApi();

    const relations = await request(`/task-relation/${ctx.alphaTask.id}`);
    expect(relations.status).toBe(200);
    expect(await relations.json()).toEqual([]);

    const removed = await request(`/task-relation/${relation?.id}`, {
      method: "DELETE",
    });
    expect(removed.status).toBe(404);
    expect(await db.query.taskRelationTable.findMany()).toHaveLength(1);
  });

  it("keeps search inside the requested workspace", async () => {
    const own = await createRestrictedWorkspace();
    const other = await createRestrictedWorkspace();
    mockAuthenticatedSession(own.owner);
    const request = projectAccessApi();

    const search = await request(
      `/search?workspaceId=${own.workspace.id}&q=task&type=tasks`,
    );
    expect(
      ((await search.json()) as SearchBody).results.map(({ id }) => id).sort(),
    ).toEqual([own.alphaTask.id, own.betaTask.id].sort());

    const foreign = await request(
      `/search?workspaceId=${other.workspace.id}&q=task&type=tasks`,
    );
    expect(foreign.status).toBe(404);
  });
});

it("finds tasks by their bare number ahead of title matches", async () => {
  const ctx = await createRestrictedWorkspace();
  await db.insert(schema.taskTable).values([
    { id: "numbered", projectId: ctx.beta.id, title: "Numbered", number: 42 },
    { id: "titled", projectId: ctx.alpha.id, title: "Plan 42", number: 7 },
  ]);
  mockAuthenticatedSession(ctx.owner);

  const search = await projectAccessApi()(
    `/search?workspaceId=${ctx.workspace.id}&q=42&type=tasks`,
  );
  expect(
    ((await search.json()) as SearchBody).results.map(({ id }) => id),
  ).toEqual(["numbered", "titled"]);
});

it("treats wildcard characters in a search as plain text", async () => {
  const ctx = await createRestrictedWorkspace();
  await db.insert(schema.taskTable).values([
    {
      id: "literal",
      projectId: ctx.beta.id,
      title: "Save 50%_\\ now",
      number: 5,
    },
    { id: "similar", projectId: ctx.beta.id, title: "Save 500 now", number: 6 },
  ]);
  mockAuthenticatedSession(ctx.owner);

  for (const query of ["50%", "%_", "_\\"]) {
    const params = new URLSearchParams({
      workspaceId: ctx.workspace.id,
      q: query,
      type: "tasks",
    });
    const search = await projectAccessApi()(`/search?${params}`);
    expect(
      ((await search.json()) as SearchBody).results.map(({ id }) => id),
    ).toEqual(["literal"]);
  }
});
