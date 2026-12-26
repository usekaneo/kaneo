import { beforeEach, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

it("returns isolated statistics for populated and empty projects without embedding tasks", async () => {
  const { user, workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const { project: completed } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const { project: empty } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const earliest = new Date("2026-01-10T00:00:00.000Z");
  await db.insert(schema.taskTable).values([
    {
      projectId: project.id,
      title: "Open",
      status: "to-do",
      dueDate: new Date("2026-03-01T00:00:00.000Z"),
      dueDateTimeZone: "America/New_York",
      number: 1,
    },
    {
      projectId: project.id,
      title: "Closed",
      status: "done",
      dueDate: earliest,
      dueDateTimeZone: "Asia/Bangkok",
      number: 2,
    },
    { projectId: project.id, title: "Filed", status: "archived", number: 3 },
    { projectId: project.id, title: "Doing", status: "in-progress", number: 4 },
    { projectId: completed.id, title: "Finished", status: "done", number: 1 },
  ]);

  mockAuthenticatedSession(user);
  const response = await createApp().app.request(
    `/api/project?workspaceId=${workspace.id}`,
  );
  expect(response.status).toBe(200);
  const projects = (await response.json()) as {
    id: string;
    statistics: unknown;
  }[];
  expect(projects).toHaveLength(3);
  for (const entry of projects) expect(entry).not.toHaveProperty("tasks");
  const statistics = new Map(
    projects.map((entry) => [entry.id, entry.statistics]),
  );
  expect(statistics.get(project.id)).toMatchObject({
    totalTasks: 4,
    completionPercentage: 50,
    dueDate: earliest.toISOString(),
    dueDateTimeZone: "Asia/Bangkok",
  });
  expect(statistics.get(completed.id)).toMatchObject({
    totalTasks: 1,
    completionPercentage: 100,
  });
  expect(statistics.get(empty.id)).toMatchObject({
    totalTasks: 0,
    completionPercentage: 0,
    dueDate: null,
    dueDateTimeZone: null,
  });
});
