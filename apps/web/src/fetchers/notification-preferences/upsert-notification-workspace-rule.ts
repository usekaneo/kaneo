import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { NotificationPreferences } from "./get-notification-preferences";
import type { InferRequestType } from "hono/client";

export type UpsertNotificationWorkspaceRuleRequest = InferRequestType<
  (typeof client)["notification-preferences"]["workspaces"][":workspaceId"]["$put"]
>["json"];

async function upsertNotificationWorkspaceRule(
  workspaceId: string,
  json: UpsertNotificationWorkspaceRuleRequest,
): Promise<NotificationPreferences> {
  const response = await client["notification-preferences"].workspaces[
    ":workspaceId"
  ].$put({ param: { workspaceId }, json });
  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default upsertNotificationWorkspaceRule;
