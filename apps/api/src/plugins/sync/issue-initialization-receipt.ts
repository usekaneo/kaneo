import { and, eq, like, sql } from "drizzle-orm";
import type db from "../../database";
import { jobLeaseTable } from "../../database/schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Keep the retry separate from the POST receipt. Only the exact committed
// link can resume initialization, including after a crash before its first PATCH.
export function queueIssueInitialization(
  tx: Transaction,
  { taskId, integrationId }: { taskId: string; integrationId: string },
  scope: string,
  linkId: string,
) {
  const expiresAt = sql`timezone('UTC', clock_timestamp()) + interval '15 minutes'`;
  return tx
    .insert(jobLeaseTable)
    .values({
      name: `sync-init:${integrationId}:${taskId}:${scope}`,
      owner: linkId,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: jobLeaseTable.name,
      set: { owner: linkId, expiresAt },
    });
}

export function clearIssueInitialization(
  database: Transaction | typeof db,
  linkId: string,
) {
  return database
    .delete(jobLeaseTable)
    .where(
      and(
        like(jobLeaseTable.name, "sync-init:%"),
        eq(jobLeaseTable.owner, linkId),
      ),
    );
}
