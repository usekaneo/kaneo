import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

async function listGitlabIntegrations(projectId: string) {
  const response = await client["gitlab-integration"].project[
    ":projectId"
  ].integrations.$get({ param: { projectId } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export type GitlabIntegration = Awaited<
  ReturnType<typeof listGitlabIntegrations>
>[number];

export default listGitlabIntegrations;
