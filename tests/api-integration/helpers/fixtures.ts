import { randomUUID } from "node:crypto";
import { getTableName } from "drizzle-orm";
import type { PgInsertValue, PgTable } from "drizzle-orm/pg-core";
import db, { schema } from "../../../apps/api/src/database";
import { DEFAULT_PROJECT_COLUMNS } from "../../../apps/api/src/project/controllers/insert-project";

export async function insertFixture<T extends PgTable>(
  table: T,
  values: PgInsertValue<T>,
): Promise<T["$inferSelect"]> {
  const [row] = await db.insert(table).values(values).returning();
  if (!row) throw new Error(`Failed to seed ${getTableName(table)}`);
  return row;
}

export type SeededMemberContext = {
  user: typeof schema.userTable.$inferSelect;
  workspace: typeof schema.workspaceTable.$inferSelect;
};

export async function createWorkspaceMember(
  overrides?: Partial<{
    userName: string;
    workspaceName: string;
    role: string;
  }>,
): Promise<SeededMemberContext> {
  const userId = `user-${randomUUID()}`;
  const workspaceId = `workspace-${randomUUID()}`;

  const user = await insertFixture(schema.userTable, {
    id: userId,
    email: `${userId}@example.com`,
    emailVerified: true,
    name: overrides?.userName || "Integration Test User",
  });

  const workspace = await insertFixture(schema.workspaceTable, {
    id: workspaceId,
    createdAt: new Date(),
    name: overrides?.workspaceName || "Integration Test Workspace",
    slug: `workspace-${randomUUID()}`,
  });

  await db.insert(schema.workspaceUserTable).values({
    workspaceId: workspace.id,
    userId: user.id,
    role: overrides?.role ?? "member",
    joinedAt: new Date(),
  });

  return { user, workspace };
}

export async function createProjectFixture({
  workspaceId,
  name = "Integration Project",
  icon = "Folder",
  slug = `project-${randomUUID()}`,
}: {
  workspaceId: string;
  name?: string;
  icon?: string;
  slug?: string;
}) {
  const project = await insertFixture(schema.projectTable, {
    workspaceId,
    name,
    icon,
    slug,
  });

  const insertedColumns = await db
    .insert(schema.columnTable)
    .values(
      DEFAULT_PROJECT_COLUMNS.map((column) => ({
        ...column,
        projectId: project.id,
      })),
    )
    .returning();

  const columnsBySlug = new Map(
    insertedColumns.map((column) => [column.slug, column]),
  );

  const todo = columnsBySlug.get("to-do");
  const inProgress = columnsBySlug.get("in-progress");
  const inReview = columnsBySlug.get("in-review");
  const done = columnsBySlug.get("done");

  if (!todo || !inProgress || !inReview || !done) {
    throw new Error("Failed to seed default project columns");
  }

  return {
    project,
    columns: {
      todo,
      inProgress,
      inReview,
      done,
    },
  };
}
