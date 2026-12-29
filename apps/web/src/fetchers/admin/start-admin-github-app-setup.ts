import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { GithubAppSetupValues } from "./github-app-types";

export async function startAdminGithubAppSetup(json: GithubAppSetupValues) {
  const response = await client.admin["github-app"].setup.$post({ json });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
