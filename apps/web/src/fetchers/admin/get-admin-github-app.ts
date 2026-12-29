import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function getAdminGithubApp() {
  const response = await client.admin["github-app"].$get();
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
