import { and, asc, eq } from "drizzle-orm";
import db from "../../database";
import { savedViewTable } from "../../database/schema";
import { savedViewColumns } from "../saved-view-columns";

export default async function getSavedViews(projectId: string, userId: string) {
  return db
    .select(savedViewColumns)
    .from(savedViewTable)
    .where(
      and(
        eq(savedViewTable.projectId, projectId),
        eq(savedViewTable.userId, userId),
      ),
    )
    .orderBy(asc(savedViewTable.createdAt), asc(savedViewTable.id));
}
