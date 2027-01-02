import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import type { SavedViewConfig } from "../../apps/api/src/saved-view/config";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";
import { createRestrictedWorkspace } from "./helpers/project-access/create-restricted-workspace";
import { projectAccessApi } from "./helpers/project-access/project-access-api";

const config: SavedViewConfig = {
  layout: "list",
  sort: { field: "updatedAt", direction: "desc" },
  filters: {
    status: ["to-do"],
    priority: null,
    assignee: ["user-gone", "unassigned"],
    dueDate: null,
    startDate: null,
    labels: ["label-gone"],
    customFields: { "field-gone": ["High"] },
    negated: ["status", "customField:field-gone"],
  },
  includeSubtasks: false,
  display: {
    showTaskNumbers: true,
    showAssignees: false,
    showDueDates: true,
    showLabels: true,
    showPriority: true,
    showTaskItemCounts: true,
    hiddenCardFieldIds: ["field-gone"],
  },
};

const json = (method: string, body: unknown) => ({ method, body });

beforeEach(resetTestDatabase);

describe("saved views", () => {
  it("saves, renames, updates and deletes a view that names missing records", async () => {
    const { owner, alpha } = await createRestrictedWorkspace();
    mockAuthenticatedSession(owner);
    const request = projectAccessApi();
    const path = `/saved-view/project/${alpha.id}`;

    const created = await request(
      path,
      json("POST", { name: "  My week ", config }),
    );
    expect(created.status).toBe(201);
    const view = await created.json();
    expect(view).toMatchObject({
      name: "My week",
      projectId: alpha.id,
      config,
    });

    const renamed = await request(
      `${path}/${view.id}`,
      json("PATCH", { name: "This week" }),
    );
    expect(await renamed.json()).toMatchObject({ name: "This week", config });

    const changed = { ...config, layout: "board" };
    await request(`${path}/${view.id}`, json("PATCH", { config: changed }));
    expect(await (await request(path)).json()).toEqual([
      expect.objectContaining({
        id: view.id,
        name: "This week",
        config: changed,
      }),
    ]);

    const removed = await request(`${path}/${view.id}`, { method: "DELETE" });
    expect(removed.status).toBe(200);
    expect(await (await request(path)).json()).toEqual([]);
  });

  it("keeps a view private to the user who made it", async () => {
    const { owner, restricted, alpha } = await createRestrictedWorkspace();
    const request = projectAccessApi();
    const path = `/saved-view/project/${alpha.id}`;
    mockAuthenticatedSession(owner);
    const view = await (
      await request(path, json("POST", { name: "Mine", config }))
    ).json();

    mockAuthenticatedSession(restricted);
    expect(await (await request(path)).json()).toEqual([]);
    const rename = json("PATCH", { name: "Theirs" });
    expect((await request(`${path}/${view.id}`, rename)).status).toBe(404);
    expect(
      (await request(`${path}/${view.id}`, { method: "DELETE" })).status,
    ).toBe(404);
    expect(await db.query.savedViewTable.findMany()).toMatchObject([
      { name: "Mine", userId: owner.id },
    ]);
  });

  it("requires access to the project and ties the view to it", async () => {
    const { owner, restricted, alpha, beta } =
      await createRestrictedWorkspace();
    const { user: outsider } = await createWorkspaceMember();
    const request = projectAccessApi();
    const body = json("POST", { name: "View", config });
    mockAuthenticatedSession(owner);
    const view = await (
      await request(`/saved-view/project/${beta.id}`, body)
    ).json();

    // A view id does not reach past the project in the path.
    expect(
      (
        await request(`/saved-view/project/${alpha.id}/${view.id}`, {
          method: "DELETE",
        })
      ).status,
    ).toBe(404);

    for (const user of [restricted, outsider]) {
      mockAuthenticatedSession(user);
      const path = `/saved-view/project/${beta.id}`;
      const attempts = [
        await request(path),
        await request(path, body),
        await request(`${path}/${view.id}`, json("PATCH", { name: "x" })),
        await request(`${path}/${view.id}`, { method: "DELETE" }),
      ];
      for (const { status } of attempts) expect([403, 404]).toContain(status);
    }
    expect(await db.$count(schema.savedViewTable)).toBe(1);

    // Access lost later also closes views made before.
    await db
      .delete(schema.workspaceUserTable)
      .where(eq(schema.workspaceUserTable.userId, owner.id));
    mockAuthenticatedSession(owner);
    expect([403, 404]).toContain(
      (await request(`/saved-view/project/${beta.id}`)).status,
    );
  });

  it("rejects bad input and more than 50 views", async () => {
    const { owner, alpha } = await createRestrictedWorkspace();
    mockAuthenticatedSession(owner);
    const request = projectAccessApi();
    const path = `/saved-view/project/${alpha.id}`;
    const bad = [
      { name: "   ", config },
      { name: "x".repeat(101), config },
      { name: "Sort", config: { ...config, sort: { field: "nope" } } },
    ];
    for (const body of bad)
      expect((await request(path, json("POST", body))).status).toBe(400);
    expect((await request(`${path}/any`, json("PATCH", {}))).status).toBe(400);

    await db.insert(schema.savedViewTable).values(
      Array.from({ length: 50 }, (_, index) => ({
        projectId: alpha.id,
        userId: owner.id,
        name: `View ${index}`,
        config,
      })),
    );
    expect(
      (await request(path, json("POST", { name: "One more", config }))).status,
    ).toBe(409);
  });
});
