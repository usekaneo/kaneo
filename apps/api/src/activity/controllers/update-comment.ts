import { publishEvent } from "../../events";
import { mutateComment } from "./mutate-comment";

async function updateComment(userId: string, id: string, content: string) {
  const { activity, projectId } = await mutateComment(userId, id, content);
  await publishEvent("comment.updated", { ...activity, projectId, userId });
  return activity;
}

export default updateComment;
