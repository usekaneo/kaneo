import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { savedViewTable } from "../../database/schema";
import type { SavedViewConfig } from "../config";
import { ownedSavedView, type SavedViewRef } from "../owned-saved-view";
import { savedViewColumns } from "../saved-view-columns";

export default async function updateSavedView(
  ref: SavedViewRef,
  changes: { name?: string; config?: SavedViewConfig },
) {
  const [view] = await db
    .update(savedViewTable)
    .set(changes)
    .where(ownedSavedView(ref))
    .returning(savedViewColumns);
  if (!view) throw new HTTPException(404, { message: "Saved view not found" });
  return view;
}
