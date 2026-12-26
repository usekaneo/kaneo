import { client } from "@kaneo/libs";
import type { InferRequestType, InferResponseType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type Endpoint =
  (typeof client)["telegram-integration"]["project"][":projectId"];
export type TelegramIntegration = InferResponseType<Endpoint["$get"], 200>;
export type TelegramRequest =
  | { kind: "create"; json: InferRequestType<Endpoint["$post"]>["json"] }
  | { kind: "update"; json: InferRequestType<Endpoint["$patch"]>["json"] };

export async function getTelegramIntegration(projectId: string) {
  const response = await client["telegram-integration"].project[
    ":projectId"
  ].$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function saveTelegramIntegration(
  projectId: string,
  request: TelegramRequest,
) {
  const route = client["telegram-integration"].project[":projectId"];
  const param = { projectId };
  const response =
    request.kind === "create"
      ? await route.$post({ param, json: request.json })
      : await route.$patch({ param, json: request.json });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
