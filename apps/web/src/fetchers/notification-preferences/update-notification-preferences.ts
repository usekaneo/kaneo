import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { NotificationPreferences } from "./get-notification-preferences";
import type { InferRequestType } from "hono/client";

export type UpdateNotificationPreferencesRequest = InferRequestType<
  (typeof client)["notification-preferences"]["$put"]
>["json"];

async function updateNotificationPreferences(
  json: UpdateNotificationPreferencesRequest,
): Promise<NotificationPreferences> {
  const response = await client["notification-preferences"].$put({ json });
  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default updateNotificationPreferences;
