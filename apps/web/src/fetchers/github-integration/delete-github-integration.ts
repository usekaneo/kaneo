import { client } from "@kaneo/libs";

import { HttpError } from "@/lib/http-error";

async function deleteGithubIntegration(
  projectId: string,
  integrationId: string,
) {
  const response = await client["github-integration"].project[
    ":projectId"
  ].$delete({
    param: { projectId },
    query: { integrationId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  const result = await response.json();
  return result;
}

export default deleteGithubIntegration;
