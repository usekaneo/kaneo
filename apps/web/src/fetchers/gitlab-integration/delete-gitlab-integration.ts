import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

async function deleteGitlabIntegration(
  projectId: string,
  integrationId: string,
) {
  const response = await client["gitlab-integration"].project[
    ":projectId"
  ].$delete({
    param: { projectId },
    query: { integrationId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default deleteGitlabIntegration;
