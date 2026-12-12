import { and, eq, isNull, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../database";
import { labelTable } from "../database/schema";

type LabelDatabase =
  | typeof db
  | Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function ensureWorkspaceLabel(
  database: LabelDatabase,
  name: string,
  color: string,
  workspaceId: string,
) {
  await database
    .insert(labelTable)
    .values({ name, color, taskId: null, workspaceId })
    .onConflictDoNothing({
      target: [labelTable.workspaceId, labelTable.name],
      where: sql`${labelTable.taskId} is null`,
    });

  const [label] = await database
    .select()
    .from(labelTable)
    .where(
      and(
        eq(labelTable.workspaceId, workspaceId),
        eq(labelTable.name, name),
        isNull(labelTable.taskId),
      ),
    )
    .for("share");

  if (!label)
    throw new HTTPException(409, {
      message: "Labels changed concurrently; retry the request",
    });
  if (label.deletionStartedAt)
    throw new HTTPException(409, { message: "This label is being deleted" });

  return label;
}
