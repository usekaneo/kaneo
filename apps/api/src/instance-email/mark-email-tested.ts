import { and, eq } from "drizzle-orm";
import db from "../database";
import { instanceEmailTable } from "../database/schema";
import { invalidateSavedEmail } from "./get-saved-email";
import { INSTANCE_EMAIL_ID } from "./read-saved-email";

/** Ignored when the settings changed after `revision` was read. */
export async function markEmailTested(revision: string) {
  await db
    .update(instanceEmailTable)
    .set({ testedAt: new Date() })
    .where(
      and(
        eq(instanceEmailTable.id, INSTANCE_EMAIL_ID),
        eq(instanceEmailTable.revision, revision),
      ),
    );
  invalidateSavedEmail();
}
