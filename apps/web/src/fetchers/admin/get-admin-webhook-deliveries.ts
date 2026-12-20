import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

export async function getAdminWebhookDeliveries(webhookId: string) {
  const response = await client.admin.webhooks[":webhookId"].deliveries.$get({
    param: { webhookId },
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return requireRecordList(await response.json());
}
