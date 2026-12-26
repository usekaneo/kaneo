import { inArray, lte, sql } from "drizzle-orm";
import db from "../../database";
import { taskDescriptionNotificationTable as pending } from "../../database/schema";

// Lease a bounded batch atomically across API replicas. An interrupted
// worker leaves the rows available to the next process after one minute.
export async function claimDescriptionNotifications() {
  const now = sql`timezone('UTC', statement_timestamp())`;
  const due = db
    .select({ id: pending.id })
    .from(pending)
    .where(lte(pending.dueAt, now))
    .orderBy(pending.dueAt)
    .limit(10)
    .for("update", { skipLocked: true });
  return db
    .update(pending)
    .set({
      dueAt: sql`${now} + interval '1 minute'`,
      attempts: sql`${pending.attempts} + 1`,
    })
    .where(inArray(pending.id, due))
    .returning({ id: pending.id, attempts: pending.attempts });
}
