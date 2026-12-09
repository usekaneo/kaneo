import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { MilestoneInput } from "@/types/milestone";

async function createMilestone(
  projectId: string,
  data: MilestoneInput & { title: string },
) {
  const response = await client.milestone[":projectId"].$post({
    param: { projectId },
    json: data,
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default createMilestone;
