import { client } from "@kaneo/libs";
import type { InferRequestType } from "hono/client";
import { HttpError } from "@/lib/http-error";

type ArchiveProjectRequest = InferRequestType<
  (typeof client)["project"][":id"]["archive"]["$put"]
>["param"] & { action: "archive" | "unarchive" };

export default async function archiveProject({
  id,
  action,
}: ArchiveProjectRequest) {
  const response = await client.project[":id"][action].$put({ param: { id } });

  if (!response.ok) throw await HttpError.fromResponse(response);

  return response.json();
}
