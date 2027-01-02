import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type CreateProjectGroupRequest = InferRequestType<
  (typeof client)["project-group"]["$post"]
>["json"];

async function createProjectGroup({
  workspaceId,
  name,
}: CreateProjectGroupRequest) {
  const response = await client["project-group"].$post({
    json: { workspaceId, name },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default createProjectGroup;
