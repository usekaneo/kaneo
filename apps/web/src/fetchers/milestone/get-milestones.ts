import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

async function getMilestones(projectId: string) {
  const response = await client.milestone[":projectId"].$get({
    param: { projectId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default getMilestones;
