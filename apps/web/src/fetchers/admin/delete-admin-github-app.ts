import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function deleteAdminGithubApp() {
  const response = await client.admin["github-app"].$delete();
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
