import { eq } from "drizzle-orm";
import { instanceSettingsTable } from "../database/schema";
import type { DbOrTx } from "../project-access/db-or-tx";
import { INSTANCE_SETTINGS_ID } from "./read-stored-settings";

/** Serializes changes to settings that depend on each other. */
export async function lockInstanceSettings(tx: DbOrTx) {
  await tx
    .insert(instanceSettingsTable)
    .values({ id: INSTANCE_SETTINGS_ID })
    .onConflictDoNothing();
  await tx
    .select({ id: instanceSettingsTable.id })
    .from(instanceSettingsTable)
    .where(eq(instanceSettingsTable.id, INSTANCE_SETTINGS_ID))
    .for("update");
}
