import { eq } from "drizzle-orm";
import { assert, beforeEach, describe, expect, it } from "vite-plus/test";
import {
  CALENDAR_DESCRIPTION_CHARACTERS,
  CALENDAR_TASK_BATCH_SIZE,
} from "../../apps/api/src/calendar-feed/service";
import db, { schema } from "../../apps/api/src/database";
import { calendarFeedTable } from "../../apps/api/src/database/schema";
import { createApp } from "../../apps/api/src/index";
import updateLabel from "../../apps/api/src/label/controllers/update-label";
import { mockAnonymousSession, mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

async function setup(role = "owner") {
  const member = await createWorkspaceMember({ role });
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const shared = { color: "gray", workspaceId: member.workspace.id };
  const release = { ...shared, id: "release", name: "Release" };
  const maintenance = { ...shared, id: "maintenance", name: "Maintenance" };
  const labels = [release, maintenance];
  await db.insert(schema.labelTable).values(labels);
  const session = mockAuthenticatedSession(member.user);
  const { app } = createApp();
  const endpoint = `/api/calendar-feed/project/${project.id}`;
  const create = (
    body: unknown = {
      labelIds: labels.map((label) => label.id),
      timeZone: "Europe/Berlin",
    },
  ) =>
    app.request(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return {
    member,
    project,
    labels,
    release,
    maintenance,
    session,
    app,
    endpoint,
    create,
  };
}

type Feed = typeof calendarFeedTable.$inferSelect;
const feedPath = (feed: Feed) =>
  `/api/calendar-feed/${feed.token}/calendar.ics`;

describe("API integration: calendar feeds", () => {
  beforeEach(resetTestDatabase);

  it("keeps a selected due day when the subscription uses a different time zone", async () => {
    const { project, create, app } = await setup();
    await db.insert(schema.taskTable).values({
      projectId: project.id,
      title: "Due in Vancouver",
      dueDate: new Date("2026-12-01T07:00:00Z"),
      dueDateTimeZone: "America/Vancouver",
    });
    const feed = (await (
      await create({ labelIds: [], timeZone: "America/Los_Angeles" })
    ).json()) as Feed;
    const text = await (await app.request(feedPath(feed))).text();
    expect(text).toContain("DTSTART;VALUE=DATE:20261201");
    expect(text).toContain("DTEND;VALUE=DATE:20261202");
  });

  it("keeps pre-upgrade feeds matching by current definition name without widening new subscriptions", async () => {
    const {
      member,
      project,
      release: definition,
      create,
      app,
      endpoint,
    } = await setup();
    const workspaceId = member.workspace.id;
    const { project: other } = await createProjectFixture({ workspaceId });
    const { workspace: foreign } = await createWorkspaceMember();
    const [existing, later, elsewhere, inconsistent, linked] = await db
      .insert(schema.taskTable)
      .values(
        [
          "Existing provider",
          "Later provider",
          "Other project",
          "Other workspace",
          "Assigned",
        ].map((title, index) => ({
          title,
          projectId: index === 2 ? other.id : project.id,
          number: index + 1,
          dueDate: new Date(),
        })),
      )
      .returning();
    assert(existing && later && elsewhere && inconsistent && linked);
    const label = { workspaceId, name: definition.name, color: "red" };
    await db.insert(schema.labelTable).values([
      { ...label, taskId: existing.id },
      { ...label, taskId: elsewhere.id },
      { ...label, taskId: inconsistent.id, workspaceId: foreign.id },
      { ...label, taskId: linked.id, workspaceLabelId: definition.id },
    ]);
    // 2.52 stored bare definition IDs, even when the picker submitted a task copy.
    const labelIds = [definition.id];
    const legacy = await insertFixture(calendarFeedTable, {
      projectId: project.id,
      labelIds,
      token: "c".repeat(64),
    });
    const current = (await (await create({ labelIds })).json()) as Feed;
    expect(current.labelIds).toEqual(labelIds);
    const listed = (await (await app.request(endpoint)).json()) as Feed[];
    expect(listed.map((feed) => feed.labelIds)).toEqual([labelIds, labelIds]);
    await db.insert(schema.labelTable).values({ ...label, taskId: later.id });
    mockAnonymousSession();
    const calendar = async (feed: Feed) =>
      (await app.request(feedPath(feed))).text();
    const before = await calendar(legacy);
    expect(before).toContain("SUMMARY:Existing provider");
    expect(before).toContain("SUMMARY:Later provider");
    expect(before).toContain("SUMMARY:Assigned");
    expect(before).not.toContain("Other project");
    expect(before).not.toContain("Other workspace");
    const strict = await calendar(current);
    expect(strict).toContain("SUMMARY:Assigned");
    expect(strict).not.toContain("provider");
    expect(strict).not.toContain("Other project");
    expect(strict).not.toContain("Other workspace");
    await updateLabel(definition.id, "Renamed", "blue");
    const renamed = await calendar(legacy);
    expect(renamed).toContain("SUMMARY:Assigned");
    expect(renamed).not.toContain("provider");
    await db
      .insert(schema.labelTable)
      .values({ ...label, name: "Renamed", taskId: later.id });
    expect(await calendar(legacy)).toContain("SUMMARY:Later provider");
    const currentRenamed = await calendar(current);
    expect(currentRenamed).toContain("SUMMARY:Assigned");
    expect(currentRenamed).not.toContain("SUMMARY:Later provider");
    await db
      .update(schema.labelTable)
      .set({ deletionStartedAt: new Date() })
      .where(eq(schema.labelTable.id, definition.id));
    expect(await calendar(legacy)).not.toContain("BEGIN:VEVENT");
    await db
      .delete(schema.labelTable)
      .where(eq(schema.labelTable.id, definition.id));
    const deleted = await calendar(current);
    expect(deleted).toContain("BEGIN:VCALENDAR");
    expect(deleted).not.toContain("BEGIN:VEVENT");
    await db.insert(schema.labelTable).values({ ...label, name: "Renamed" });
    expect(await calendar(legacy)).not.toContain("BEGIN:VEVENT");
    expect(await calendar(current)).not.toContain("BEGIN:VEVENT");
  });

  it("rejects a representative from a hidden project", async () => {
    const { member, project, create } = await setup("admin");
    const workspaceId = member.workspace.id;
    const other = await createProjectFixture({ workspaceId });
    const task = await insertFixture(schema.taskTable, {
      projectId: other.project.id,
      title: "Hidden",
    });
    const copy = await insertFixture(schema.labelTable, {
      workspaceId,
      taskId: task.id,
      name: "Secret",
      color: "red",
    });
    const target = await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Visible",
    });
    const otherCopy = await insertFixture(schema.labelTable, {
      workspaceId,
      taskId: target.id,
      name: copy.name,
      color: "red",
    });
    await db.insert(schema.workspaceMemberAccessTable).values({
      workspaceId,
      userId: member.user.id,
      projectAccess: "selected",
    });
    await db.insert(schema.workspaceMemberProjectTable).values({
      workspaceId,
      userId: member.user.id,
      projectId: project.id,
    });
    expect((await create({ labelIds: [copy.id] })).status).toBe(400);
    expect(
      await db.query.labelTable.findMany({
        where: eq(schema.labelTable.name, copy.name),
      }),
    ).toEqual(expect.arrayContaining([copy, otherCopy]));
    expect((await create({ labelIds: [otherCopy.id] })).status).toBe(201);
  });

  it("includes all scheduled project tasks without label permissions when filters are omitted", async () => {
    const { member, project, release, session, app, create, endpoint } =
      await setup("calendar-publisher");
    await db.insert(schema.workspaceRoleTable).values({
      workspaceId: member.workspace.id,
      role: "calendar-publisher",
      permission: JSON.stringify({ project: ["share"] }),
    });
    const { project: otherProject } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const foreign = await createWorkspaceMember();
    const { project: foreignProject } = await createProjectFixture({
      workspaceId: foreign.workspace.id,
    });
    await db.insert(schema.taskTable).values([
      {
        id: "scheduled",
        title: "Scheduled labeled",
        projectId: project.id,
        number: 1,
        dueDate: new Date(),
      },
      {
        title: "Scheduled unlabeled",
        projectId: project.id,
        number: 2,
        startDate: new Date(),
      },
      { title: "Unscheduled", projectId: project.id, number: 3 },
      {
        title: "Other project",
        projectId: otherProject.id,
        dueDate: new Date(),
      },
      {
        title: "Foreign workspace",
        projectId: foreignProject.id,
        dueDate: new Date(),
      },
    ]);
    await db.insert(schema.labelTable).values({
      name: release.name,
      color: "gray",
      workspaceId: member.workspace.id,
      taskId: "scheduled",
    });
    const response = await create({});
    expect(response.status).toBe(201);
    const feed = (await response.json()) as Feed;
    expect(feed.labelIds).toEqual([]);
    expect(feed.timeZone).toBe("UTC");
    expect(await (await app.request(endpoint)).json()).toEqual([feed]);
    session.mockResolvedValue(null);
    const calendar = await (await app.request(feedPath(feed))).text();
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(calendar).toContain("SUMMARY:Scheduled labeled");
    expect(calendar).toContain("SUMMARY:Scheduled unlabeled");
    expect(calendar).not.toContain("SUMMARY:Unscheduled");
    expect(calendar).not.toContain("SUMMARY:Other project");
    expect(calendar).not.toContain("SUMMARY:Foreign workspace");
  });

  it("creates a feed in a workspace with no labels", async () => {
    const { labels, create } = await setup();
    for (const label of labels)
      await db
        .delete(schema.labelTable)
        .where(eq(schema.labelTable.id, label.id));
    const response = await create({ labelIds: [] });
    expect(response.status).toBe(201);
    expect(((await response.json()) as Feed).labelIds).toEqual([]);
    expect(await db.select().from(schema.labelTable)).toHaveLength(0);
  });

  it("creates distinct persistent subscriptions and exposes only scheduled matching project tasks without a session", async () => {
    const {
      member,
      project,
      release,
      maintenance,
      session,
      app,
      create,
      endpoint,
    } = await setup();
    const { project: otherProject } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const tasks = await db
      .insert(schema.taskTable)
      .values([
        {
          title: "Both labels",
          projectId: project.id,
          number: 1,
          startDate: new Date("2026-09-22T22:00:00Z"),
          dueDate: new Date("2026-09-24T22:00:00Z"),
        },
        {
          title: "Only maintenance",
          projectId: project.id,
          number: 2,
          dueDate: new Date("2026-09-25T22:00:00Z"),
        },
        {
          title: "Start only",
          projectId: project.id,
          number: 3,
          startDate: new Date("2026-09-27T22:00:00Z"),
        },
        { title: "Unscheduled", projectId: project.id, number: 4 },
        {
          title: "No matching label",
          projectId: project.id,
          number: 5,
          dueDate: new Date(),
        },
        {
          title: "Another project",
          projectId: otherProject.id,
          number: 1,
          dueDate: new Date(),
        },
      ])
      .returning();
    const both = tasks.find((task) => task.title === "Both labels");
    assert(both);
    const assignment = (taskId: string, label: typeof release) => ({
      name: label.name,
      workspaceLabelId: label.id,
      color: label.color,
      workspaceId: member.workspace.id,
      taskId,
    });
    await db
      .insert(schema.labelTable)
      .values([
        ...tasks
          .filter((task) => task.title !== "No matching label")
          .map((task) =>
            assignment(
              task.id,
              task.title === "Only maintenance" ? maintenance : release,
            ),
          ),
        assignment(both.id, maintenance),
      ]);
    const created = await create();
    expect(created.status).toBe(201);
    const feed = (await created.json()) as Feed;
    expect(feed.token).toMatch(/^[a-f0-9]{64}$/);
    const second = (await (await create()).json()) as Feed;
    expect(second.token).not.toBe(feed.token);
    expect(await (await app.request(endpoint)).json()).toHaveLength(2);
    session.mockResolvedValue(null);
    const response = await app.request(feedPath(feed));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/calendar; charset=utf-8",
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const ics = await response.text();
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    for (const title of ["Both labels", "Only maintenance", "Start only"])
      expect(ics).toContain(`SUMMARY:${title}`);
    for (const title of ["Unscheduled", "No matching label", "Another project"])
      expect(ics).not.toContain(title);
    expect(ics).toContain(
      "DTSTART;VALUE=DATE:20260923\r\nDTEND;VALUE=DATE:20260926",
    );
    await db
      .update(schema.taskTable)
      .set({ title: "Rescheduled", dueDate: new Date("2026-10-01T22:00:00Z") })
      .where(eq(schema.taskTable.id, both.id));
    const refreshed = await (await app.request(feedPath(feed))).text();
    expect(refreshed).toContain("SUMMARY:Rescheduled");
    expect(refreshed).toContain(`UID:${both.id}@kaneo`);
    expect(refreshed).toContain("DTEND;VALUE=DATE:20261003");
    await db
      .update(schema.taskTable)
      .set({ projectId: otherProject.id, number: 10 })
      .where(eq(schema.taskTable.id, both.id));
    expect(await (await app.request(feedPath(feed))).text()).not.toContain(
      "Rescheduled",
    );
  });

  it("streams filtered tasks across batches once and bounds oversized Unicode text", async () => {
    const { member, project, labels, app, create } = await setup();
    const count = CALENDAR_TASK_BATCH_SIZE * 2 + 3;
    const description =
      "🚀".repeat(CALENDAR_DESCRIPTION_CHARACTERS) + "omitted".repeat(150_000);
    const tasks = await db
      .insert(schema.taskTable)
      .values(
        Array.from({ length: count }, (_, i) => ({
          title: i === 0 ? "T".repeat(1100) : `Task ${i}`,
          description:
            i === 0 ? description : i === 1 ? "Short description" : null,
          projectId: project.id,
          number: i + 1,
          dueDate: new Date("2026-09-23T00:00:00Z"),
        })),
      )
      .returning();
    await db.insert(schema.labelTable).values(
      tasks.flatMap((task) =>
        labels.map((label) => ({
          name: label.name,
          workspaceLabelId: label.id,
          color: "gray",
          workspaceId: member.workspace.id,
          taskId: task.id,
        })),
      ),
    );
    const feed = (await (await create()).json()) as Feed;
    const response = await app.request(feedPath(feed));
    expect(response.status).toBe(200);
    const text = await response.text();
    const unfolded = text.replaceAll("\r\n ", "");
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(count);
    for (const task of tasks)
      expect(unfolded.split(`UID:${task.id}@kaneo\r\n`)).toHaveLength(2);
    expect(unfolded).toContain(
      `DESCRIPTION:${"🚀".repeat(CALENDAR_DESCRIPTION_CHARACTERS)}…\r\n`,
    );
    expect(unfolded).toContain("DESCRIPTION:Short description\r\n");
    expect(unfolded).toContain(`SUMMARY:${"T".repeat(1024)}…\r\n`);
    expect(unfolded).not.toContain("omitted");
    expect(Buffer.byteLength(text)).toBeLessThan(100_000);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it.each([true, false])(
    "keeps feeds stable after a task label is removed (workspace definition: %s)",
    async (hasDefinition) => {
      const { member, project, release, app, create } = await setup();
      const tasks = await db
        .insert(schema.taskTable)
        .values([
          {
            title: "Original assignment",
            projectId: project.id,
            number: 1,
            dueDate: new Date(),
          },
          {
            title: "Remaining assignment",
            projectId: project.id,
            number: 2,
            dueDate: new Date(),
          },
        ])
        .returning();
      const [original, remaining] = await db
        .insert(schema.labelTable)
        .values(
          tasks.map((task) => ({
            name: release.name,
            workspaceLabelId: release.id,
            color: "gray",
            workspaceId: member.workspace.id,
            taskId: task.id,
          })),
        )
        .returning();
      assert(original && remaining);
      if (!hasDefinition)
        await db
          .delete(schema.labelTable)
          .where(eq(schema.labelTable.id, release.id));
      const response = await create({ labelIds: [original.id, remaining.id] });
      expect(response.status).toBe(201);
      const feed = (await response.json()) as Feed;
      expect(feed.labelIds).toHaveLength(1);
      if (hasDefinition) expect(feed.labelIds).toEqual([release.id]);
      else expect(feed.labelIds[0]).toMatch(/^project:/);
      await updateLabel(original.id, "Unrelated", "gray");
      expect(await (await app.request(feedPath(feed))).text()).toContain(
        "SUMMARY:Remaining assignment",
      );
      await db
        .delete(schema.labelTable)
        .where(eq(schema.labelTable.id, original.id));
      expect(await (await app.request(feedPath(feed))).text()).toContain(
        "SUMMARY:Remaining assignment",
      );
      if (hasDefinition)
        await updateLabel(release.id, "Renamed workspace label", "gray");
      expect(await (await app.request(feedPath(feed))).text()).toContain(
        "SUMMARY:Remaining assignment",
      );
    },
  );

  it.each([{ permissions: [] }, { permissions: ["create"] }])(
    "never changes task assignments or creates workspace definitions for a publisher with label permissions %j",
    async ({ permissions }) => {
      const { member, project, release, create, app, endpoint } =
        await setup("calendar-publisher");
      await db.insert(schema.workspaceRoleTable).values({
        workspaceId: member.workspace.id,
        role: "calendar-publisher",
        permission: JSON.stringify({ project: ["share"], label: permissions }),
      });
      expect((await create({ labelIds: [release.id] })).status).toBe(201);
      const task = await insertFixture(schema.taskTable, {
        title: "Legacy assignment",
        projectId: project.id,
        dueDate: new Date(),
      });
      const copy = await insertFixture(schema.labelTable, {
        name: "Legacy",
        color: "gray",
        workspaceId: member.workspace.id,
        taskId: task.id,
      });
      const response = await create({ labelIds: [copy.id] });
      expect(response.status).toBe(201);
      const feed = (await response.json()) as Feed;
      expect((await app.request(endpoint + "/labels")).status).toBe(200);
      expect(await (await app.request(feedPath(feed))).text()).toContain(
        "SUMMARY:Legacy assignment",
      );
      expect(
        await db
          .select()
          .from(schema.labelTable)
          .where(eq(schema.labelTable.name, copy.name)),
      ).toEqual([copy]);
    },
  );

  it("resolves one visible representative to all matching project-only assignments without mixing catalog identities", async () => {
    const { member, project, release, create, app, endpoint } = await setup();
    const workspaceId = member.workspace.id;
    const other = await createProjectFixture({ workspaceId });
    const tasks = await db
      .insert(schema.taskTable)
      .values(
        [
          "Another project",
          "First local",
          "Second local",
          "Catalog task",
          "Different name",
        ].map((title, index) => ({
          title,
          number: index + 1,
          projectId: index === 0 || index === 4 ? other.project.id : project.id,
          dueDate: new Date(),
        })),
      )
      .returning();
    const [representative, local, , linkedCopy, otherOnly] = await db
      .insert(schema.labelTable)
      .values(
        tasks.map((task) => ({
          workspaceId,
          name: task.title === "Different name" ? "Elsewhere" : release.name,
          color: "gray",
          workspaceLabelId: task.title === "Catalog task" ? release.id : null,
          taskId: task.id,
        })),
      )
      .returning();
    assert(representative && local && linkedCopy && otherOnly);
    const options = (await (
      await app.request(endpoint + "/labels")
    ).json()) as { id: string; name: string; scope: string }[];
    const provider = options.find((option) => option.scope === "project");
    expect(options).toHaveLength(3);
    assert(provider?.id);
    expect(provider.name).toBe(release.name);
    expect(options).toContainEqual(
      expect.objectContaining({ id: release.id, scope: "workspace" }),
    );
    expect((await create({ labelIds: [otherOnly.id] })).status).toBe(400);
    const otherOptions = (await (
      await app.request(
        "/api/calendar-feed/project/" + other.project.id + "/labels",
      )
    ).json()) as typeof options;
    const foreign = otherOptions.find(
      (option) => option.scope === "project" && option.name === release.name,
    );
    assert(foreign?.id);
    expect((await create({ labelIds: [foreign.id] })).status).toBe(400);
    const response = await create({ labelIds: [representative.id] });
    expect(response.status).toBe(201);
    const feed = (await response.json()) as Feed;
    expect(feed.labelIds).toEqual([provider.id]);
    const direct = (await (
      await create({ labelIds: feed.labelIds })
    ).json()) as Feed;
    const catalog = (await (
      await create({ labelIds: [linkedCopy.id] })
    ).json()) as Feed;
    expect(catalog.labelIds).toEqual([release.id]);
    mockAnonymousSession();
    for (const subscription of [feed, direct]) {
      const events = await (await app.request(feedPath(subscription))).text();
      expect(events).toContain("SUMMARY:First local");
      expect(events).toContain("SUMMARY:Second local");
      expect(events).not.toContain("Catalog task");
      expect(events).not.toContain("Another project");
    }
    const catalogEvents = await (await app.request(feedPath(catalog))).text();
    expect(catalogEvents).toContain("SUMMARY:Catalog task");
    expect(catalogEvents).not.toContain("First local");
    await db
      .delete(schema.labelTable)
      .where(eq(schema.labelTable.id, local.id));
    await updateLabel(release.id, "Renamed", "blue");
    const afterRename = await (await app.request(feedPath(feed))).text();
    expect(afterRename).toContain("SUMMARY:Second local");
    expect(afterRename).not.toContain("First local");
    expect(afterRename).not.toContain("Catalog task");
  });

  it("revokes one link without affecting others and cascades project deletion", async () => {
    const { app, project, endpoint, create } = await setup();
    const first = (await (await create()).json()) as Feed;
    const second = (await (await create()).json()) as Feed;
    expect(
      (await app.request(`${endpoint}/${first.id}`, { method: "DELETE" }))
        .status,
    ).toBe(200);
    expect((await app.request(feedPath(first))).status).toBe(404);
    expect((await app.request(feedPath(second))).status).toBe(200);
    await db
      .delete(schema.projectTable)
      .where(eq(schema.projectTable.id, project.id));
    expect((await app.request(feedPath(second))).status).toBe(404);
    expect(await db.select().from(calendarFeedTable)).toHaveLength(0);
  });

  it("denies feed creation, listing and revocation without project sharing permission", async () => {
    const { app, endpoint, create } = await setup("member");
    expect((await create()).status).toBe(403);
    expect((await app.request(endpoint)).status).toBe(403);
    expect((await app.request(`${endpoint}/labels`)).status).toBe(403);
    expect(
      (await app.request(`${endpoint}/anything`, { method: "DELETE" })).status,
    ).toBe(403);
  });

  it("rejects unauthenticated management requests and invalid secret links", async () => {
    mockAnonymousSession();
    const { app } = createApp();
    expect(
      (await app.request("/api/calendar-feed/project/missing/labels")).status,
    ).toBe(401);
    for (const method of ["GET", "POST", "DELETE"]) {
      const path = `/api/calendar-feed/project/missing${method === "DELETE" ? "/feed" : ""}`;
      expect((await app.request(path, { method })).status).toBe(401);
    }
    expect(
      (await app.request(`/api/calendar-feed/${"a".repeat(64)}/calendar.ics`))
        .status,
    ).toBe(404);
    expect(
      (await app.request("/api/calendar-feed/invalid/calendar.ics")).status,
    ).toBe(400);
  });

  it("rejects foreign-workspace labels, invalid selections, and invalid time zones", async () => {
    const { create, release } = await setup();
    const foreign = await createWorkspaceMember();
    const foreignLabel = await insertFixture(schema.labelTable, {
      name: "Foreign",
      color: "gray",
      workspaceId: foreign.workspace.id,
    });
    for (const body of [
      { labelIds: [foreignLabel.id] },
      { labelIds: [""] },
      { labelIds: ["missing"] },
      { labelIds: [release.id], timeZone: "Not/A_Zone" },
      { labelIds: Array(101).fill(release.id) },
    ])
      expect((await create(body)).status).toBe(400);
    const response = await create({ labelIds: [release.id, release.id] });
    expect(response.status).toBe(201);
    expect(((await response.json()) as Feed).labelIds).toEqual([release.id]);
  });

  it("does not allow a project or workspace ID to authorize another project's feed", async () => {
    const { app, endpoint, create, session } = await setup();
    const feed = (await (await create()).json()) as Feed;
    const outsider = await createWorkspaceMember({ role: "owner" });
    const { project: outsiderProject } = await createProjectFixture({
      workspaceId: outsider.workspace.id,
    });
    session.mockRestore();
    mockAuthenticatedSession(outsider.user);
    expect(
      (
        await app.request(
          `${endpoint}/labels?workspaceId=${outsider.workspace.id}`,
        )
      ).status,
    ).toBe(404);
    expect(
      (await app.request(`${endpoint}?workspaceId=${outsider.workspace.id}`))
        .status,
    ).toBe(404);
    expect(
      (
        await app.request(
          `/api/calendar-feed/project/${outsiderProject.id}/${feed.id}`,
          {
            method: "DELETE",
          },
        )
      ).status,
    ).toBe(404);
    expect(
      (await app.request(`${endpoint}/${feed.id}`, { method: "DELETE" }))
        .status,
    ).toBe(404);
    expect((await app.request(feedPath(feed))).status).toBe(200);
  });
});
