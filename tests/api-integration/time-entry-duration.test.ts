import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

async function seedTaskFor(workspaceId: string) {
  const { project, columns } = await createProjectFixture({ workspaceId });
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      title: "Tracked task",
      description: "",
      priority: "low",
      status: "to-do",
      columnId: columns.todo?.id ?? null,
      number: 1,
      position: 1,
    })
    .returning();
  return task;
}

// Runs the shipped migration rather than a copy of its SQL, so the test covers
// the artifact that actually reaches an upgraded installation.
async function runDurationBackfillMigration() {
  const file = new URL(
    "../../apps/api/drizzle/0043_backfill_time_entry_durations.sql",
    import.meta.url,
  );
  const statements = readFileSync(file, "utf8")
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await db.execute(sql.raw(statement));
  }
}

beforeEach(async () => {
  await resetTestDatabase();
});

async function createEntry(times: { startTime: string; endTime?: string }) {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const task = await seedTaskFor(workspace.id);
  mockAuthenticatedSession(user);
  return createApp().app.request("/api/time-entry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskId: task.id, ...times }),
  });
}

describe("time entry duration", () => {
  const startTime = "2026-01-01T09:00:00.000Z";

  it("records elapsed seconds when the entry is created already closed", async () => {
    const response = await createEntry({
      startTime,
      endTime: "2026-01-01T10:30:00.000Z",
    });
    expect(response.status).toBe(200);
    expect((await response.json()).duration).toBe(5400);
  });

  it("leaves duration unset while the entry is still running", async () => {
    const response = await createEntry({ startTime });
    expect(response.status).toBe(200);
    expect((await response.json()).duration).toBeNull();
  });

  it.each([
    {
      reason: "an end time before the start time",
      times: { startTime: "2026-01-01T10:00:00.000Z", endTime: startTime },
    },
    {
      reason: "an unparseable start time",
      times: { startTime: "not-a-date" },
    },
    {
      reason: "a calendar-invalid timestamp",
      times: { startTime: "2026-02-30T10:00:00Z" },
    },
    {
      reason: "a non-ISO date format",
      times: { startTime: "01/02/2026" },
    },
    {
      reason: "an unparseable end time",
      times: { startTime, endTime: "garbage" },
    },
    {
      reason: "a span that would overflow the duration column",
      times: { startTime: "1900-01-01T00:00:00.000Z", endTime: startTime },
    },
  ])("rejects $reason", async ({ times }) => {
    expect((await createEntry(times)).status).toBe(400);
  });
});

it("backfills legacy durations without changing valid or oversized entries", async () => {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const task = await seedTaskFor(workspace.id);
  const startTime = new Date("2026-01-01T09:00:00.000Z");
  const base = { taskId: task.id, userId: user.id, startTime };
  await db.insert(schema.timeEntryTable).values([
    {
      ...base,
      id: "closed",
      endTime: new Date("2026-01-01T10:30:00.000Z"),
      duration: 0,
    },
    { ...base, id: "runningZero", endTime: null, duration: 0 },
    { ...base, id: "runningNonzero", endTime: null, duration: 999 },
    { ...base, id: "zeroLength", endTime: startTime, duration: null },
    {
      ...base,
      id: "correct",
      endTime: new Date("2026-01-01T09:30:00.000Z"),
      duration: 1800,
    },
    {
      ...base,
      id: "oversized",
      startTime: new Date("1900-01-01T00:00:00.000Z"),
      endTime: new Date("2026-01-01T00:00:00.000Z"),
      duration: 0,
    },
  ]);

  await runDurationBackfillMigration();

  const entries = await db
    .select({
      id: schema.timeEntryTable.id,
      duration: schema.timeEntryTable.duration,
    })
    .from(schema.timeEntryTable)
    .where(eq(schema.timeEntryTable.taskId, task.id));
  expect(
    Object.fromEntries(entries.map(({ id, duration }) => [id, duration])),
  ).toEqual({
    closed: 5400,
    runningZero: null,
    runningNonzero: null,
    zeroLength: 0,
    correct: 1800,
    oversized: 0,
  });
});
