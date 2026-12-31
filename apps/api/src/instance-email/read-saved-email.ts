import { eq } from "drizzle-orm";
import db from "../database";
import { instanceEmailTable } from "../database/schema";
import type { DbOrTx } from "../project-access/db-or-tx";

export const INSTANCE_EMAIL_ID = "instance";

export type SavedEmail = typeof instanceEmailTable.$inferSelect;

export async function readSavedEmail(
  tx: DbOrTx = db,
): Promise<SavedEmail | null> {
  const [row] = await tx
    .select()
    .from(instanceEmailTable)
    .where(eq(instanceEmailTable.id, INSTANCE_EMAIL_ID))
    .limit(1);
  return row ?? null;
}
