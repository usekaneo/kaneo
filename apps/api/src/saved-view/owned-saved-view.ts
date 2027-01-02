import { and, eq } from "drizzle-orm";
import { savedViewTable } from "../database/schema";

export type SavedViewRef = { id: string; projectId: string; userId: string };

/** Another user's view looks the same as a missing one. */
export function ownedSavedView({ id, projectId, userId }: SavedViewRef) {
  return and(
    eq(savedViewTable.id, id),
    eq(savedViewTable.projectId, projectId),
    eq(savedViewTable.userId, userId),
  );
}
