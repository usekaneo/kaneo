import { client } from "@kaneo/libs";
import type { InferRequestType, InferResponseType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type Endpoint =
  (typeof client)["generic-webhook-integration"]["project"][":projectId"];
export type GenericWebhookIntegration = InferResponseType<
  Endpoint["$get"],
  200
>;
export type GenericWebhookRequest =
  | { kind: "create"; json: InferRequestType<Endpoint["$post"]>["json"] }
  | { kind: "update"; json: InferRequestType<Endpoint["$patch"]>["json"] };

export async function getGenericWebhookIntegration(projectId: string) {
  const response = await client["generic-webhook-integration"].project[
    ":projectId"
  ].$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function saveGenericWebhookIntegration(
  projectId: string,
  request: GenericWebhookRequest,
) {
  const route = client["generic-webhook-integration"].project[":projectId"];
  const param = { projectId };
  const response =
    request.kind === "create"
      ? await route.$post({ param, json: request.json })
      : await route.$patch({ param, json: request.json });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
