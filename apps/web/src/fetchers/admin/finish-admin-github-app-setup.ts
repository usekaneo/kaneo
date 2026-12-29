import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function finishAdminGithubAppSetup(json: {
  code: string;
  state: string;
}) {
  const response = await client.admin["github-app"].setup.finish.$post({
    json,
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
