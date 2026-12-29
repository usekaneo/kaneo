import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function updateAdminGithubSignIn(json: {
  appId: string;
  enabled: boolean;
}) {
  const response = await client.admin["github-app"]["sign-in"].$put({
    json,
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
