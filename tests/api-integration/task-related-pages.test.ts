import { eq } from "drizzle-orm";
import { assert, beforeEach, describe, expect, it } from "vite-plus/test";
import db, { getDatabasePool, schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import getTasks from "../../apps/api/src/task/controllers/get-tasks";
import { mockAnonymousSession, mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

async function fixture({ columns = 1, labels = 1, links = 1 } = {}) {
  const member = await createWorkspaceMember();
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  await db
    .update(schema.projectTable)
    .set({ isPublic: true })
    .where(eq(schema.projectTable.id, project.id));
  await db.insert(schema.columnTable).values(
    Array.from({ length: columns }, (_, i) => ({
      id: `column-${i}`,
      projectId: project.id,
      slug: `extra-${i}`,
      name: `Extra ${i}`,
      position: i + 4,
    })),
  );
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    title: "Late column task",
    number: 1,
    status: `extra-${columns - 1}`,
    description: "Body",
  });
  const integration = await insertFixture(schema.integrationTable, {
    projectId: project.id,
    type: "github",
    config: "{}",
  });
  await db.insert(schema.labelTable).values(
    Array.from({ length: labels }, (_, i) => ({
      id: `label-${String(i).padStart(3, "0")}`,
      taskId: task.id,
      workspaceId: member.workspace.id,
      name: `Label ${i}`,
      color: "red",
    })),
  );
  await db.insert(schema.externalLinkTable).values(
    Array.from({ length: links }, (_, i) => ({
      id: `link-${String(i).padStart(3, "0")}`,
      taskId: task.id,
      integrationId: integration.id,
      resourceType: "issue",
      externalId: String(i),
      url: `https://example.com/issues/${i}`,
      metadata: JSON.stringify({ state: "open" }),
    })),
  );
  mockAuthenticatedSession(member.user);
  return { ...createApp(), member, project, task };
}

describe("bounded board related pages", () => {
  it("distinguishes identical public columns on different pages without exposing private IDs", async () => {
    const { app, project, task } = await fixture({ columns: 237 });
    await db
      .update(schema.columnTable)
      .set({
        slug: task.status,
        position: 0,
        name: "Repeated",
        isFinal: false,
      })
      .where(eq(schema.columnTable.projectId, project.id));
    mockAnonymousSession();
    const keys = new Set<string>();
    const containing = new Set<string>();
    for (const relatedPage of [1, 2, 3]) {
      const res = await app.request(
        `/api/public-project/${project.id}?relatedPage=${relatedPage}`,
      );
      expect(res.status).toBe(200);
      const board = await res.json();
      for (const column of board.columns) {
        expect(column).not.toHaveProperty("columnId");
        expect(column.pageKey).toEqual(expect.any(String));
        expect(column.pageKey).not.toMatch(/^column-/);
        keys.add(column.pageKey);
        if (column.tasks.length) containing.add(column.pageKey);
      }
    }
    expect(keys.size).toBe(241);
    expect(containing.size).toBe(1);
  });

  it.each([false, true])(
    "keeps duplicate statuses on the right column across metadata pages (public=%s)",
    async (publicOnly) => {
      const { project, task } = await fixture({ columns: 237 });
      await db
        .update(schema.columnTable)
        .set({ slug: task.status, isFinal: true })
        .where(eq(schema.columnTable.id, "column-0"));
      await db
        .update(schema.taskTable)
        .set({ columnId: "column-236" })
        .where(eq(schema.taskTable.id, task.id));
      const base = {
        projectId: project.id,
        title: "Same status",
        status: task.status,
      };
      await db.insert(schema.taskTable).values([
        { ...base, id: "early", number: 2, columnId: "column-0" },
        { ...base, id: "missing", number: 3, columnId: null },
        { ...base, id: "stale", number: 4, columnId: "column-1" },
      ]);

      for (const relatedPage of [1, 2, 3]) {
        const { data } = await getTasks(project.id, {
          relatedPage,
          publicOnly,
        });
        const columns = data.columns.filter(
          (column) => column.slug === task.status,
        );
        expect(columns).toHaveLength(2);
        expect(columns.flatMap((column) => column.tasks)).toHaveLength(4);
        const first = columns.find((column) => column.name === "Extra 0");
        const last = columns.find((column) => column.name === "Extra 236");
        assert(first && last);
        expect(first.tasks.map((item) => item.id)).toEqual(["early"]);
        expect(last.tasks.map((item) => item.id).sort()).toEqual(
          [task.id, "missing", "stale"].sort(),
        );
        expect(last.tasks[0]).not.toHaveProperty("boardColumnId");
        expect(last.tasks[0]).not.toHaveProperty("columnId");
        if (publicOnly) {
          expect(JSON.stringify(data)).not.toContain('"column-236"');
          expect(first).not.toHaveProperty("columnId");
        } else {
          expect(first).toHaveProperty("columnId", "column-0");
          expect(last).toHaveProperty("columnId", "column-236");
        }
      }
    },
  );
  it.each(["private", "public", "summary"])(
    "returns bounded rows and all related records on the %s board",
    async (view) => {
      const { app, project, task } = await fixture({
        columns: 237,
        labels: 237,
        links: 203,
      });
      const isPublic = view === "public";
      if (isPublic) mockAnonymousSession();
      const endpoint = isPublic ? "public-project" : "task/tasks";
      const filters =
        view === "summary"
          ? `&includeDescriptions=false&status=${task.status}`
          : "";
      const labels = new Set<string>();
      const links = new Set<string>();
      const columns = new Set<string>();
      for (let relatedPage = 1; relatedPage <= 3; relatedPage++) {
        const response = await app.request(
          `/api/${endpoint}/${project.id}?relatedPage=${relatedPage}${filters}`,
        );
        expect(response.status).toBe(200);
        const json = await response.json();
        const board = isPublic ? json : json.data;
        expect(json.pagination).toMatchObject({
          total: 1,
          totalPages: 1,
          relatedPage,
          relatedTotalPages: 3,
          relatedPageSize: 100,
        });
        expect(board.columns.length).toBeLessThanOrEqual(101);
        const tasks = board.columns.flatMap(
          (column: {
            tasks: {
              id: string;
              labels: { id: string }[];
              externalLinks: { id: string }[];
            }[];
          }) => column.tasks,
        );
        expect(tasks).toHaveLength(1);
        expect(tasks[0]).toMatchObject({
          id: task.id,
          description: view === "summary" ? null : "Body",
          descriptionDeferred: view === "summary",
        });
        expect(tasks[0].labels.length).toBeLessThanOrEqual(100);
        expect(tasks[0].externalLinks.length).toBeLessThanOrEqual(100);
        for (const value of tasks[0].labels) labels.add(value.id);
        for (const value of tasks[0].externalLinks) links.add(value.id);
        for (const value of board.columns) columns.add(value.id);
      }
      expect(labels.size).toBe(237);
      expect(links.size).toBe(203);
      expect(columns.size).toBe(241);
    },
  );
  it("does not let malformed legacy link metadata break the board", async () => {
    const { project, task } = await fixture();
    for (const metadata of ["broken {", '"primitive"', "[1,2]"]) {
      await db
        .update(schema.externalLinkTable)
        .set({ metadata })
        .where(eq(schema.externalLinkTable.id, "link-000"));
      const response = await getTasks(project.id);
      expect(
        response.data.columns
          .flatMap((column) => column.tasks)
          .find((entry) => entry.id === task.id)?.externalLinks[0]?.metadata,
      ).toBeNull();
    }
  });
  it("rejects other workspaces, revoked public visibility and invalid board options", async () => {
    const { app, project } = await fixture();
    for (const query of [
      "relatedPage=0",
      "relatedPage=1000001",
      "relatedPage=1e4",
      "includeDescriptions=0",
    ])
      expect(
        (await app.request(`/api/task/tasks/${project.id}?${query}`)).status,
      ).toBe(400);
    const other = await createWorkspaceMember();
    mockAuthenticatedSession(other.user);
    expect(
      (await app.request(`/api/task/tasks/${project.id}?relatedPage=2`)).status,
    ).toBe(404);
    mockAnonymousSession();
    await db
      .update(schema.projectTable)
      .set({ isPublic: false })
      .where(eq(schema.projectTable.id, project.id));
    expect(
      (await app.request(`/api/public-project/${project.id}?relatedPage=2`))
        .status,
    ).toBe(403);
  });
  it("keeps association counts scoped to the selected task page", async () => {
    const { project } = await fixture({ labels: 101, links: 101 });
    await db.insert(schema.taskTable).values({
      projectId: project.id,
      title: "No related records",
      number: 2,
      status: "planned",
    });
    const options = { limit: 1, sortBy: "number" } as const;
    const first = await getTasks(project.id, options);
    expect(first.pagination.relatedTotalPages).toBe(2);
    const page = await getTasks(project.id, { ...options, page: 2 });
    expect(page.data.plannedTasks).toMatchObject([
      { labels: [], externalLinks: [] },
    ]);
    expect(page.pagination.totalPages).toBe(2);
    expect(page.pagination.relatedTotalPages).toBe(1);
  });
  it("limits expensive list queries with a retryable database timeout", async () => {
    const { project } = await fixture();
    const lock = await getDatabasePool().connect();
    try {
      await lock.query("BEGIN");
      await lock.query('LOCK TABLE "task" IN ACCESS EXCLUSIVE MODE');
      await expect(getTasks(project.id)).rejects.toMatchObject({
        status: 503,
        message: "Task list request took too long; retry later",
      });
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
  });
});

it.each(["labels", "links", "columns"])(
  "detects a change in %s between public related pages",
  async (collection) => {
    const { app, project, task } = await fixture({ [collection]: 102 });
    mockAnonymousSession();
    const path = `/api/public-project/${project.id}?limit=100`;
    const first = await app.request(path);
    const before = (await first.json()).pagination;
    const stable = await app.request(path + "&relatedPage=2");
    expect((await stable.json()).pagination).toMatchObject({
      revision: before.revision,
      relatedRevision: before.relatedRevision,
    });
    if (collection === "labels") {
      await db
        .delete(schema.labelTable)
        .where(eq(schema.labelTable.id, "label-000"));
    } else if (collection === "links") {
      await db.insert(schema.externalLinkTable).values({
        id: "link---new",
        taskId: task.id,
        resourceType: "issue",
        externalId: "new",
        url: "https://example.com/new",
      });
    } else {
      await db
        .update(schema.columnTable)
        .set({ name: "Renamed" })
        .where(eq(schema.columnTable.id, "column-0"));
    }
    const later = await app.request(path + "&relatedPage=2");
    const after = (await later.json()).pagination;
    expect(after.revision).not.toBe(before.revision);
    if (collection !== "columns")
      expect(after.relatedRevision).not.toBe(before.relatedRevision);
  },
);

it("detects integration metadata updates between public related pages", async () => {
  const { app, project } = await fixture({ links: 101 });
  mockAnonymousSession();
  const path = `/api/public-project/${project.id}?limit=100`;
  const before = (await (await app.request(path)).json()).pagination;
  await db
    .update(schema.externalLinkTable)
    .set({
      metadata: JSON.stringify({
        lastSync: { title: { source: "kaneo", value: "Edited title" } },
      }),
    })
    .where(eq(schema.externalLinkTable.id, "link-000"));
  const after = (await (await app.request(path + "&relatedPage=2")).json())
    .pagination;
  expect(after.revision).not.toBe(before.revision);
  expect(after.relatedRevision).not.toBe(before.relatedRevision);
});
