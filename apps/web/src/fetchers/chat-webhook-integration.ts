import { client } from "@kaneo/libs";
import type { InferRequestType, InferResponseType } from "hono/client";
import { HttpError } from "@/lib/http-error";

export type ChatWebhookId = "slack" | "discord" | "mattermost";

function endpoint(id: ChatWebhookId) {
  return client[`${id}-integration`].project[":projectId"];
}

type Endpoint = ReturnType<typeof endpoint>;
export type ChatWebhookIntegration = InferResponseType<Endpoint["$get"], 200>;
export type ChatWebhookRequest =
  | { kind: "create"; json: InferRequestType<Endpoint["$post"]>["json"] }
  | { kind: "update"; json: InferRequestType<Endpoint["$patch"]>["json"] };

export async function getChatWebhook(id: ChatWebhookId, projectId: string) {
  const response = await endpoint(id).$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function saveChatWebhook(
  id: ChatWebhookId,
  projectId: string,
  request: ChatWebhookRequest,
) {
  const route = endpoint(id);
  const param = { projectId };
  const response =
    request.kind === "create"
      ? await route.$post({ param, json: request.json })
      : await route.$patch({ param, json: request.json });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
