import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function updateAdminGithubSignIn(enabled: boolean) {
  const response = await client.admin["github-app"]["sign-in"].$put({
    json: { enabled },
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
