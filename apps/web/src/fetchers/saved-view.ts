import { client } from "@kaneo/libs";
import type { InferResponseType } from "hono/client";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

const endpoint = client["saved-view"].project[":projectId"];

export type SavedView = InferResponseType<typeof endpoint.$get, 200>[number];
export type SavedViewConfig = SavedView["config"];

export async function getSavedViews(projectId: string) {
  const response = await endpoint.$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return requireRecordList(await response.json());
}

export async function createSavedView(
  projectId: string,
  view: { name: string; config: SavedViewConfig },
) {
  const response = await endpoint.$post({ param: { projectId }, json: view });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function updateSavedView(
  projectId: string,
  id: string,
  changes: { name?: string; config?: SavedViewConfig },
) {
  const response = await endpoint[":id"].$patch({
    param: { projectId, id },
    json: changes,
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function deleteSavedView(projectId: string, id: string) {
  const response = await endpoint[":id"].$delete({ param: { projectId, id } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
