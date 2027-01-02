import { HTTPException } from "hono/http-exception";
import db from "../../database";
import { savedViewTable } from "../../database/schema";
import { ownedSavedView, type SavedViewRef } from "../owned-saved-view";
import { savedViewColumns } from "../saved-view-columns";

export default async function deleteSavedView(ref: SavedViewRef) {
  const [view] = await db
    .delete(savedViewTable)
    .where(ownedSavedView(ref))
    .returning(savedViewColumns);
  if (!view) throw new HTTPException(404, { message: "Saved view not found" });
  return view;
}
