import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { ChatWebhookId } from "./chat-webhook-integration";

export type DeliveryId = ChatWebhookId | "telegram" | "webhook";

export async function deleteDeliveryIntegration(
  id: DeliveryId,
  projectId: string,
) {
  const name = id === "webhook" ? "generic-webhook" : id;
  const response = await client[`${name}-integration`].project[
    ":projectId"
  ].$delete({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
}
