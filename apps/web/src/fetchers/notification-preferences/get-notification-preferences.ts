import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { InferResponseType } from "hono/client";

export type NotificationPreferences = InferResponseType<
  (typeof client)["notification-preferences"]["$get"],
  200
>;
export type NotificationPreferenceWorkspaceRule =
  NotificationPreferences["workspaces"][number];

async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const response = await client["notification-preferences"].$get();
  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default getNotificationPreferences;
