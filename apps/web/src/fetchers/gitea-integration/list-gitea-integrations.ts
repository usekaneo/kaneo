import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

async function listGiteaIntegrations(projectId: string) {
  const response = await client["gitea-integration"].project[
    ":projectId"
  ].integrations.$get({ param: { projectId } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export type GiteaIntegration = Awaited<
  ReturnType<typeof listGiteaIntegrations>
>[number];

export default listGiteaIntegrations;
