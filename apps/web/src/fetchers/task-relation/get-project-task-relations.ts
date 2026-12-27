import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";

async function getProjectTaskRelations(
  projectId: string,
  signal?: AbortSignal,
) {
  const response = await client["task-relation"].project[":projectId"].$get(
    { param: { projectId } },
    { init: { signal } },
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(error);
  }

  return requireRecordList(await response.json());
}

export default getProjectTaskRelations;
