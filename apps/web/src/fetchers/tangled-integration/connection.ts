import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export type TangledConnectionInput = {
  baseUrl: string;
  repositoryDid: string;
  repositoryId: string;
  repositoryUrl: string;
  branchPattern: string;
  webhookSecret: string;
  isActive: boolean;
};

export async function listTangledConnections(projectId: string) {
  const response = await client["tangled-integration"].project[
    ":projectId"
  ].integrations.$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export type TangledConnection = Awaited<
  ReturnType<typeof listTangledConnections>
>[number];

export async function saveTangledConnection(
  projectId: string,
  data: TangledConnectionInput | Partial<TangledConnectionInput>,
  integrationId?: string,
) {
  const endpoint = client["tangled-integration"].project[":projectId"];
  const response = integrationId
    ? await endpoint.$patch({
        param: { projectId },
        query: { integrationId },
        json: data,
      })
    : await endpoint.$post({
        param: { projectId },
        json: data as TangledConnectionInput,
      });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function deleteTangledConnection(
  projectId: string,
  integrationId: string,
) {
  const response = await client["tangled-integration"].project[
    ":projectId"
  ].$delete({ param: { projectId }, query: { integrationId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function getTangledOutcome(
  projectId: string,
  integrationId: string,
) {
  const response = await client["tangled-integration"].project[
    ":projectId"
  ].outcome.$get({ param: { projectId }, query: { integrationId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
