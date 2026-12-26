import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";

async function getProjectTaskRelations(projectId: string) {
  const response = await client["task-relation"].project[":projectId"].$get({
    param: { projectId },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(error);
  }

  return requireRecordList(await response.json());
}

export default getProjectTaskRelations;
