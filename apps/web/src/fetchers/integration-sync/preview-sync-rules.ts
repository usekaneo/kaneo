import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { SyncParams, SyncRules } from "./types";

export default async function previewSyncRules(
  { integrationId, ...param }: SyncParams,
  rules: SyncRules,
) {
  const response = await client["integration-sync"].project[":projectId"][
    ":provider"
  ].preview.$post({ param, query: { integrationId }, json: { rules } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
