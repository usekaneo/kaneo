import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type DeleteProjectGroupRequest = InferRequestType<
  (typeof client)["project-group"][":id"]["$delete"]
>["param"];

async function deleteProjectGroup({ id }: DeleteProjectGroupRequest) {
  const response = await client["project-group"][":id"].$delete({
    param: { id },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default deleteProjectGroup;
