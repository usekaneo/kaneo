import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type UpdateProjectGroupRequest = InferRequestType<
  (typeof client)["project-group"][":id"]["$put"]
>["json"] &
  InferRequestType<(typeof client)["project-group"][":id"]["$put"]>["param"];

async function updateProjectGroup({ id, name }: UpdateProjectGroupRequest) {
  const response = await client["project-group"][":id"].$put({
    param: { id },
    json: { name },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default updateProjectGroup;
