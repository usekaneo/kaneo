import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

async function updateTaskMilestone(taskId: string, milestoneId: string | null) {
  const response = await client.task.milestone[":id"].$put({
    param: { id: taskId },
    json: { milestoneId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default updateTaskMilestone;
