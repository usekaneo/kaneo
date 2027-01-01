import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
  insertFixture,
} from "./helpers/fixtures";

describe("project duplication", () => {
  beforeEach(resetTestDatabase);

  it("copies only board configuration and custom field definitions with unique keys", async () => {
    const member = await createWorkspaceMember({ role: "admin" });
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
      name: "Original",
      slug: "ORIGINAL",
    });
    await db
      .update(schema.projectTable)
      .set({ isPublic: true, includeSubtasks: false })
      .where(eq(schema.projectTable.id, project.id));
    await db
      .update(schema.columnTable)
      .set({ name: "Queue", color: "red", icon: "Circle" })
      .where(eq(schema.columnTable.id, columns.todo.id));
    const field = await insertFixture(schema.customFieldDefinitionTable, {
      projectId: project.id,
      name: "Size",
      type: "dropdown",
      required: true,
      defaultValue: "M",
      options: ["S", "M", "L"],
      hiddenOptions: ["L"],
      position: 3,
    });
    await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Not copied",
      status: columns.todo.slug,
    });
    mockAuthenticatedSession(member.user);
    const { app } = createApp();
    const duplicate = (name: string, slug: string) =>
      app.request(`/api/project/${project.id}/duplicate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, slug, icon: "Rocket" }),
      });
    const [first, second] = await Promise.all([
      duplicate("Copy one", "CO"),
      duplicate("Copy two", "CT"),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const copy = await first.json();
    const other = await second.json();
    expect(copy).toMatchObject({
      workspaceId: member.workspace.id,
      name: "Copy one",
      isPublic: false,
      includeSubtasks: false,
      lastTaskNumber: 0,
    });
    expect([copy.slug, other.slug]).toEqual(["CO", "CT"]);
    expect(copy.icon).toBe("Rocket");
    const sourceColumns = await db.query.columnTable.findMany({
      where: eq(schema.columnTable.projectId, project.id),
      orderBy: (c, { asc }) => [asc(c.position)],
    });
    const copiedColumns = await db.query.columnTable.findMany({
      where: eq(schema.columnTable.projectId, copy.id),
      orderBy: (c, { asc }) => [asc(c.position)],
    });
    expect(
      copiedColumns.map(({ name, slug, position, icon, color, isFinal }) => ({
        name,
        slug,
        position,
        icon,
        color,
        isFinal,
      })),
    ).toEqual(
      sourceColumns.map(({ name, slug, position, icon, color, isFinal }) => ({
        name,
        slug,
        position,
        icon,
        color,
        isFinal,
      })),
    );
    expect(copiedColumns[0]?.id).not.toBe(sourceColumns[0]?.id);
    const fields = await db.query.customFieldDefinitionTable.findMany({
      where: eq(schema.customFieldDefinitionTable.projectId, copy.id),
    });
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({
      name: field.name,
      type: field.type,
      required: true,
      defaultValue: "M",
      options: ["S", "M", "L"],
      hiddenOptions: [],
      position: 3,
    });
    expect(fields[0]?.id).not.toBe(field.id);
    expect(
      await db.query.taskTable.findMany({
        where: eq(schema.taskTable.projectId, copy.id),
      }),
    ).toEqual([]);
    expect((await duplicate("  ", "NEW")).status).toBe(400);
    expect((await duplicate("Original", "NEW")).status).toBe(400);
    expect((await duplicate("original", "NEW")).status).toBe(400);
    expect((await duplicate("Copy three", "co")).status).toBe(409);
  });

  it("rejects duplication without project creation permission or access to the source", async () => {
    const owner = await createWorkspaceMember({ role: "admin" });
    const { project } = await createProjectFixture({
      workspaceId: owner.workspace.id,
    });
    const viewer = await insertFixture(schema.userTable, {
      email: "duplicate-viewer@example.com",
      emailVerified: true,
      name: "Viewer",
    });
    await insertFixture(schema.workspaceUserTable, {
      workspaceId: owner.workspace.id,
      userId: viewer.id,
      role: "viewer",
      joinedAt: new Date(),
    });
    const outsider = await createWorkspaceMember();
    const { app } = createApp();
    const duplicate = () =>
      app.request(`/api/project/${project.id}/duplicate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Copy", slug: "COP", icon: "Layout" }),
      });
    mockAuthenticatedSession(viewer);
    expect((await duplicate()).status).toBe(403);
    mockAuthenticatedSession(outsider.user);
    expect((await duplicate()).status).toBe(404);
  });
});
