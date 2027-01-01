import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function duplicateProject(
  id: string,
  json: { name: string; slug: string; icon: string },
) {
  const response = await client.project[":id"].duplicate.$post({
    param: { id },
    json,
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
