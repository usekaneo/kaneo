import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { savedViewTable } from "../../database/schema";
import type { SavedViewConfig } from "../config";
import { savedViewColumns } from "../saved-view-columns";

const MAX_VIEWS_PER_PROJECT = 50;

export default async function createSavedView(input: {
  projectId: string;
  userId: string;
  name: string;
  config: SavedViewConfig;
}) {
  const existing = await db.$count(
    savedViewTable,
    and(
      eq(savedViewTable.projectId, input.projectId),
      eq(savedViewTable.userId, input.userId),
    ),
  );
  if (existing >= MAX_VIEWS_PER_PROJECT) {
    throw new HTTPException(409, {
      message: `You can save up to ${MAX_VIEWS_PER_PROJECT} views per project`,
    });
  }
  const [view] = await db
    .insert(savedViewTable)
    .values(input)
    .returning(savedViewColumns);
  if (!view) throw new Error("Saved view was not created");
  return view;
}
