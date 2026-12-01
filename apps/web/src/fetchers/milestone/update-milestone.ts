import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { MilestoneInput } from "@/types/milestone";

async function updateMilestone(id: string, data: MilestoneInput) {
  const response = await client.milestone[":id"].$put({
    param: { id },
    json: data,
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default updateMilestone;
