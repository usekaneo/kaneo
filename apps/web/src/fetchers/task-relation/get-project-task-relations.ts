import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

async function getProjectTaskRelations(
  projectId: string,
  signal?: AbortSignal,
) {
  const response = await client["task-relation"].project[":projectId"].$get(
    { param: { projectId } },
    { init: { signal } },
  );

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json());
}

export default getProjectTaskRelations;
