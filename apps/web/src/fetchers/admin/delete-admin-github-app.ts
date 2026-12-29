import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function deleteAdminGithubApp(appId: string) {
  const response = await client.admin["github-app"][":appId"].$delete({
    param: { appId },
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
