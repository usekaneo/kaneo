import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

async function listGithubIntegrations(projectId: string) {
  const response = await client["github-integration"].project[
    ":projectId"
  ].integrations.$get({ param: { projectId } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export type GithubIntegration = Awaited<
  ReturnType<typeof listGithubIntegrations>
>[number];

export default listGithubIntegrations;
